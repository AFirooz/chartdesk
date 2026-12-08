"""Coinbase-specific behaviour beyond the shared contract."""

from backend.core.models import AssetClass, Instrument, Timeframe
from backend.providers.coinbase import _decimals
from backend.tests import coinbase_mock

BTC = Instrument(
    symbol="BTC/USD",
    asset_class=AssetClass.CRYPTO,
    name="x",
    price_precision=2,
    volume_kind="real",
    session="24x7",
)


async def test_candle_fields_are_mapped_in_coinbase_order():
    provider, _ = coinbase_mock.build()
    (bar,) = await provider.get_bars(BTC, Timeframe.H1, 3600 * 1000, 3600 * 1001)
    # mock candle: [time, low=99, high=101, open=100, close=100.5, volume=1.5]
    assert (bar.low, bar.high, bar.open, bar.close, bar.volume) == (99, 101, 100, 100.5, 1.5)


async def test_times_are_sent_as_iso_strings():
    provider, requests = coinbase_mock.build()
    await provider.get_bars(BTC, Timeframe.D1, 0, 86400)
    assert requests[0].url.params["start"] == "1970-01-01T00:00:00Z"
    assert requests[0].url.params["end"] == "1970-01-01T00:00:00Z"  # inclusive end, one candle


async def test_search_ranks_usd_first_and_skips_delisted():
    provider, _ = coinbase_mock.build()
    found = await provider.search("btc", AssetClass.CRYPTO)
    assert [i.symbol for i in found] == ["BTC/USD", "BTC/EUR"]
    assert found[0].name == "Bitcoin / United States Dollar"
    assert await provider.search("old", AssetClass.CRYPTO) == []
    assert (await provider.search("dogecoin", AssetClass.CRYPTO))[0].price_precision == 5


async def test_product_list_is_fetched_once():
    provider, requests = coinbase_mock.build()
    await provider.search("btc", AssetClass.CRYPTO)
    await provider.search("doge", AssetClass.CRYPTO)
    assert sorted(r.url.path for r in requests) == ["/currencies", "/products"]


def test_decimals():
    assert [_decimals(x) for x in ("0.01", "1", "0.00000001", "0.10")] == [2, 0, 8, 1]
