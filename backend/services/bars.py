"""Bars for the chart: symbol lookup, backward paging, cache and timeframe aggregation.

Providers answer "bars between start and end" on their native timeframes. This module
turns that into "the last `limit` bars before `end`" on any timeframe, across market
closures, and remembers closed bars so scrolling and reloading are cheap. With
`regular=True`, intraday stock bars hold regular hours only (session.py).
"""

import asyncio
import time
from bisect import bisect_left
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from backend.core.combine import combine
from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import DataProvider, UnknownSymbol
from backend.core.registry import Registry
from backend.services import session

WEEK_ANCHOR = 345600  # Monday 1970-01-05 00:00 UTC; weekly bars start on Mondays
GIVE_UP_SECONDS = 7 * 86400  # this much empty history in a row means there is nothing older
MAX_WINDOWS = 40
# Base bars asked for in one window. Monthly and weekly bars would otherwise reach
# back decades, and a provider pays for every empty page before a market existed.
MAX_BASE_BARS = 5000
# Regular hours are 6.5 of 24 hours on 5 of 7 days: a window that long holds about
# as many regular-hours bars as asked for.
REGULAR_SPAN = 5
BRIDGE_BARS = 5000  # a request this close below the cached run extends it instead of bypassing it


def bucket_start(t: int, timeframe: Timeframe) -> int:
    """Open time of the `timeframe` bar that contains `t`."""
    if timeframe is Timeframe.MO1:
        day = datetime.fromtimestamp(t, UTC)
        return int(datetime(day.year, day.month, 1, tzinfo=UTC).timestamp())
    anchor = WEEK_ANCHOR if timeframe is Timeframe.W1 else 0
    return t - (t - anchor) % timeframe.seconds


def bucket_end(t: int, timeframe: Timeframe) -> int:
    """Open time of the bar after the `timeframe` bar that contains `t`."""
    start = bucket_start(t, timeframe)
    if timeframe is Timeframe.MO1:
        day = datetime.fromtimestamp(start, UTC)
        year, month = divmod(day.year * 12 + day.month, 12)  # month is 0-based here
        return int(datetime(year, month + 1, 1, tzinfo=UTC).timestamp())
    return start + timeframe.seconds


def aggregate(
    bars: list[Bar], timeframe: Timeframe, bucket: Callable[[int], int] | None = None
) -> list[Bar]:
    """Combine ascending fine bars into `timeframe` bars, or into the buckets `bucket` gives
    (a bar's open time from a fine bar's). A partial bucket yields a partial bar."""
    return combine(bars, bucket or (lambda t: bucket_start(t, timeframe)))


def base_timeframe(provider: DataProvider, timeframe: Timeframe) -> Timeframe:
    """The timeframe to request: itself if native, else the coarsest native one that divides it."""
    if timeframe in provider.native_timeframes:
        return timeframe
    # Months are built from bars that divide a day; their lengths vary.
    whole = timeframe.seconds if timeframe.fixed else 86400
    finer = [
        tf
        for tf in provider.native_timeframes
        if tf.fixed and tf.seconds <= whole and whole % tf.seconds == 0 and tf is not timeframe
    ]
    if not finer:
        raise ValueError(f"{provider.name} cannot build {timeframe.value} bars.")
    return max(finer, key=lambda tf: tf.seconds)


@dataclass(frozen=True)
class _Plan:
    """How `timeframe` bars are made: from which native bars, bucketed how."""

    timeframe: Timeframe
    base: Timeframe
    regular: bool  # regular hours only, bucketed from the open

    @property
    def align(self) -> Timeframe:
        """Request windows start on these bucket edges, so no window splits a bar.
        Midnight UTC is never inside regular hours."""
        return Timeframe.D1 if self.regular else self.timeframe

    def build(self, raw: list[Bar]) -> list[Bar]:
        tf = self.timeframe
        if self.regular:
            inside = [b for b in raw if session.regular(b.time)]
            return aggregate(inside, tf, lambda t: session.bucket(t, tf))
        return raw if self.base is tf else aggregate(raw, tf)

    def bucket(self, t: int) -> int | None:
        """Open time of the bar that holds `t`; None outside regular hours when those apply."""
        if not self.regular:
            return bucket_start(t, self.timeframe)
        return session.bucket(t, self.timeframe) if session.regular(t) else None

    def bucket_end(self, start: int) -> int:
        if self.regular:
            return session.bucket_end(start, self.timeframe)
        return bucket_end(start, self.timeframe)


