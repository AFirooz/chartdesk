"""Last price and the change since the previous daily close, for the symbol list.

Both come from the two newest daily bars, so "previous close" means what the chart's
daily bars mean: the UTC day for crypto, the session for stocks, the FX day for FX.
"""

from backend.core.models import AssetClass, Timeframe
from backend.core.provider import UnknownSymbol
from backend.services.bars import BarsService, Series

MAX_QUOTES = 50


async def quote(bars: BarsService, asset_class: AssetClass, symbol: str) -> dict:
    """{asset_class, symbol, last, change, change_pct, time, price_precision}. The change
    fields are null without a previous close. Raises ProviderError."""
    instrument, found, _ = await bars.bars(Series(asset_class, symbol, Timeframe.D1), limit=2)
    if not found:
        raise UnknownSymbol(f"No daily bars for {instrument.symbol}.")
    last = found[-1]
    previous = found[-2].close if len(found) > 1 else None
    change = last.close - previous if previous is not None else None
    return {
        "asset_class": asset_class,
        "symbol": instrument.symbol,
        "last": last.close,
        "change": change,
        "change_pct": change / previous * 100 if change is not None and previous else None,
        "time": last.time,
        "price_precision": instrument.price_precision,
    }
