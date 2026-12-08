from backend.core.models import AssetClass
from backend.core.registry import Registry


def test_config_maps_asset_classes_and_disables_the_rest(tmp_path):
    config = tmp_path / "config.toml"
    config.write_text('[providers]\ncrypto = "coinbase"\nequity = "not-built-yet"\n')
    registry = Registry.from_config(config)
    assert registry.get(AssetClass.CRYPTO).name == "Coinbase"
    status = {s["asset_class"]: s for s in registry.status()}
    assert status["crypto"] == {"asset_class": "crypto", "enabled": True, "source": "Coinbase"}
    assert status["equity"]["enabled"] is False and status["equity"]["reason"] == "not_configured"
    assert status["fx"]["enabled"] is False


def test_fake_runs_every_asset_class_offline(tmp_path):
    config = tmp_path / "config.toml"
    config.write_text('[providers]\ncrypto = "fake"\nequity = "fake"\nfx = "fake"\n')
    registry = Registry.from_config(config)
    assert all(s["enabled"] for s in registry.status())
    assert registry.get(AssetClass.FX) is registry.get(AssetClass.CRYPTO)


def test_a_provider_is_not_used_for_a_class_it_does_not_serve(tmp_path):
    config = tmp_path / "config.toml"
    config.write_text('[providers]\nequity = "coinbase"\n')
    assert not any(s["enabled"] for s in Registry.from_config(config).status())


def test_alpaca_needs_keys(tmp_path, monkeypatch):
    config = tmp_path / "config.toml"
    config.write_text('[providers]\nequity = "alpaca"\n')
    monkeypatch.delenv("ALPACA_API_KEY_ID", raising=False)
    monkeypatch.delenv("ALPACA_API_SECRET_KEY", raising=False)
    assert not Registry.from_config(config).status()[0]["enabled"]
    monkeypatch.setenv("ALPACA_API_KEY_ID", "made-up")
    monkeypatch.setenv("ALPACA_API_SECRET_KEY", "made-up")
    status = {s["asset_class"]: s for s in Registry.from_config(config).status()}
    assert status["equity"] == {"asset_class": "equity", "enabled": True, "source": "Alpaca"}
