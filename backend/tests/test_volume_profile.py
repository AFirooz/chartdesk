"""The FRVP math, and which bars it is fed."""

import pytest

from backend.core.models import AssetClass, Bar, Timeframe
from backend.core.registry import Registry
from backend.services.bars import BarsService, Series
from backend.services.volume_profile import profile_for_range, volume_profile
from backend.tests.fake_provider import FakeProvider

DAY = 86400
NOW = 1_704_067_200 + 40 * DAY  # a fixed "now": 40 days after Mon 2024-01-01 00:00 UTC


def bar(low: float, high: float, volume: float, up: bool = True, time: int = 0) -> Bar:
    o, c = (low, high) if up else (high, low)
    return Bar(time=time, open=o, high=high, low=low, close=c, volume=volume)


def totals(profile: dict) -> list[float]:
    return [pytest.approx(row["up"] + row["down"]) for row in profile["rows"]]


# --- the math --------------------------------------------------------------


def test_one_bar_spreads_evenly_over_its_range():
    p = volume_profile([bar(10, 20, 100)], rows=4)
    assert (p["price_low"], p["price_high"], p["row_height"]) == (10, 20, 2.5)
    assert [(r["price_low"], r["price_high"]) for r in p["rows"]] == [
        (10, 12.5), (12.5, 15), (15, 17.5), (17.5, 20),
    ]  # fmt: skip
    assert totals(p) == [25, 25, 25, 25]
    assert all(r["down"] == 0 for r in p["rows"])
    assert p["total_volume"] == pytest.approx(100)


def test_zero_range_bar_gives_all_its_volume_to_one_row():
    p = volume_profile([bar(10, 20, 40), bar(17, 17, 60)], rows=4)
    assert totals(p) == [10, 10, 70, 10]  # 17 is in the third row, [15, 17.5)
    # At the very top of the range it goes in the top row, not past it.
    p = volume_profile([bar(10, 20, 40), bar(20, 20, 60)], rows=4)
    assert totals(p) == [10, 10, 10, 70]


def test_bar_spanning_all_rows_and_partial_overlap():
    # Second bar covers [12, 16]: 0.5 of row 0's... rows are [10,14), [14,18), [18,22].
    p = volume_profile([bar(10, 22, 30), bar(12, 16, 40)], rows=3)
    assert totals(p) == [10 + 20, 10 + 20, 10]


def test_up_and_down_volume_are_kept_apart():
    p = volume_profile([bar(10, 20, 100, up=True), bar(10, 20, 60, up=False)], rows=2)
    assert [(r["up"], r["down"]) for r in p["rows"]] == [(50, 30), (50, 30)]
    doji = Bar(time=0, open=15, high=20, low=10, close=15, volume=8)  # close == open is "up"
    assert volume_profile([doji], rows=1)["rows"][0]["up"] == 8


def test_poc_is_the_biggest_row():
    p = volume_profile([bar(0, 40, 40), bar(30, 40, 50)], rows=4)
    assert totals(p) == [10, 10, 10, 60]
    assert p["poc_row"] == 3


def test_poc_tie_takes_the_row_nearest_the_middle():
    # Rows of 10: totals 50, 10, 50, 10, 10 -> rows 0 and 2 tie; row 2 is the middle.
    bars = [bar(0, 50, 50), bar(0, 10, 40), bar(20, 30, 40)]
    p = volume_profile(bars, rows=5)
    assert totals(p) == [50, 10, 50, 10, 10]
    assert p["poc_row"] == 2
    # A flat profile ties everywhere: the middle wins, and the lower of the two middles.
    assert volume_profile([bar(0, 50, 50)], rows=5)["poc_row"] == 2
    assert volume_profile([bar(0, 40, 40)], rows=4)["poc_row"] == 1


def test_value_area_walks_out_from_the_poc_taking_the_larger_side():
    # Rows of 10 with totals: 5, 20, 40, 10, 15, 10  (total 100, POC row 2)
    volumes = [5, 20, 40, 10, 15, 10]
    bars = [bar(i * 10, i * 10 + 10, v) for i, v in enumerate(volumes)]
    p = volume_profile(bars, rows=6, value_area=0.70)
    assert totals(p) == volumes and p["poc_row"] == 2
    # 40 -> below 20 beats above 10 (60) -> above 10 beats below 5 (70): rows 1..3.
    assert (p["val"], p["vah"]) == (10, 40)
    # 75% needs one more: above 15 beats below 5 -> rows 1..4.
    p = volume_profile(bars, rows=6, value_area=0.75)
    assert (p["val"], p["vah"]) == (10, 50)


def test_value_area_adds_both_sides_on_a_tie_and_stops_at_the_edges():
    bars = [bar(i * 10, i * 10 + 10, v) for i, v in enumerate([10, 30, 10])]
    p = volume_profile(bars, rows=3, value_area=0.70)
    assert (p["val"], p["vah"]) == (0, 30)  # 30, then both 10s at once
    # POC at the bottom: only "above" exists, so it walks up.
    bars = [bar(i * 10, i * 10 + 10, v) for i, v in enumerate([50, 30, 20])]
    p = volume_profile(bars, rows=3, value_area=0.70)
    assert (p["val"], p["vah"]) == (0, 20)
    assert volume_profile(bars, rows=3, value_area=1.0)["vah"] == 30


