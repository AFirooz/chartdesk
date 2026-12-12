"""Aggregation, backward paging and the cache."""

import pytest

from backend.core.models import AssetClass, Bar, Timeframe
from backend.core.registry import Registry
from backend.services.bars import (
    BarsService,
    Series,
    aggregate,
    base_timeframe,
    bucket_end,
    bucket_start,
)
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


# --- monthly ----------------------------------------------------------------

JAN, FEB, MAR = MONDAY, MONDAY + 31 * DAY, MONDAY + 60 * DAY  # 2024, a leap year
DEC_2023 = MONDAY - 31 * DAY


def test_month_boundaries_are_calendar_months_in_utc():
    assert bucket_start(JAN, Timeframe.MO1) == JAN
    assert bucket_start(FEB - 1, Timeframe.MO1) == JAN
    assert bucket_start(FEB + 28 * DAY + 5 * HOUR, Timeframe.MO1) == FEB  # 29 Feb
    assert bucket_end(JAN, Timeframe.MO1) == FEB
    assert bucket_end(FEB + 3 * DAY, Timeframe.MO1) == MAR
    assert bucket_end(DEC_2023 + 30 * DAY, Timeframe.MO1) == JAN  # December rolls over the year
    assert bucket_end(JAN, Timeframe.W1) == JAN + 7 * DAY


def test_days_to_months_with_a_partial_current_month():
    # 30 Dec 2023 to 2 Mar 2024: two days of December, all of January and February,
    # and two days of March so far.
    days = [
        bar(DEC_2023 + 29 * DAY + i * DAY, 100 + i, 110 + i, 90 - i, 101 + i, v=i + 1)
        for i in range(64)
    ]
    out = aggregate(days, Timeframe.MO1)
    assert [b.time for b in out] == [DEC_2023, JAN, FEB, MAR]
    assert out[0] == bar(DEC_2023, 100, 111, 89, 102, v=1 + 2)
    assert out[1] == bar(JAN, 102, 142, 58, 133, v=sum(range(3, 34)))
    assert out[2] == bar(FEB, 133, 171, 29, 162, v=sum(range(34, 63)))  # 29 days
    assert out[3] == bar(MAR, 162, 173, 27, 164, v=63 + 64)


def test_months_are_built_from_daily_bars():
    class P:
        name = "p"
        native_timeframes = frozenset({Timeframe.M1, Timeframe.H1, Timeframe.D1})

    class IntradayOnly:
        name = "q"
        native_timeframes = frozenset({Timeframe.M1, Timeframe.H1})

    assert base_timeframe(P, Timeframe.MO1) is Timeframe.D1
    assert base_timeframe(IntradayOnly, Timeframe.MO1) is Timeframe.H1


async def test_monthly_bars_page_on_calendar_months():
    svc = service(Counting())
    _, months, has_more = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.MO1), limit=5000
    )
    assert not has_more
    assert months[0].time == HISTORY_START  # 2020-01-01
    assert months[-1].time == JAN  # NOW is 31 January: the current month is partial
    assert len(months) == 4 * 12 + 1
    _, days, _ = await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.D1), limit=5000)
    january = [d for d in days if JAN <= d.time < FEB]
    assert len(january) == 31
    last = months[-1]
    assert (last.time, last.open, last.high, last.low, last.close) == (
        JAN,
        january[0].open,
        max(d.high for d in january),
        min(d.low for d in january),
        january[-1].close,
    )
    assert last.volume == pytest.approx(sum(d.volume for d in january))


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
        Series(AssetClass.CRYPTO, "btc/usd", Timeframe.H1), limit=50
    )
    assert instrument.symbol == "BTC/USD"
    assert has_more
    assert len(bars) == 50
    assert bars[-1].time == NOW - NOW % HOUR  # the current bar
    assert [b.time for b in bars] == sorted({b.time for b in bars})

    _, older, _ = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1), bars[0].time, 50
    )
    assert older[-1].time == bars[0].time - HOUR  # contiguous, no overlap


async def test_aggregated_timeframes_page_on_whole_buckets():
    svc = service(Counting())
    _, bars, _ = await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4), limit=10)
    assert len(bars) == 10
    assert all(b.time % (4 * HOUR) == 0 for b in bars)
    _, older, _ = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4), bars[0].time, 10
    )
    assert older[-1].time == bars[0].time - 4 * HOUR

    _, weeks, _ = await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.W1), limit=3)
    assert [b.time for b in weeks] == [MONDAY + 14 * DAY, MONDAY + 21 * DAY, MONDAY + 28 * DAY]


async def test_has_more_is_false_when_history_runs_out():
    svc = service(Counting())
    _, bars, has_more = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.D1), limit=5000
    )
    assert not has_more
    assert bars[0].time == HISTORY_START
    _, none, has_more = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.D1), HISTORY_START
    )
    assert none == [] and not has_more


async def test_one_window_when_history_starts_inside_it():
    # Monthly bars asked for 1,000 months back: one window of daily bars, not decades of
    # empty pages, and no further window once a long stretch before the first bar shows
    # where history began.
    provider = Counting()
    svc = service(provider)
    _, months, has_more = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.MO1), limit=1000
    )
    assert not has_more and months[0].time == HISTORY_START
    ((timeframe, start, _),) = provider.calls
    assert timeframe is Timeframe.D1 and start >= NOW - 5000 * DAY - 31 * DAY


async def test_pages_back_across_market_closures():
    svc = service(WeekdaysOnly())
    _, bars, has_more = await svc.bars(Series(AssetClass.EQUITY, "AAPL", Timeframe.M15), limit=100)
    assert len(bars) == 100 and has_more  # 28 bars a day, so this spans a weekend
    assert bars[-1].time - bars[0].time > 3 * DAY


async def test_closed_bars_are_cached_and_the_current_bar_is_not():
    provider = Counting()
    svc = service(provider)
    _, first, _ = await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1), limit=100)
    assert len(provider.calls) == 1

    _, again, _ = await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1), limit=100)
    assert again == first
    # Only the tail that could still change is fetched again.
    ((_, start, _),) = provider.calls[1:]
    assert start >= NOW - 2 * HOUR

    # A range fully inside the cache costs nothing.
    await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1), first[50].time, 20)
    assert len(provider.calls) == 2

    # Scrolling back fetches only what is older than the cache.
    await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1), first[0].time, 100)
    assert provider.calls[2][2] <= first[0].time


class Delayed(Counting):
    """A feed whose newest bars are understated for a while, like a consolidated tape
    served 16 minutes late: until a bar settles, its volume reads half."""

    SETTLE = 16 * 60

    def __init__(self, clock):
        super().__init__()
        self.clock = clock

    def settled_before(self, timeframe, now):
        return (now - self.SETTLE) // timeframe.seconds * timeframe.seconds

    async def get_bars(self, instrument, timeframe, start, end):
        bars = await super().get_bars(instrument, timeframe, start, end)
        settled = self.settled_before(timeframe, int(self.clock()))
        return [
            b if b.time < settled else b.model_copy(update={"volume": b.volume / 2}) for b in bars
        ]


async def test_bars_the_provider_has_not_settled_are_not_cached():
    now = [NOW]
    provider = Delayed(lambda: now[0])
    svc = BarsService(Registry({a: provider for a in AssetClass}), clock=lambda: now[0])
    await svc.bars(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.M5), limit=20)

    now[0] = NOW + HOUR  # every bar up to NOW has settled since
    instrument, later, _ = await svc.bars(
        Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.M5), limit=40
    )
    truth = await FakeProvider().get_bars(instrument, Timeframe.M5, later[0].time, NOW + 1)
    assert later == truth
