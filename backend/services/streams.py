"""Live bars shared between clients: one upstream stream per (asset class, symbol,
timeframe, regular hours only or not), opened by the first client and closed when the
last one leaves."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field, replace

from backend.core.models import Bar
from backend.core.provider import ProviderError, ProviderUnavailable
from backend.services import session
from backend.services.bars import BarsService, Series


class Subscriber:
    """One client's view of a stream. Bars that arrive faster than the client reads them
    are merged: only the newest version of each bar is kept."""

    def __init__(self) -> None:
        self._pending: dict[int, Bar] = {}
        self._error: ProviderError | None = None
        self._ready = asyncio.Event()

    def push(self, bar: Bar) -> None:
        self._pending[bar.time] = bar
        self._ready.set()

    def fail(self, error: ProviderError) -> None:
        self._error = error
        self._ready.set()

    async def next(self) -> list[Bar]:
        """The bars that changed since the last call, oldest first. Raises the stream's
        error once those are delivered."""
        await self._ready.wait()
        if not self._pending and self._error:
            raise self._error
        bars = [self._pending[t] for t in sorted(self._pending)]
        self._pending.clear()
        if not self._error:
            self._ready.clear()
        return bars


@dataclass
class _Feed:
    subscribers: set[Subscriber] = field(default_factory=set)
    last: Bar | None = None
    task: asyncio.Task | None = None


class StreamHub:
    def __init__(self, bars: BarsService):
        self._bars = bars
        self._feeds: dict[Series, _Feed] = {}

    def active(self) -> int:
        """Number of open upstream streams (for tests)."""
        return len(self._feeds)

    def close(self) -> None:
        """End every stream: the providers behind them were built again. Each client is
        told, and falls back to polling until it opens a new stream."""
        feeds, self._feeds = self._feeds, {}
        for feed in feeds.values():
            assert feed.task
            feed.task.cancel()
            for subscriber in feed.subscribers:
                subscriber.fail(ProviderUnavailable("The data providers were set up again."))

    @asynccontextmanager
    async def subscribe(self, series: Series) -> AsyncIterator[Subscriber]:
        # UnknownSymbol early
        instrument = await self._bars.instrument(series.asset_class, series.symbol)
        # One feed for both when hiding extended hours changes nothing.
        regular = series.regular and session.applies(instrument, series.timeframe)
        key = replace(series, symbol=instrument.symbol, regular=regular)
        feed = self._feeds.get(key)
        if feed is None:
            feed = self._feeds[key] = _Feed()
            feed.task = asyncio.create_task(self._run(key, feed))
        subscriber = Subscriber()
        if feed.last:
            subscriber.push(feed.last)  # a late joiner sees the current bar at once
        feed.subscribers.add(subscriber)
        try:
            yield subscriber
        finally:
            feed.subscribers.discard(subscriber)
            if not feed.subscribers and self._feeds.get(key) is feed:
                del self._feeds[key]
                assert feed.task
                feed.task.cancel()

    async def _run(self, key: Series, feed: _Feed) -> None:
        error: ProviderError
        try:
            async for bar in self._bars.stream(key):
                feed.last = bar
                for subscriber in feed.subscribers:
                    subscriber.push(bar)
            error = ProviderUnavailable("The live stream ended.")
        except asyncio.CancelledError:
            raise
        except ProviderError as exc:
            error = exc
        except Exception as exc:  # anything else ends the stream with an error, not silently
            error = ProviderUnavailable(f"The live stream failed: {exc or type(exc).__name__}")
        if self._feeds.get(key) is feed:
            del self._feeds[key]
        for subscriber in feed.subscribers:
            subscriber.fail(error)
