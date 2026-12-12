"""Regular trading hours for stocks: bars, paging, the live bar, the volume profile."""

import asyncio
from datetime import UTC, datetime

import pytest

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.registry import Registry
from backend.services import session
from backend.services.bars import BarsService, Series
from backend.services.streams import StreamHub
from backend.services.volume_profile import profile_for_range
from backend.tests.fake_provider import FakeProvider
from backend.tests.test_streams import BTC, ScriptedProvider, bar

HOUR, DAY = 3600, 86400
JULY17 = int(datetime(2024, 7, 17, tzinfo=UTC).timestamp())  # a Wednesday; New York on summer time
JAN17 = int(datetime(2024, 1, 17, tzinfo=UTC).timestamp())  # a Wednesday; winter time
EQUITY = AssetClass.EQUITY


def service(now: int, provider=None) -> BarsService:
    provider = provider or FakeProvider()
    return BarsService(Registry({a: provider for a in AssetClass}), clock=lambda: now)


def hours_into(day: int, bars: list[Bar]) -> list[float]:
    return [(b.time - day) / HOUR for b in bars]


def test_the_open_and_close_follow_new_york_time():
    assert session.hours(JULY17 + 15 * HOUR) == (JULY17 + 27 * HOUR // 2, JULY17 + 20 * HOUR)
    assert session.hours(JAN17 + 15 * HOUR) == (JAN17 + 29 * HOUR // 2, JAN17 + 21 * HOUR)
    assert not session.regular(JULY17 + 13 * HOUR) and session.regular(JULY17 + 27 * HOUR // 2)
    assert not session.regular(JULY17 + 20 * HOUR)


async def test_1h_bars_start_at_the_open_and_the_last_is_a_half_hour():
    svc = service(JULY17 + 22 * HOUR)
    _, bars, _ = await svc.bars(Series(EQUITY, "AAPL", Timeframe.H1, True), limit=7)
    assert hours_into(JULY17, bars) == [13.5, 14.5, 15.5, 16.5, 17.5, 18.5, 19.5]
    _, quarters = await svc.range(
        Series(EQUITY, "AAPL", Timeframe.M15), JULY17 + 39 * HOUR // 2, JULY17 + 21 * HOUR
    )
    last_two = quarters[:2]  # 15:30 and 15:45 New York; nothing after the close counts
    assert bars[-1].open == last_two[0].open and bars[-1].close == last_two[-1].close
    assert bars[-1].volume == sum(q.volume for q in last_two)


async def test_4h_bars_on_winter_time():
    svc = service(JAN17 + 23 * HOUR)
    _, bars, _ = await svc.bars(Series(EQUITY, "AAPL", Timeframe.H4, True), limit=2)
    assert hours_into(JAN17, bars) == [14.5, 18.5]


async def test_pages_back_day_by_day_inside_regular_hours():
    svc = service(JULY17 + 22 * HOUR)
    _, bars, has_more = await svc.bars(Series(EQUITY, "AAPL", Timeframe.M5, True), limit=200)
    assert len(bars) == 200 and has_more  # 78 a day, so three days
    assert all(session.regular(b.time) for b in bars)
    assert bars[-1].time == JULY17 + 20 * HOUR - 300
    _, older, _ = await svc.bars(
        Series(EQUITY, "AAPL", Timeframe.H1, True), JULY17 + 27 * HOUR // 2, 7
    )
    assert hours_into(JULY17 - DAY, older) == [13.5, 14.5, 15.5, 16.5, 17.5, 18.5, 19.5]


async def test_nothing_changes_for_crypto_or_daily_stock_bars():
    svc = service(JULY17 + 22 * HOUR)
    for asset_class, symbol, timeframe in [
        (AssetClass.CRYPTO, "BTC/USD", Timeframe.H1),
        (EQUITY, "AAPL", Timeframe.D1),
    ]:
        _, extended, _ = await svc.bars(Series(asset_class, symbol, timeframe), limit=50)
        _, regular, _ = await svc.bars(Series(asset_class, symbol, timeframe, True), limit=50)
        assert regular == extended


async def test_volume_profile_counts_regular_hours_only():
    svc = service(JULY17 + 22 * HOUR)
    day = (JULY17, JULY17 + DAY)
    _, minutes = await svc.range(Series(EQUITY, "AAPL", Timeframe.M1), *day)
    inside = sum(m.volume for m in minutes if session.regular(m.time))
    profile = await profile_for_range(svc, EQUITY, "AAPL", *day, regular=True)
    assert profile["total_volume"] == pytest.approx(inside)
    assert inside < sum(m.volume for m in minutes)


AAPL = Instrument(
    symbol="AAPL",
    asset_class=EQUITY,
    name="x",
    price_precision=2,
    volume_kind="real",
    session="exchange",
)


class StockStream(ScriptedProvider):
    asset_classes = frozenset({EQUITY, AssetClass.CRYPTO})
    native_timeframes = frozenset({Timeframe.M15, Timeframe.H1})

    async def search(self, query, asset_class):
        return [AAPL] if asset_class is EQUITY else [BTC]


async def test_the_live_hour_skips_trades_outside_regular_hours():
    open_ = JULY17 + 27 * HOUR // 2
    provider = StockStream([bar(open_, 10, 12, 9, 11, v=2)])
    stream = service(open_ + 600, provider).stream(Series(EQUITY, "AAPL", Timeframe.H1, True))
    for item in [
        bar(open_ - 900, 1, 1, 1, 1),  # pre-market
        bar(open_ + 900, 11, 15, 10, 14, v=3),  # 09:45, the same hour
        bar(open_ + HOUR, 20, 21, 19, 20, v=5),  # 10:30 starts the next hour
    ]:
        provider.queue.put_nowait(item)
    got = [await anext(stream) for _ in range(2)]
    await stream.aclose()
    assert got == [bar(open_, 10, 15, 9, 14, v=5), bar(open_ + HOUR, 20, 21, 19, 20, v=5)]


async def test_before_the_open_the_live_bar_waits_for_the_open():
    open_ = JULY17 + 27 * HOUR // 2
    provider = StockStream()
    stream = service(open_ - HOUR, provider).stream(Series(EQUITY, "AAPL", Timeframe.M15, True))
    provider.queue.put_nowait(bar(open_ - 900, 1, 1, 1, 1))
    provider.queue.put_nowait(bar(open_, 5, 6, 4, 5))
    assert await anext(stream) == bar(open_, 5, 6, 4, 5)
    await stream.aclose()


async def test_one_upstream_when_regular_hours_change_nothing():
    provider = StockStream()
    hub = StreamHub(service(JULY17, provider))
    async with (
        hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, True)),
        hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1)),
    ):
        assert hub.active() == 1
        async with hub.subscribe(Series(EQUITY, "AAPL", Timeframe.H1, True)):
            async with hub.subscribe(Series(EQUITY, "AAPL", Timeframe.H1)):
                assert hub.active() == 3
    await asyncio.sleep(0)
