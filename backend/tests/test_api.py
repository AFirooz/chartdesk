"""API routes against the fake provider. No network."""

import time

import pytest
from fastapi.testclient import TestClient

from backend.core.models import AssetClass
from backend.core.provider import (
    ProviderAuthError,
    ProviderRateLimited,
    ProviderUnavailable,
)
from backend.core.registry import Registry
from backend.main import create_app
from backend.tests.fake_provider import FakeProvider


def client(provider=None, classes=tuple(AssetClass)) -> TestClient:
    provider = provider or FakeProvider()
    return TestClient(create_app(Registry({a: provider for a in classes})))


def test_health():
    assert client().get("/api/health").json() == {"status": "ok"}


def test_asset_classes_report_enabled_and_disabled():
    body = client(classes=(AssetClass.CRYPTO,)).get("/api/asset-classes").json()
    assert {"asset_class": "crypto", "enabled": True, "source": "Fake (demo)"} in body
    assert {
        "asset_class": "equity",
        "enabled": False,
        "source": None,
        "reason": "not_configured",
    } in body
    assert len(body) == 3


@pytest.mark.parametrize(
    ("asset_class", "q", "symbol"),
    [("crypto", "btc", "BTC/USD"), ("equity", "apple", "AAPL"), ("fx", "eur", "EUR/USD")],
)
def test_instrument_search(asset_class, q, symbol):
    body = client().get("/api/instruments", params={"asset_class": asset_class, "q": q}).json()
    assert body[0]["symbol"] == symbol
    assert body[0]["asset_class"] == asset_class


def test_bars_shape_and_paging():
    c = client()
    params = {"asset_class": "fx", "symbol": "EUR/USD", "timeframe": "1h", "limit": 10}
    body = c.get("/api/bars", params=params).json()
    assert body["instrument"] == {
        "symbol": "EUR/USD",
        "asset_class": "fx",
        "name": "Fake Euro / US Dollar",
        "price_precision": 5,
        "volume_kind": "tick",
        "session": "24x5",
    }
    assert body["timeframe"] == "1h" and body["has_more"] is True
    assert len(body["bars"]) == 10
    assert set(body["bars"][0]) == {"time", "open", "high", "low", "close", "volume"}

    oldest = body["bars"][0]["time"]
    older = c.get("/api/bars", params={**params, "end": oldest}).json()["bars"]
    assert older[-1]["time"] == oldest - 3600


def test_bars_in_regular_hours_start_at_the_open():
    params = {"asset_class": "equity", "symbol": "AAPL", "timeframe": "1h", "limit": 30}
    regular = client().get("/api/bars", params={**params, "session": "regular"}).json()["bars"]
    assert len(regular) == 30 and all(b["time"] % 3600 == 1800 for b in regular)  # :30
    extended = client().get("/api/bars", params=params).json()["bars"]
    assert all(b["time"] % 3600 == 0 for b in extended)
    bad = client().get("/api/bars", params={**params, "session": "night"})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "bad_request"


def test_disabled_asset_class_is_not_configured():
    r = client(classes=(AssetClass.CRYPTO,)).get(
        "/api/bars", params={"asset_class": "equity", "symbol": "AAPL", "timeframe": "1d"}
    )
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "not_configured"


def test_unknown_symbol():
    r = client().get(
        "/api/bars", params={"asset_class": "crypto", "symbol": "NOPE/USD", "timeframe": "1d"}
    )
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "unknown_symbol"


def test_bad_timeframe_uses_the_error_shape():
    r = client().get(
        "/api/bars", params={"asset_class": "crypto", "symbol": "BTC/USD", "timeframe": "2h"}
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "bad_request"


@pytest.mark.parametrize(
    ("error", "code", "status"),
    [
        (ProviderAuthError("login expired"), "auth_required", 401),
        (ProviderRateLimited("slow down"), "rate_limited", 429),
        (ProviderUnavailable("down"), "upstream_error", 502),
    ],
)
def test_provider_errors_map_to_codes(error, code, status):
    class Failing(FakeProvider):
        async def get_bars(self, *args):
            raise error

    r = client(Failing()).get(
        "/api/bars", params={"asset_class": "crypto", "symbol": "BTC/USD", "timeframe": "1d"}
    )
    assert r.status_code == status
    assert r.json() == {"error": {"code": code, "message": str(error)}}


def test_quotes_give_last_and_change_since_the_previous_daily_close(monkeypatch):
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now)  # the demo price moves with the clock
    c = client(classes=(AssetClass.CRYPTO, AssetClass.FX))
    items = ["crypto:BTC/USD", "fx:eur/usd", "equity:AAPL", "crypto:NOPE/USD"]
    btc, eur, aapl, nope = c.get("/api/quotes", params={"items": items}).json()
    daily = c.get(
        "/api/bars",
        params={"asset_class": "crypto", "symbol": "BTC/USD", "timeframe": "1d", "limit": 2},
    ).json()["bars"]
    previous, last = daily[0]["close"], daily[1]["close"]
    assert btc["last"] == last and btc["time"] == daily[1]["time"]
    assert btc["change"] == pytest.approx(last - previous)
    assert btc["change_pct"] == pytest.approx((last - previous) / previous * 100)
    assert (eur["symbol"], eur["price_precision"]) == ("EUR/USD", 5)
    assert aapl["error"]["code"] == "not_configured"
    assert nope["error"]["code"] == "unknown_symbol" and "last" not in nope


