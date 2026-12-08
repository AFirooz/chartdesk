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

    @property
    def seconds(self) -> int:
        return _SECONDS[self]


_SECONDS = {
    Timeframe.M1: 60,
    Timeframe.M5: 300,
    Timeframe.M15: 900,
    Timeframe.H1: 3600,
    Timeframe.H4: 14400,
    Timeframe.D1: 86400,
    Timeframe.W1: 604800,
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
