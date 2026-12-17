"""Asset class -> provider, read from config.toml.

This is the only module outside backend/providers/ that knows provider names.
"""

import tomllib
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from backend.core.models import AssetClass
from backend.core.provider import DataProvider, ProviderNotConfigured


def _coinbase() -> DataProvider:
    from backend.providers.coinbase import CoinbaseProvider

    return CoinbaseProvider()


def _alpaca() -> DataProvider:
    from backend.providers.alpaca import AlpacaProvider

    return AlpacaProvider.from_env()


def _oanda() -> DataProvider:
    from backend.providers.oanda import OandaProvider

    return OandaProvider.from_env()


def _fake() -> DataProvider:
    # The fake lives with the tests but doubles as the offline demo mode.
    from backend.tests.fake_provider import FakeProvider

    return FakeProvider()


@dataclass(frozen=True)
class KeyField:
    """One value a provider is set up with: the environment variable its `from_env`
    reads, and how the app's keys dialog asks for it."""

    name: str
    label: str
    secret: bool = True  # never sent back to the page
    choices: tuple[str, ...] = ()


@dataclass(frozen=True)
class Source:
    label: str  # the provider's own `name`, known before it is built
    build: Callable[[], DataProvider]  # raises ProviderNotConfigured when its keys are missing
    keys: tuple[KeyField, ...] = ()


SOURCES: dict[str, Source] = {
    "alpaca": Source(
        "Alpaca",
        _alpaca,
        (
            KeyField("ALPACA_API_KEY_ID", "API key ID"),
            KeyField("ALPACA_API_SECRET_KEY", "API secret key"),
        ),
    ),
    "coinbase": Source("Coinbase", _coinbase),
    "fake": Source("Fake (demo)", _fake),
    "oanda": Source(
        "OANDA",
        _oanda,
        (
            KeyField("OANDA_API_TOKEN", "API token"),
            KeyField("OANDA_ENV", "Account type", secret=False, choices=("practice", "live")),
            KeyField("OANDA_ACCOUNT_ID", "Account ID (optional)", secret=False),
        ),
    ),
}
KEY_FIELDS = tuple(field for source in SOURCES.values() for field in source.keys)


class Registry:
    def __init__(self, providers: dict[AssetClass, DataProvider], config: Path | None = None):
        self._providers = providers
        self._config = config
        self._names: dict[AssetClass, str] = {}  # as config.toml maps them, known sources only

    @classmethod
    def from_config(cls, path: Path) -> "Registry":
        registry = cls({}, path)
        registry.reload()
        return registry

    def reload(self) -> None:
        """Build every provider again from config.toml and the environment: at the start,
        and when the keys change. Without a config file (tests) nothing changes."""
        if self._config is None:
            return
        configured = tomllib.loads(self._config.read_text()).get("providers", {})
        self._names = {a: n for a in AssetClass if (n := configured.get(a.value)) in SOURCES}
        built: dict[str, DataProvider] = {}
        providers: dict[AssetClass, DataProvider] = {}
        for asset_class, name in self._names.items():
            try:
                provider = built.get(name) or SOURCES[name].build()
            except ProviderNotConfigured:
                continue
            built[name] = provider
            if asset_class in provider.asset_classes:
                providers[asset_class] = provider
        self._providers = providers

    def get(self, asset_class: AssetClass) -> DataProvider:
        provider = self._providers.get(asset_class)
        if provider is None:
            raise ProviderNotConfigured(f"No data provider is set up for {asset_class.value}.")
        return provider

    def status(self) -> list[dict]:
        out = []
        for asset_class in AssetClass:
            provider = self._providers.get(asset_class)
            if provider is None:
                out.append(
                    {
                        "asset_class": asset_class.value,
                        "enabled": False,
                        "source": None,
                        "reason": "not_configured",
                    }
                )
            else:
                out.append(
                    {"asset_class": asset_class.value, "enabled": True, "source": provider.name}
                )
        return out

    def sources(self) -> list[dict]:
        """The providers config.toml names, for the keys dialog: {source, asset_classes,
        enabled, keys}. `enabled`: it is built and serves an asset class."""
        by_name: dict[str, list[AssetClass]] = {}
        for asset_class, name in self._names.items():
            by_name.setdefault(name, []).append(asset_class)
        return [
            {
                "source": SOURCES[name].label,
                "asset_classes": [a.value for a in classes],
                "enabled": any(a in self._providers for a in classes),
                "keys": SOURCES[name].keys,
            }
            for name, classes in by_name.items()
        ]
