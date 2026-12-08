"""Aggregation, backward paging and the cache."""

from backend.core.models import AssetClass, Bar, Timeframe
from backend.core.registry import Registry
from backend.services.bars import BarsService, aggregate, base_timeframe, bucket_start
from backend.tests.fake_provider import HISTORY_START, FakeProvider

HOUR, DAY = 3600, 86400
MONDAY = 1_704_067_200  # 2024-01-01 00:00 UTC, a Monday
NOW = MONDAY + 30 * DAY + 5 * HOUR + 1234


def bar(t: int, o: float, h: float, lo: float, c: float, v: float = 1) -> Bar:
    return Bar(time=t, open=o, high=h, low=lo, close=c, volume=v)


# --- aggregation -----------------------------------------------------------


def test_1h_to_4h_with_partial_last_bucket():
    hours = [bar(MONDAY + i * HOUR, 10 + i, 20 + i, 5 - i, 11 + i, v=2) for i in range(6)]
    out = aggregate(hours, Timeframe.H4)
    assert out == [
        bar(MONDAY, 10, 23, 2, 14, v=8),
        bar(MONDAY + 4 * HOUR, 14, 25, 0, 16, v=4),  # only two of four hours
    ]


def test_1d_to_1w_starts_on_monday_with_partial_last_bucket():
    days = [bar(MONDAY - DAY + i * DAY, 100 + i, 110 + i, 90 + i, 105 + i) for i in range(10)]
    out = aggregate(days, Timeframe.W1)
    assert [b.time for b in out] == [MONDAY - 7 * DAY, MONDAY, MONDAY + 7 * DAY]
    assert out[0] == bar(MONDAY - 7 * DAY, 100, 110, 90, 105, v=1)  # the Sunday alone
    assert out[1] == bar(MONDAY, 101, 117, 91, 112, v=7)
    assert out[2] == bar(MONDAY + 7 * DAY, 108, 119, 98, 114, v=2)


def test_aggregate_does_not_change_its_input():
    hours = [bar(MONDAY, 1, 2, 0, 1), bar(MONDAY + HOUR, 1, 5, 0, 3)]
    aggregate(hours, Timeframe.H4)
    assert hours[0] == bar(MONDAY, 1, 2, 0, 1)


def test_daily_bars_not_at_utc_midnight_fall_in_their_week():
    # Stock daily bars open at midnight New York time, e.g. 05:00 UTC.
    assert bucket_start(MONDAY + 5 * HOUR, Timeframe.W1) == MONDAY
    assert bucket_start(MONDAY + 6 * DAY + 5 * HOUR, Timeframe.W1) == MONDAY


def test_base_timeframe_picks_coarsest_native_divisor():
    class P:
        name = "p"
        native_timeframes = frozenset({Timeframe.M1, Timeframe.M15, Timeframe.D1, Timeframe.W1})

    assert base_timeframe(P, Timeframe.W1) is Timeframe.W1
    assert base_timeframe(P, Timeframe.H4) is Timeframe.M15
    assert base_timeframe(P, Timeframe.H1) is Timeframe.M15


# --- paging and cache ------------------------------------------------------


class Counting(FakeProvider):
    """The fake, recording each get_bars call."""

    def __init__(self):
        self.calls: list[tuple[Timeframe, int, int]] = []

    async def get_bars(self, instrument, timeframe, start, end):
        self.calls.append((timeframe, start, end))
        bars = await super().get_bars(instrument, timeframe, start, end)
        return [b for b in bars if b.time <= NOW]


class WeekdaysOnly(Counting):
    """An exchange-like market: bars only 14:00-21:00 UTC, Monday to Friday."""

    async def get_bars(self, instrument, timeframe, start, end):
        bars = await super().get_bars(instrument, timeframe, start, end)
        return [
            b for b in bars if (b.time // DAY + 3) % 7 < 5 and 14 * HOUR <= b.time % DAY < 21 * HOUR
        ]


def service(provider) -> BarsService:
    return BarsService(Registry({a: provider for a in AssetClass}), clock=lambda: NOW)


async def test_returns_last_limit_bars_before_end():
    svc = service(Counting())
    instrument, bars, has_more = await svc.bars(
        AssetClass.CRYPTO, "btc/usd", Timeframe.H1, limit=50
    )
    assert instrument.symbol == "BTC/USD"
    assert has_more
    assert len(bars) == 50
    assert bars[-1].time == NOW - NOW % HOUR  # the current bar
    assert [b.time for b in bars] == sorted({b.time for b in bars})

    _, older, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, bars[0].time, 50)
    assert older[-1].time == bars[0].time - HOUR  # contiguous, no overlap


async def test_aggregated_timeframes_page_on_whole_buckets():
    svc = service(Counting())
    _, bars, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4, limit=10)
    assert len(bars) == 10
    assert all(b.time % (4 * HOUR) == 0 for b in bars)
    _, older, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4, bars[0].time, 10)
    assert older[-1].time == bars[0].time - 4 * HOUR

    _, weeks, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.W1, limit=3)
    assert [b.time for b in weeks] == [MONDAY + 14 * DAY, MONDAY + 21 * DAY, MONDAY + 28 * DAY]


async def test_has_more_is_false_when_history_runs_out():
    svc = service(Counting())
    _, bars, has_more = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.D1, limit=5000)
    assert not has_more
    assert bars[0].time == HISTORY_START
    _, none, has_more = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.D1, HISTORY_START)
    assert none == [] and not has_more


async def test_pages_back_across_market_closures():
    svc = service(WeekdaysOnly())
    _, bars, has_more = await svc.bars(AssetClass.EQUITY, "AAPL", Timeframe.M15, limit=100)
    assert len(bars) == 100 and has_more  # 28 bars a day, so this spans a weekend
    assert bars[-1].time - bars[0].time > 3 * DAY


async def test_closed_bars_are_cached_and_the_current_bar_is_not():
    provider = Counting()
    svc = service(provider)
    _, first, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, limit=100)
    assert len(provider.calls) == 1

    _, again, _ = await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, limit=100)
    assert again == first
    # Only the tail that could still change is fetched again.
    ((_, start, _),) = provider.calls[1:]
    assert start >= NOW - 2 * HOUR

    # A range fully inside the cache costs nothing.
    await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, first[50].time, 20)
    assert len(provider.calls) == 2

    # Scrolling back fetches only what is older than the cache.
    await svc.bars(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1, first[0].time, 100)
    assert provider.calls[2][2] <= first[0].time
