"""The contract every provider must pass. Add a provider by adding one Case."""

import time
from collections.abc import Callable
from dataclasses import dataclass

import httpx
import pytest

from backend.core.models import AssetClass, Instrument, Timeframe
from backend.core.provider import (
    DataProvider,
    ProviderAuthError,
    ProviderRateLimited,
    ProviderUnavailable,
    UnknownSymbol,
)
from backend.tests import alpaca_mock, coinbase_mock, oanda_mock

START = 1_700_000_000 - 1_700_000_000 % 60  # an arbitrary fixed minute in the past


@dataclass
class Case:
    # scenario is "ok", "auth", "rate_limited", "down" or "network"
    build: Callable[[str], tuple[DataProvider, list[httpx.Request]]]
    instrument: Instrument
    native_symbol: str
    timeframe: Timeframe
    page_size: int


CASES = {
    "coinbase": Case(
        build=coinbase_mock.build,
        instrument=Instrument(
            symbol="BTC/USD",
            asset_class=AssetClass.CRYPTO,
            name="Bitcoin / United States Dollar",
            price_precision=2,
            volume_kind="real",
            session="24x7",
        ),
        native_symbol="BTC-USD",
        timeframe=Timeframe.M1,
        page_size=300,
    ),
    "alpaca": Case(
        build=alpaca_mock.build,
        instrument=Instrument(
            symbol="AAPL",
            asset_class=AssetClass.EQUITY,
            name="Apple Inc. Common Stock",
            price_precision=2,
            volume_kind="real",
            session="exchange",
        ),
        native_symbol="AAPL",
        timeframe=Timeframe.M1,
        page_size=10_000,
    ),
    "oanda": Case(
        build=oanda_mock.build,
        instrument=Instrument(
            symbol="EUR/USD",
            asset_class=AssetClass.FX,
            name="Euro / US Dollar",
            price_precision=5,
            volume_kind="tick",
            session="24x5",
        ),
        native_symbol="EUR_USD",
        timeframe=Timeframe.M1,
        page_size=4000,
    ),
}


@pytest.fixture(params=CASES)
def case(request) -> Case:
    return CASES[request.param]


async def test_bars_cover_the_range_across_pages(case: Case):
    provider, _ = case.build("ok")
    step = case.timeframe.seconds
    count = case.page_size * 2 + 17
    # Unaligned bounds: the first bar is the first boundary at or after start.
    start, end = START + 1, START + 1 + count * step
    bars = await provider.get_bars(case.instrument, case.timeframe, start, end)
    times = [b.time for b in bars]
    assert times == list(range(START + step, START + step + count * step, step))
    assert all(start <= t < end for t in times)


async def test_end_is_exclusive_and_start_inclusive(case: Case):
    provider, _ = case.build("ok")
    step = case.timeframe.seconds
    bars = await provider.get_bars(case.instrument, case.timeframe, START, START + 3 * step)
    assert [b.time for b in bars] == [START, START + step, START + 2 * step]


async def test_empty_range(case: Case):
    provider, _ = case.build("ok")
    assert await provider.get_bars(case.instrument, case.timeframe, START, START) == []


async def test_native_symbol_stays_inside_the_provider(case: Case):
    provider, requests = case.build("ok")
    await provider.get_bars(case.instrument, case.timeframe, START, START + 60)
    assert any(case.native_symbol in str(r.url) for r in requests)
    found = await provider.search(case.instrument.symbol, case.instrument.asset_class)
    assert found[0] == case.instrument
    if case.native_symbol != case.instrument.symbol:  # stocks use the same symbol in both
        assert all(case.native_symbol != i.symbol for i in found)


async def test_search_other_asset_class_is_empty(case: Case):
    provider, _ = case.build("ok")
    other = next(a for a in AssetClass if a not in provider.asset_classes)
    assert await provider.search(case.instrument.symbol, other) == []


@pytest.mark.parametrize(
    ("scenario", "error"),
    [
        ("auth", ProviderAuthError),
        ("rate_limited", ProviderRateLimited),
        ("down", ProviderUnavailable),
        ("network", ProviderUnavailable),
    ],
)
async def test_errors(case: Case, scenario: str, error: type[Exception]):
    provider, _ = case.build(scenario)
    with pytest.raises(error):
        await provider.get_bars(case.instrument, case.timeframe, START, START + 60)


async def test_unknown_symbol(case: Case):
    provider, _ = case.build("ok")
    missing = case.instrument.model_copy(update={"symbol": "NOPE/NOPE"})
    with pytest.raises(UnknownSymbol):
        await provider.get_bars(missing, case.timeframe, START, START + 60)


async def test_only_bars_before_the_current_one_count_as_settled(case: Case):
    provider, _ = case.build("ok")
    now = int(time.time())
    settled = provider.settled_before(case.timeframe, now)
    assert settled <= now - now % case.timeframe.seconds
    assert settled > now - 3600  # and not much is held back