@pytest.mark.parametrize("item", ["crypto", "bonds:X", "crypto:"])
def test_quotes_reject_a_malformed_item(item):
    r = client().get("/api/quotes", params={"items": [item]})
    assert r.status_code == 400 and r.json()["error"]["code"] == "bad_request"


def test_volume_profile_shape():
    c = client()
    bars = c.get(
        "/api/bars",
        params={"asset_class": "crypto", "symbol": "BTC/USD", "timeframe": "1h", "limit": 50},
    ).json()["bars"]
    r = c.get(
        "/api/volume-profile",
        params={
            "asset_class": "crypto",
            "symbol": "BTC/USD",
            "start": bars[0]["time"],
            "end": bars[-1]["time"],
            "rows": 10,
            "value_area": 0.7,
        },
    )
    body = r.json()
    assert r.status_code == 200
    assert set(body) == {
        "timeframe_used", "volume_kind", "settled", "price_low", "price_high", "row_height",
        "rows", "poc_row", "vah", "val", "total_volume",
    }  # fmt: skip
    assert body["timeframe_used"] == "1m" and body["volume_kind"] == "real"
    assert len(body["rows"]) == 10
    assert set(body["rows"][0]) == {"price_low", "price_high", "up", "down"}
    assert body["price_low"] <= body["val"] < body["vah"] <= body["price_high"]
    assert 0 <= body["poc_row"] < 10


def test_volume_profile_rejects_a_backwards_range():
    r = client().get(
        "/api/volume-profile",
        params={"asset_class": "crypto", "symbol": "BTC/USD", "start": 2000, "end": 1000},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "bad_request"


# --- live stream -----------------------------------------------------------


def test_stream_sends_the_current_bar():
    with client().websocket_connect(
        "/api/stream?asset_class=crypto&symbol=BTC/USD&timeframe=1m"
    ) as ws:
        message = ws.receive_json()
    assert message["type"] == "bar"
    assert set(message["bar"]) == {"time", "open", "high", "low", "close", "volume"}
    assert message["bar"]["time"] % 60 == 0


def test_stream_builds_a_timeframe_the_provider_lacks():
    with client().websocket_connect(
        "/api/stream?asset_class=crypto&symbol=BTC/USD&timeframe=4h"
    ) as ws:
        message = ws.receive_json()
    assert message["bar"]["time"] % (4 * 3600) == 0


@pytest.mark.parametrize(
    ("query", "code"),
    [
        ("asset_class=crypto&symbol=BTC/USD&timeframe=2m", "bad_request"),
        ("asset_class=crypto&timeframe=1m", "bad_request"),
        ("asset_class=crypto&symbol=NOPE/USD&timeframe=1m", "unknown_symbol"),
        ("asset_class=equity&symbol=AAPL&timeframe=1h&session=night", "bad_request"),
    ],
)
def test_stream_errors_are_sent_then_the_socket_closes(query, code):
    with client().websocket_connect(f"/api/stream?{query}") as ws:
        message = ws.receive_json()
    assert message["type"] == "error"
    assert message["error"]["code"] == code


def test_stream_reports_a_provider_failure():
    class Broken(FakeProvider):
        async def stream_bars(self, instrument, timeframe):
            raise ProviderUnavailable("feed is down")
            yield

    with client(Broken()).websocket_connect(
        "/api/stream?asset_class=crypto&symbol=BTC/USD&timeframe=1m"
    ) as ws:
        message = ws.receive_json()
    assert message == {
        "type": "error",
        "error": {"code": "upstream_error", "message": "feed is down"},
    }


# --- Alpaca through the whole stack (made-up responses) ----------------------


@pytest.mark.parametrize("timeframe", ["1m", "1h", "4h", "1d", "1w", "1mo"])
def test_alpaca_stocks_through_the_api(timeframe):
    from backend.tests import alpaca_mock

    provider, _ = alpaca_mock.build()
    api = client(provider, classes=(AssetClass.EQUITY,))
    body = api.get(
        "/api/bars",
        params={"asset_class": "equity", "symbol": "aapl", "timeframe": timeframe, "limit": 50},
    ).json()
    assert body["instrument"]["symbol"] == "AAPL"
    assert body["instrument"]["session"] == "exchange"
    times = [b["time"] for b in body["bars"]]
    assert len(times) == 50 and times == sorted(set(times))
    if timeframe == "1mo":
        assert all(time.gmtime(t)[2:6] == (1, 0, 0, 0) for t in times)  # 1st, 00:00 UTC
    if timeframe in ("1d", "1w", "1mo"):
        assert all(t % 86400 == 0 for t in times)  # dates at 00:00 UTC
