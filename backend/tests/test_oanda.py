"""OANDA specifics beyond the shared provider contract. No network; made-up prices."""

import calendar
import re
from datetime import UTC, datetime

import pytest

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import ProviderAuthError, ProviderNotConfigured, ProviderUnavailable
from backend.core.registry import Registry
from backend.providers.common import BarBuilder
from backend.providers.oanda import OandaProvider, day_label
from backend.services.bars import BarsService, Series
from backend.services.quotes import quote
from backend.tests import oanda_mock
from backend.tests.oanda_mock import heartbeat, price_line

EUR = Instrument(
    symbol="EUR/USD",
    asset_class=AssetClass.FX,
    name="Euro / US Dollar",
    price_precision=5,
    volume_kind="tick",
    session="24x5",
)


def utc(*parts: int) -> int:
    return calendar.timegm(datetime(*parts, tzinfo=UTC).timetuple())


def dates(bars: list[Bar]) -> list[str]:
    return [datetime.fromtimestamp(b.time, UTC).strftime("%a %d") for b in bars]


def test_the_fx_day_takes_the_date_it_ends_on():
    # 17:00 New York is 22:00 UTC in winter and 21:00 UTC in summer.
    assert day_label(utc(2026, 1, 11, 22, 0)) == utc(2026, 1, 12)  # Sunday open -> Monday
    assert day_label(utc(2026, 1, 12, 21, 59)) == utc(2026, 1, 12)
    assert day_label(utc(2026, 7, 13, 21, 0)) == utc(2026, 7, 14)


async def test_daily_bars_sit_on_their_trading_day_across_a_clock_change():
    # US clocks moved on Sunday 8 March 2026; the week before and after.
    provider, _ = oanda_mock.build(now=utc(2026, 3, 20), market_hours=True)
    bars = await provider.get_bars(EUR, Timeframe.D1, utc(2026, 3, 2), utc(2026, 3, 14))
    assert dates(bars) == [
        "Mon 02", "Tue 03", "Wed 04", "Thu 05", "Fri 06",
        "Mon 09", "Tue 10", "Wed 11", "Thu 12", "Fri 13",
    ]  # fmt: skip
    assert all(b.time % 86_400 == 0 for b in bars)
    assert bars[0] == Bar(
        time=utc(2026, 3, 2), open=1.08, high=1.09, low=1.07, close=1.085, volume=7
    )


async def test_the_service_serves_the_fx_day_that_opened_at_17_00_new_york():
    # Wednesday 18:30 New York: Thursday's FX day is open and carries Thursday's date,
    # which is still ahead of the UTC clock.
    now = utc(2026, 3, 11, 22, 30)
    provider, _ = oanda_mock.build(now=now, market_hours=True)
    service = BarsService(Registry({AssetClass.FX: provider}), clock=lambda: now)
    _, bars, _ = await service.bars(Series(AssetClass.FX, "EUR/USD", Timeframe.D1), limit=3)
    assert dates(bars) == ["Tue 10", "Wed 11", "Thu 12"]
    last = await quote(service, AssetClass.FX, "EUR/USD")
    assert last["time"] == utc(2026, 3, 12)


async def test_nothing_past_the_bar_that_holds_now():
    now = utc(2026, 3, 11, 12, 0)
    provider, _ = oanda_mock.build(now=now, market_hours=True)
    bars = await provider.get_bars(EUR, Timeframe.D1, utc(2026, 3, 9), utc(2026, 4, 1))
    assert dates(bars) == ["Mon 09", "Tue 10", "Wed 11"]
    minutes = await provider.get_bars(EUR, Timeframe.M1, now - 120, now + 600)
    assert [b.time for b in minutes] == [now - 120, now - 60, now]


async def test_long_daily_ranges_stay_under_the_candle_limit():
    provider, _ = oanda_mock.build(now=utc(2026, 3, 20))
    bars = await provider.get_bars(EUR, Timeframe.D1, utc(2000, 1, 1), utc(2026, 3, 1))
    assert len(bars) > 9000  # more than one request's worth; the mock refuses over 5,000


async def test_search_finds_fx_pairs_only():
    provider, _ = oanda_mock.build()
    found = await provider.search("eur", AssetClass.FX)
    assert [i.symbol for i in found] == ["EUR/USD", "EUR/GBP"]
    assert found[1].name == "Euro / British Pound"
    jpy = (await provider.search("USDJPY", AssetClass.FX))[0]
    assert (jpy.symbol, jpy.price_precision, jpy.volume_kind) == ("USD/JPY", 3, "tick")
    assert await provider.search("XAU", AssetClass.FX) == []  # a metal, not FX
    assert await provider.search("SPX", AssetClass.FX) == []