def test_total_volume_is_conserved():
    bars = [
        bar(101.3, 109.9, 12.5), bar(99.2, 104.4, 7.25, up=False), bar(103, 103, 3),
        bar(95.5, 111.1, 40.125), bar(110.9, 111.1, 0.5, up=False),
    ]  # fmt: skip
    for rows in (1, 7, 24, 100):
        p = volume_profile(bars, rows=rows)
        assert sum(r["up"] + r["down"] for r in p["rows"]) == pytest.approx(63.375)
        assert p["total_volume"] == pytest.approx(63.375)
        assert p["val"] <= p["rows"][p["poc_row"]]["price_low"]
        assert p["vah"] >= p["rows"][p["poc_row"]]["price_high"]


def test_all_bars_at_one_price_and_no_bars():
    p = volume_profile([bar(5, 5, 10), bar(5, 5, 20)], rows=4)
    assert p["row_height"] == 0 and p["total_volume"] == 30
    assert p["rows"][0]["up"] == 30 and len(p["rows"]) == 4
    assert (p["val"], p["vah"]) == (5, 5)
    empty = volume_profile([], rows=4)
    assert empty["rows"] == [] and empty["poc_row"] is None and empty["total_volume"] == 0


def test_same_input_gives_the_same_output():
    bars = [bar(10 + i % 7, 20 + i % 5, 1 + i % 3, up=i % 2 == 0) for i in range(200)]
    assert volume_profile(bars) == volume_profile(list(bars))


# --- choosing the bars -----------------------------------------------------


class Limited(FakeProvider):
    """The fake, cut off at NOW, with 1m history that only goes back 10 days."""

    minute_history = 10 * DAY

    def __init__(self):
        self.calls: list[Timeframe] = []

    async def get_bars(self, instrument, timeframe, start, end):
        self.calls.append(timeframe)
        bars = await super().get_bars(instrument, timeframe, start, end)
        oldest = NOW - self.minute_history if timeframe is Timeframe.M1 else 0
        return [b for b in bars if oldest <= b.time <= NOW]


class WeekdaysOnly(Limited):
    """An exchange-like market with full history: bars 14:00-21:00 UTC, Monday to Friday."""

    minute_history = 10_000 * DAY

    async def get_bars(self, instrument, timeframe, start, end):
        bars = await super().get_bars(instrument, timeframe, start, end)
        return [
            b for b in bars if (b.time // DAY + 3) % 7 < 5 and 14 * 3600 <= b.time % DAY < 21 * 3600
        ]


def service(provider) -> BarsService:
    return BarsService(Registry({a: provider for a in AssetClass}), clock=lambda: NOW)


async def test_uses_the_finest_timeframe_within_5000_bars():
    svc = service(Limited())
    one_day = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - DAY, NOW)
    assert one_day["timeframe_used"] == "1m"  # 1,440 bars
    assert one_day["volume_kind"] == "real" and len(one_day["rows"]) == 24

    five_days = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - 5 * DAY, NOW)
    assert five_days["timeframe_used"] == "5m"  # 7,200 one-minute bars is too many


async def test_year_long_range_uses_daily_bars():
    svc = service(Limited())
    year = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - 365 * DAY, NOW)
    assert year["timeframe_used"] == "1d"
    month = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - 30 * DAY, NOW)
    assert month["timeframe_used"] == "15m"  # 2,880 bars


async def test_falls_back_when_history_does_not_reach_the_start():
    provider = Limited()
    svc = service(provider)
    # 2 days, 12 days ago: 1m would fit but its history starts 10 days ago.
    p = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - 12 * DAY, NOW - 10 * DAY)
    assert p["timeframe_used"] == "5m"
    assert p["total_volume"] > 0
    # Partly covered is not enough either: the first 1m bar is a day late.
    p = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - 11 * DAY, NOW - 9 * DAY)
    assert p["timeframe_used"] == "5m"


async def test_a_market_closure_at_the_start_is_not_a_fallback():
    svc = service(WeekdaysOnly())
    saturday = 1_704_067_200 + 5 * DAY  # 2024-01-06 00:00 UTC; first bars Monday 14:00
    p = await profile_for_range(svc, AssetClass.EQUITY, "AAPL", saturday, saturday + 3 * DAY)
    assert p["timeframe_used"] == "1m"
    assert p["total_volume"] > 0


async def test_tick_volume_is_labelled_and_an_empty_range_is_an_empty_profile():
    svc = service(Limited())
    fx = await profile_for_range(svc, AssetClass.FX, "EUR/USD", NOW - DAY, NOW)
    assert fx["volume_kind"] == "tick"
    before_history = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", DAY, 3 * DAY)
    assert before_history["rows"] == [] and before_history["total_volume"] == 0


async def test_a_profile_is_settled_once_none_of_its_bars_can_change():
    svc = service(Limited())  # the clock reads NOW; the bar that opens at NOW is the current one
    ended = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - DAY, NOW)
    assert ended["settled"] is True
    live = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - DAY, NOW + 60)
    assert live["settled"] is False
    ahead = await profile_for_range(svc, AssetClass.CRYPTO, "BTC/USD", NOW - DAY, NOW + DAY)
    assert ahead["settled"] is False


async def test_a_last_bar_that_runs_past_the_end_must_be_settled_too():
    hour = 3600
    later = BarsService(Registry({a: Limited() for a in AssetClass}), clock=lambda: NOW + 3 * hour)
    four_hours = Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4)  # built from 1h bars
    assert await later.settled(four_hours, NOW) is True
    # The 4h bar that opened at NOW holds the range's last hours and is still the current one.
    assert await later.settled(four_hours, NOW + 2 * hour) is False
