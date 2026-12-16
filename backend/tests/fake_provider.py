"""A provider with made-up, deterministic prices and no network.

Used by the API tests, and as the offline demo mode: set an asset class to "fake" in
config.toml. Each symbol starts from a round price near its real one and then moves as a
made-up random walk, so a chart looks like a market. No bar comes from a provider (ADR 0011).
"""

import asyncio
import math
import time
import zlib
from collections.abc import AsyncIterator

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import UnknownSymbol

HISTORY_START = 1577836800  # 2020-01-01 00:00 UTC; nothing exists before this

INSTRUMENTS = [
    Instrument(
        symbol="BTC/USD",
        asset_class=AssetClass.CRYPTO,
        name="Fake Bitcoin / US Dollar",
        price_precision=2,
        volume_kind="real",
        session="24x7",
    ),
    Instrument(
        symbol="ETH/USD",
        asset_class=AssetClass.CRYPTO,
        name="Fake Ether / US Dollar",
        price_precision=2,
        volume_kind="real",
        session="24x7",
    ),
    Instrument(
        symbol="AAPL",
        asset_class=AssetClass.EQUITY,
        name="Fake Apple Inc.",
        price_precision=2,
        volume_kind="real",
        session="exchange",
    ),
    Instrument(
        symbol="NVDA",
        asset_class=AssetClass.EQUITY,
        name="Fake NVIDIA Corporation",
        price_precision=2,
        volume_kind="real",
        session="exchange",
    ),
    Instrument(
        symbol="SPY",
        asset_class=AssetClass.EQUITY,
        name="Fake S&P 500 ETF",
        price_precision=2,
        volume_kind="real",
        session="exchange",
    ),
    Instrument(
        symbol="EUR/USD",
        asset_class=AssetClass.FX,
        name="Fake Euro / US Dollar",
        price_precision=5,
        volume_kind="tick",
        session="24x5",
    ),
    Instrument(
        symbol="USD/JPY",
        asset_class=AssetClass.FX,
        name="Fake US Dollar / Japanese Yen",
        price_precision=3,
        volume_kind="tick",
        session="24x5",
    ),
]
LEVEL_DAY = 1796083200  # 2026-12-01 00:00 UTC: the day each symbol is at its round price
# Per symbol: the round price, how far a day typically moves it, and the volume per minute.
MARKETS = {
    "BTC/USD": (45_000, 0.025, 7),
    "ETH/USD": (1_400, 0.035, 90),
    "AAPL": (180, 0.015, 40_000),
    "NVDA": (120, 0.028, 150_000),
    "SPY": (450, 0.009, 50_000),
    "EUR/USD": (1.08, 0.004, 40),
    "USD/JPY": (150, 0.005, 40),
}
WAVES = [30 * 4**k for k in range(12)]  # lengths in seconds, from 30 seconds to about 4 years


def _unit(seed: int, n: int) -> float:
    """The same made-up value between -1 and 1 for the same pair, every run."""
    x = (seed ^ (n * 0x9E3779B1)) & 0xFFFFFFFF
    x = ((x ^ (x >> 16)) * 0x7FEB352D) & 0xFFFFFFFF
    x = ((x ^ (x >> 15)) * 0x846CA68B) & 0xFFFFFFFF
    return (x ^ (x >> 16)) / 0x7FFFFFFF - 1


def _walk(symbol: str, t: float) -> float:
    """A path that wanders like a random walk at every scale and moves about 1 a day:
    straight lines between made-up points, one set of points per wave length."""
    seed = zlib.crc32(symbol.encode())
    total = 0.0
    for k, length in enumerate(WAVES):
        n, part = divmod(t / length, 1)
        a, b = _unit(seed + k, int(n)), _unit(seed + k, int(n) + 1)
        total += math.sqrt(length / 86400) * (a + (b - a) * part)
    return total


ALWAYS_OPEN = {i.symbol for i in INSTRUMENTS if i.session == "24x7"}


def _clock(symbol: str, t: float) -> float:
    """The time the walk runs on. Stocks and FX stand still on Saturday and Sunday (UTC),
    so Monday opens where Friday closed."""
    if symbol in ALWAYS_OPEN:
        return t
    weeks, day = divmod(t / 86400 + 3, 7)  # whole weeks, and days since Monday
    return (weeks * 5 + min(day, 5)) * 86400


WALK_AT_LEVEL_DAY = {symbol: _walk(symbol, _clock(symbol, LEVEL_DAY)) for symbol in MARKETS}


def _price(symbol: str, t: float) -> float:
    level, volatility, _ = MARKETS[symbol]
    walk = _walk(symbol, _clock(symbol, t)) - WALK_AT_LEVEL_DAY[symbol]
    return level * math.exp(volatility * walk)


def _bar(symbol: str, t: int, step: int, precision: int, now: float) -> Bar:
    """The bar that opens at `t`, as far as `now`: the current bar ends at the latest price."""
    samples = [_price(symbol, min(t + step * i / 8, now)) for i in range(9)]
    _, volatility, per_minute = MARKETS[symbol]
    # A bar that moved more than usual traded more than usual.
    moved = (max(samples) - min(samples)) / samples[0]
    usual = volatility * math.sqrt(step / 86400)
    return Bar(
        time=t,
        open=round(samples[0], precision),
        high=round(max(samples), precision),
        low=round(min(samples), precision),
        close=round(samples[-1], precision),
        volume=round((min(t + step, now) - t) / 60 * per_minute * (0.5 + 0.5 * moved / usual), 4),
    )


def _closed(instrument: Instrument, t: int) -> bool:
    """Stocks and FX have no bars on Saturday and Sunday (UTC)."""
    return instrument.session != "24x7" and (t // 86400 + 3) % 7 >= 5


class FakeProvider:
    name = "Fake (demo)"
    asset_classes = frozenset(AssetClass)
    native_timeframes = frozenset(
        {Timeframe.M1, Timeframe.M5, Timeframe.M15, Timeframe.H1, Timeframe.D1}
    )

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]:
        q = query.strip().upper()
        return [
            i
            for i in INSTRUMENTS
            if i.asset_class is asset_class and q and (q in i.symbol or q in i.name.upper())
        ]

    async def get_bars(
        self, instrument: Instrument, timeframe: Timeframe, start: int, end: int
    ) -> list[Bar]:
        if instrument.symbol not in MARKETS:
            raise UnknownSymbol(f"Unknown symbol: {instrument.symbol}")
        step = timeframe.seconds
        first = -(-max(start, HISTORY_START) // step) * step
        now = time.time()
        last = min(end, int(now) + 1)
        return [
            _bar(instrument.symbol, t, step, instrument.price_precision, now)
            for t in range(first, last, step)
            if not _closed(instrument, t)
        ]

    def settled_before(self, timeframe: Timeframe, now: int) -> int:
        return now - now % timeframe.seconds  # every bar but the current one

    async def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        step = timeframe.seconds
        while True:
            now = int(time.time())
            if _closed(instrument, now):
                await asyncio.sleep(60)
                continue
            yield _bar(instrument.symbol, now - now % step, step, instrument.price_precision, now)
            await asyncio.sleep(1)