async def test_only_reads():
    now = utc(2026, 3, 11, 12, 0, 30)
    provider, requests = oanda_mock.build(now=now, streams=[[price_line(now, 1.0950, 1.0952)]])
    await provider.search("EUR", AssetClass.FX)
    await provider.get_bars(EUR, Timeframe.H1, now - 86_400, now)
    stream = provider.stream_bars(EUR, Timeframe.M1)
    await anext(stream)
    await stream.aclose()
    allowed = re.compile(
        r"^/v3/(accounts|accounts/[^/]+/instruments|instruments/[A-Z]+_[A-Z]+/candles"
        r"|accounts/[^/]+/pricing/stream)$"
    )
    assert requests and all(r.method == "GET" for r in requests)
    assert all(allowed.match(r.url.path) for r in requests), [r.url.path for r in requests]
    assert all(r.headers["Authorization"] == "Bearer made-up-token" for r in requests)


async def test_stream_moves_the_bar_with_mid_prices():
    t0 = utc(2026, 3, 11, 12, 0)
    lines = [
        heartbeat(t0 + 2),
        price_line(t0 + 5, 1.0950, 1.0952),
        price_line(t0 + 65, 1.1, 1.1002),
    ]
    provider, requests = oanda_mock.build(now=t0 + 30, streams=[lines], resync_seconds=1e9)
    stream = provider.stream_bars(EUR, Timeframe.M1)
    bars = [await anext(stream) for _ in range(3)]
    await stream.aclose()
    assert bars[0] == Bar(time=t0, open=1.08, high=1.09, low=1.07, close=1.085, volume=7)
    assert bars[1] == Bar(time=t0, open=1.08, high=1.0951, low=1.07, close=1.0951, volume=8)
    assert bars[2] == Bar(
        time=t0 + 60, open=1.1001, high=1.1001, low=1.1001, close=1.1001, volume=1
    )
    stream_request = next(r for r in requests if r.url.path.endswith("/pricing/stream"))
    assert stream_request.url.params["instruments"] == "EUR_USD"


async def test_resync_takes_oandas_volume_and_keeps_the_streamed_close():
    t0 = utc(2026, 3, 11, 12, 0)
    provider, _ = oanda_mock.build(now=t0 + 30)
    builder = BarBuilder(60, Bar(time=t0, open=1.08, high=1.09, low=1.07, close=1.085, volume=7))
    builder.trade(t0 + 10, 1.0951, 1)
    builder.trade(t0 + 11, 1.0940, 1)
    bar = await provider._resynced(builder, EUR, Timeframe.M1)
    assert bar == Bar(time=t0, open=1.08, high=1.0951, low=1.07, close=1.094, volume=7)
    assert builder.bar == bar


async def test_stream_errors():
    now = utc(2026, 3, 11, 12, 0, 30)
    provider, _ = oanda_mock.build(now=now, streams=[401])
    with pytest.raises(ProviderAuthError):
        await anext(provider.stream_bars(EUR, Timeframe.M1))

    provider, _ = oanda_mock.build(now=now, streams=[[], [], [], []])
    stream = provider.stream_bars(EUR, Timeframe.M1)
    with pytest.raises(ProviderUnavailable):
        while True:
            await anext(stream)  # the current bar after each reconnect, then it gives up


def test_needs_a_token_and_a_known_environment(monkeypatch):
    monkeypatch.delenv("OANDA_API_TOKEN", raising=False)
    monkeypatch.delenv("OANDA_ENV", raising=False)
    with pytest.raises(ProviderNotConfigured):
        OandaProvider.from_env()
    monkeypatch.setenv("OANDA_API_TOKEN", "made-up")
    assert OandaProvider.from_env()._client.base_url.host == "api-fxpractice.oanda.com"
    monkeypatch.setenv("OANDA_ENV", "live")
    assert OandaProvider.from_env()._stream_client.base_url.host == "stream-fxtrade.oanda.com"
    monkeypatch.setenv("OANDA_ENV", "demo")
    with pytest.raises(ProviderNotConfigured):
        OandaProvider.from_env()


def test_registry_enables_fx_with_a_token(tmp_path, monkeypatch):
    config = tmp_path / "config.toml"
    config.write_text('[providers]\nfx = "oanda"\n')
    monkeypatch.delenv("OANDA_API_TOKEN", raising=False)
    monkeypatch.delenv("OANDA_ENV", raising=False)
    status = {s["asset_class"]: s for s in Registry.from_config(config).status()}
    assert not status["fx"]["enabled"]
    monkeypatch.setenv("OANDA_API_TOKEN", "made-up")
    status = {s["asset_class"]: s for s in Registry.from_config(config).status()}
    assert status["fx"] == {"asset_class": "fx", "enabled": True, "source": "OANDA"}
