"""Coinbase live bars from the WebSocket feed, against a scripted feed. No network."""

import json
import time

import pytest

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import ProviderUnavailable, UnknownSymbol
from backend.providers.coinbase import BarBuilder
from backend.tests import coinbase_mock

BTC = Instrument(
    symbol="BTC/USD",
    asset_class=AssetClass.CRYPTO,
    name="x",
    price_precision=2,
    volume_kind="real",
    session="24x7",
)


def match(t: float, price: float, size: float, product: str = "BTC-USD") -> str:
    iso = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + f".{int(t % 1 * 1e6):06d}Z"
    return json.dumps(
        {
            "type": "match",
            "product_id": product,
            "time": iso,
            "price": str(price),
            "size": str(size),
            "side": "buy",
            "trade_id": 1,
            "sequence": 1,
        }
    )


class FakeFeed:
    """Plays a list of connections; each is a list of messages, or an exception to raise."""

    def __init__(self, *connections):
        self.connections = list(connections)
        self.sent: list[dict] = []
        self.opened = 0

    def __call__(self, url: str):
        assert url == "wss://ws-feed.exchange.coinbase.com"
        self.opened += 1
        script = self.connections.pop(0) if self.connections else OSError("refused")
        feed = self

        class Connection:
            async def __aenter__(self):
                if isinstance(script, Exception):
                    raise script
                return self

            async def __aexit__(self, *exc):
                return False

            async def send(self, message: str):
                feed.sent.append(json.loads(message))

            async def __aiter__(self):
                for message in script:
                    yield message

        return Connection()


def provider_with(feed: FakeFeed):
    provider, requests = coinbase_mock.build()
    provider._connect = feed
    return provider, requests


async def take(stream, n: int) -> list[Bar]:
    out = []
    async for bar in stream:
        out.append(bar)
        if len(out) == n:
            break
    await stream.aclose()
    return out


def test_builder_moves_the_bar_and_starts_a_new_one_at_the_boundary():
    builder = BarBuilder(60, Bar(time=120, open=10, high=12, low=9, close=11, volume=2))
    assert builder.trade(150.5, 13, 0.5) == Bar(
        time=120, open=10, high=13, low=9, close=13, volume=2.5
    )
    assert builder.trade(170, 8, 1).low == 8
    assert builder.trade(100, 99, 1) is None  # late trade from an older bar
    assert builder.trade(185, 7, 3) == Bar(time=180, open=7, high=7, low=7, close=7, volume=3)


def test_builder_starts_from_the_first_trade_when_there_is_no_candle_yet():
    assert BarBuilder(60).trade(61, 5, 1) == Bar(time=60, open=5, high=5, low=5, close=5, volume=1)


async def test_stream_starts_from_the_rest_candle_then_applies_matches():
    now = time.time()
    minute = int(now) - int(now) % 60
    feed = FakeFeed(
        [
            json.dumps({"type": "subscriptions", "channels": []}),
            json.dumps({"type": "last_match", "product_id": "BTC-USD"}),  # ignored
            match(minute + 1, 102, 0.25),
            match(minute + 2, 50, 0.25, product="ETH-USD"),  # other product, ignored
            match(minute + 60, 98, 1),  # next minute
        ]
    )
    provider, requests = provider_with(feed)
    bars = await take(provider.stream_bars(BTC, Timeframe.M1), 3)
    assert feed.sent == [{"type": "subscribe", "product_ids": ["BTC-USD"], "channels": ["matches"]}]
    assert requests[0].url.path == "/products/BTC-USD/candles"
    # mock candle: low 99, high 101, open 100, close 100.5, volume 1.5
    assert bars[0] == Bar(time=minute, open=100, high=101, low=99, close=100.5, volume=1.5)
    assert bars[1] == Bar(time=minute, open=100, high=102, low=99, close=102, volume=1.75)
    assert bars[2] == Bar(time=minute + 60, open=98, high=98, low=98, close=98, volume=1)


async def test_unknown_product_raises_unknown_symbol():
    error = json.dumps(
        {
            "type": "error",
            "message": "Failed to subscribe",
            "reason": "BTC-USD is not a valid product",
        }
    )
    provider, _ = provider_with(FakeFeed([error]))
    with pytest.raises(UnknownSymbol):
        await take(provider.stream_bars(BTC, Timeframe.M1), 5)


async def test_reconnects_after_a_drop_then_gives_up():
    now = time.time()
    feed = FakeFeed([match(now, 1, 1)], OSError("dropped"), OSError("dropped"))
    provider, _ = provider_with(feed)
    stream = provider.stream_bars(BTC, Timeframe.M1)
    got = []
    with pytest.raises(ProviderUnavailable):
        async for bar in stream:
            got.append(bar)
    # Connection 1 gives the candle and one trade, then ends: failure 1. Connections 2
    # and 3 fail: three in a row, so it gives up.
    assert len(got) == 2
    assert feed.opened == 3
