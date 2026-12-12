"""The contract every data source implements, and the errors it may raise."""

from collections.abc import AsyncIterator
from typing import Protocol

from backend.core.models import AssetClass, Bar, Instrument, Timeframe


class ProviderError(Exception):
    """Base for everything a provider (or the registry) raises on purpose."""


class ProviderNotConfigured(ProviderError):
    """Raised by the registry: no working provider for the asset class."""


class ProviderAuthError(ProviderError):
    """Credentials are missing, wrong or expired."""


class ProviderRateLimited(ProviderError):
    """The provider is still refusing requests after the provider's own retries."""


class UnknownSymbol(ProviderError):
    """The provider has no such instrument."""


class ProviderUnavailable(ProviderError):
    """Network failure or an upstream server error."""


class DataProvider(Protocol):
    name: str  # shown as the data-source label
    asset_classes: frozenset[AssetClass]
    native_timeframes: frozenset[Timeframe]

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]:
        """Instruments matching the text. A query equal to a canonical symbol
        must return that instrument, so callers can resolve symbols with it."""
        ...

    async def get_bars(
        self, instrument: Instrument, timeframe: Timeframe, start: int, end: int
    ) -> list[Bar]:
        """Bars with start <= time < end, ascending, no duplicates.
        Only called with a timeframe from native_timeframes."""
        ...

    def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        """The current bar each time it changes. Same time = update, new time = new bar."""
        ...

    def settled_before(self, timeframe: Timeframe, now: int) -> int:
        """At instant `now`, bars with time < this are final: get_bars will return them
        unchanged from here on, so they may be cached. Never later than the open of the
        bar that holds `now`; earlier when the provider's newest bars are still being
        filled in. Only called with a timeframe from native_timeframes."""
        ...
