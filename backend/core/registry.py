"""Asset class -> provider, read from config.toml.

This is the only module outside backend/providers/ that knows provider names.
"""

import tomllib
from collections.abc import Callable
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


# A factory raises ProviderNotConfigured when its keys are missing.
FACTORIES: dict[str, Callable[[], DataProvider]] = {
    "alpaca": _alpaca,
    "coinbase": _coinbase,
    "fake": _fake,
    "oanda": _oanda,
}


class Registry:
    def __init__(self, providers: dict[AssetClass, DataProvider]):
        self._providers = providers

    @classmethod
    def from_config(cls, path: Path) -> "Registry":
        names = tomllib.loads(path.read_text()).get("providers", {})
        built: dict[str, DataProvider] = {}
        providers: dict[AssetClass, DataProvider] = {}
        for asset_class in AssetClass:
            name = names.get(asset_class.value)
            if name not in FACTORIES:
                continue
            try:
                provider = built.get(name) or FACTORIES[name]()
            except ProviderNotConfigured:
                continue
            built[name] = provider
            if asset_class in provider.asset_classes:
                providers[asset_class] = provider
        return cls(providers)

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