def plan(
    provider: DataProvider, instrument: Instrument, timeframe: Timeframe, regular: bool
) -> _Plan:
    if regular and session.applies(instrument, timeframe):
        return _Plan(timeframe, session.base(provider, timeframe), True)
    return _Plan(timeframe, base_timeframe(provider, timeframe), False)


@dataclass(frozen=True)
class Series:
    """Which bars: one symbol on one timeframe. With `regular`, intraday stock bars hold
    regular hours only (session.py); other bars are the same either way."""

    asset_class: AssetClass
    symbol: str
    timeframe: Timeframe
    regular: bool = False


@dataclass
class _Run:
    """Every closed bar with lo <= time < hi for one (asset class, symbol, timeframe)."""

    lo: int
    hi: int
    bars: list[Bar]
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def slice(self, start: int, end: int) -> list[Bar]:
        a = bisect_left(self.bars, start, key=lambda b: b.time)
        b = bisect_left(self.bars, end, key=lambda b: b.time)
        return self.bars[a:b]


class BarsService:
    def __init__(self, registry: Registry, clock: Callable[[], float] = time.time):
        self._registry = registry
        self._clock = clock
        self._runs: dict[tuple[AssetClass, str, Timeframe], _Run] = {}
        self._instruments: dict[tuple[AssetClass, str], Instrument] = {}

    async def search(
        self, asset_class: AssetClass, query: str, limit: int = 20
    ) -> list[Instrument]:
        found = await self._registry.get(asset_class).search(query, asset_class)
        for instrument in found:
            self._instruments[(asset_class, instrument.symbol)] = instrument
        return found[:limit]

    async def instrument(self, asset_class: AssetClass, symbol: str) -> Instrument:
        symbol = symbol.strip().upper()
        if (asset_class, symbol) not in self._instruments:
            await self.search(asset_class, symbol)
        try:
            return self._instruments[(asset_class, symbol)]
        except KeyError:
            raise UnknownSymbol(f"Unknown {asset_class.value} symbol: {symbol}") from None

    async def _plan(self, series: Series) -> tuple[DataProvider, Instrument, _Plan]:
        """Raises ValueError if the provider cannot build the timeframe."""
        provider = self._registry.get(series.asset_class)
        instrument = await self.instrument(series.asset_class, series.symbol)
        return provider, instrument, plan(provider, instrument, series.timeframe, series.regular)

    async def bars(
        self, series: Series, end: int | None = None, limit: int = 1000
    ) -> tuple[Instrument, list[Bar], bool]:
        """Up to `limit` bars with time < end, ascending, and whether older bars may exist."""
        provider, instrument, how = await self._plan(series)
        timeframe, base = series.timeframe, how.base
        # The bar that holds "now" may carry a time ahead of the clock (an FX day is
        # shown on the date it ends), though never by a whole bar.
        newest = int(self._clock()) + base.seconds
        cursor = min(end, newest) if end is not None else newest
        max_span = MAX_BASE_BARS * base.seconds
        span = min(limit * timeframe.seconds * (REGULAR_SPAN if how.regular else 1), max_span)
        out: list[Bar] = []
        empty = 0
        has_more = True
        for _ in range(MAX_WINDOWS):
            # Aligned to a bucket so every aggregated bar but the newest is complete.
            start = max(0, bucket_start(max(0, cursor - span), how.align))
            raw = await self._range(provider, instrument, base, start, cursor)
            out = how.build(raw) + out
            if len(out) >= limit:
                break
            if raw:
                # A long stretch with nothing before the first bar: history began here.
                empty = raw[0].time - start
            else:
                # Markets close; look further back before deciding history has ended.
                empty += cursor - start
                span = min(span * 2, max_span)
            if empty >= GIVE_UP_SECONDS or start == 0:
                has_more = False
                break
            cursor = start
        return instrument, out[-limit:], has_more

    async def range(self, series: Series, start: int, end: int) -> tuple[Instrument, list[Bar]]:
        """Every bar with start <= time < end. Raises ValueError if the provider cannot
        build the timeframe."""
        provider, instrument, how = await self._plan(series)
        found = await self._range(provider, instrument, how.base, start, end)
        return instrument, how.build(found)

    async def stream(self, series: Series) -> AsyncIterator[Bar]:
        """The current bar each time it changes. A timeframe the provider lacks is built from
        its base timeframe's stream plus the closed base bars already in the bucket. Outside
        regular hours, when only those count, nothing comes until the next open."""
        provider, instrument, how = await self._plan(series)
        timeframe, base = series.timeframe, how.base
        if base is timeframe and not how.regular:
            async for bar in provider.stream_bars(instrument, timeframe):
                yield bar
            return
        bucket = how.bucket(int(self._clock()))
        parts: dict[int, Bar] = {}
        if bucket is not None:
            closed = await self._range(provider, instrument, base, bucket, how.bucket_end(bucket))
            parts = {b.time: b for b in closed}
        async for bar in provider.stream_bars(instrument, base):
            start = how.bucket(bar.time)
            if start is None or (bucket is not None and start < bucket):
                continue
            if bucket is None or start > bucket:
                bucket, parts = start, {}
            parts[bar.time] = bar
            (combined,) = how.build([parts[t] for t in sorted(parts)])
            yield combined

    async def has_bars_before(self, series: Series, time: int) -> bool:
        """Whether these bars go back further than `time`."""
        _, older, _ = await self.bars(series, end=time, limit=1)
        return bool(older)

    async def settled(self, series: Series, end: int) -> bool:
        """Whether every bar with time < end is final: the provider will not change it,
        and no new one will appear. Raises ValueError if the provider cannot build the
        timeframe."""
        provider, _, how = await self._plan(series)
        limit = provider.settled_before(how.base, int(self._clock()))
        # The last of these bars may run past `end`, and it is final only when all of it
        # is. No bar holds `end - 1` outside regular hours, when only those count.
        last = how.bucket(end - 1)
        return (end if last is None else max(end, how.bucket_end(last))) <= limit

    async def _range(
        self,
        provider: DataProvider,
        instrument: Instrument,
        timeframe: Timeframe,
        start: int,
        end: int,
    ) -> list[Bar]:
        """Native bars with start <= time < end, through the cache.

        The cache holds one contiguous run per key. A request that touches, overlaps or
        ends within BRIDGE_BARS below the run extends it (a volume profile a few days back
        stays cached while its edges are dragged); a request further away is served
        straight from the provider.
        """
        key = (instrument.asset_class, instrument.symbol, timeframe)
        # Newer bars may still change: the current one, and any the provider is filling in.
        settled = provider.settled_before(timeframe, int(self._clock()))
        run = self._runs.get(key)
        if run is None:
            bars = await provider.get_bars(instrument, timeframe, start, end)
            hi = min(end, settled)
            if hi > start and key not in self._runs:
                self._runs[key] = _Run(start, hi, [b for b in bars if b.time < hi])
            return bars
        if run.lo - end > BRIDGE_BARS * timeframe.seconds or start > run.hi:
            return await provider.get_bars(instrument, timeframe, start, end)
        async with run.lock:
            if start < run.lo:
                older = await provider.get_bars(instrument, timeframe, start, run.lo)
                run.bars[:0] = older
                run.lo = start
            fresh: list[Bar] = []
            if end > run.hi:
                newer = await provider.get_bars(instrument, timeframe, run.hi, end)
                hi = max(run.hi, min(end, settled))
                run.bars.extend(b for b in newer if b.time < hi)
                run.hi = hi
                fresh = [b for b in newer if b.time >= hi]
            return run.slice(start, end) + fresh
