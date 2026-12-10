"""The types shared by every layer. Nothing here knows about a provider."""

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel


class AssetClass(StrEnum):
    EQUITY = "equity"  # stocks and ETFs
    FX = "fx"
    CRYPTO = "crypto"


class Timeframe(StrEnum):
    M1 = "1m"
    M5 = "5m"
    M15 = "15m"
    H1 = "1h"
    H4 = "4h"
    D1 = "1d"
    W1 = "1w"
    MO1 = "1mo"  # calendar month in UTC; no provider serves it, the bars service builds it

    @property
    def seconds(self) -> int:
        """Bar length. For 1mo, the longest month (31 days): an upper bound for sizing
        requests only. Month bars start and end on calendar boundaries; use
        `bucket_start` and `bucket_end` in `backend/services/bars.py`."""
        return _SECONDS[self]

    @property
    def fixed(self) -> bool:
        """Whether every bar is exactly `seconds` long."""
        return self is not Timeframe.MO1


_SECONDS = {
    Timeframe.M1: 60,
    Timeframe.M5: 300,
    Timeframe.M15: 900,
    Timeframe.H1: 3600,
    Timeframe.H4: 14400,
    Timeframe.D1: 86400,
    Timeframe.W1: 604800,
    Timeframe.MO1: 31 * 86400,
}


class Instrument(BaseModel):
    symbol: str  # canonical: "AAPL", "EUR/USD", "BTC/USD"
    asset_class: AssetClass
    name: str  # "Apple Inc.", "Euro / US Dollar"
    price_precision: int  # decimals to display
    volume_kind: Literal["real", "tick"]
    session: Literal["exchange", "24x5", "24x7"]


class Bar(BaseModel):
    time: int  # bar open, UTC epoch seconds
    open: float
    high: float
    low: float
    close: float
    volume: float
