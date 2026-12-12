"""A provider with made-up, deterministic prices and no network.

Used by the API tests, and as the offline demo mode: set `crypto = "fake"` in config.toml.
"""

import asyncio
import math
import time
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
BASE_PRICE = {
    "BTC/USD": 40000,
    "ETH/USD": 2500,
    "AAPL": 180,
    "SPY": 450,
    "EUR/USD": 1.08,
    "USD/JPY": 150,
}


def _price(symbol: str, t: float) -> float:
    """A smooth made-up price path: slow drift plus a few waves."""
    days = (t - HISTORY_START) / 86400
    waves = (
        0.30 * math.sin(days / 97)
        + 0.12 * math.sin(days / 13 + 1)
        + 0.04 * math.sin(days * 1.7 + 2)
        + 0.01 * math.sin(days * 31 + 3)
        + 0.003 * math.sin(days * 400 + 4)
    )
    return BASE_PRICE[symbol] * math.exp(days / 3000 + waves)


def _bar(symbol: str, t: int, step: int, precision: int) -> Bar:
    samples = [_price(symbol, t + step * i / 8) for i in range(9)]
    return Bar(
        time=t,
        open=round(samples[0], precision),
        high=round(max(samples), precision),
        low=round(min(samples), precision),
        close=round(samples[-1], precision),
        volume=round(step / 60 * (5 + 4 * math.sin(t / 7777)), 4),
    )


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
        if instrument.symbol not in BASE_PRICE:
            raise UnknownSymbol(f"Unknown symbol: {instrument.symbol}")
        step = timeframe.seconds
        first = -(-max(start, HISTORY_START) // step) * step
        last = min(end, int(time.time()) + 1)
        return [
            _bar(instrument.symbol, t, step, instrument.price_precision)
            for t in range(first, last, step)
        ]

    def settled_before(self, timeframe: Timeframe, now: int) -> int:
        return now - now % timeframe.seconds  # every bar but the current one

    async def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        step = timeframe.seconds
        while True:
            now = int(time.time())
            bar = _bar(instrument.symbol, now - now % step, step, instrument.price_precision)
            # Close follows the path up to "now" so the bar visibly moves.
            bar.close = round(_price(instrument.symbol, now), instrument.price_precision)
            bar.high, bar.low = max(bar.high, bar.close), min(bar.low, bar.close)
            yield bar
            await asyncio.sleep(1)
