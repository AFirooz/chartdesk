"""Alpaca-specific behaviour beyond the shared contract: SIP and IEX stitching, daily bar
times, search, keys, and the shared live connection. Made-up data, no network."""

import asyncio
import json
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from backend.core.models import AssetClass, Instrument, Timeframe
from backend.core.provider import ProviderAuthError, ProviderNotConfigured, ProviderUnavailable
from backend.providers.alpaca import AlpacaProvider, day_bucket
from backend.tests import alpaca_mock

NY = ZoneInfo("America/New_York")
# Wednesday 2024-01-10, 15:00 New York (20:00 UTC); SIP is final up to 14:44.
NOW = datetime(2024, 1, 10, 15, 0, 0, tzinfo=NY).timestamp()
DAY = 86_400


def stock(symbol: str = "AAPL") -> Instrument:
    return Instrument(
        symbol=symbol,
        asset_class=AssetClass.EQUITY,
        name="x",
        price_precision=2,
        volume_kind="real",
        session="exchange",
    )


def bar_requests(requests):
    return [r for r in requests if r.url.path.endswith("/bars")]


def utc(*args) -> int:
    return int(datetime(*args, tzinfo=UTC).timestamp())


def test_day_bucket_is_the_new_york_date_at_utc_midnight():
    assert day_bucket(datetime(2024, 1, 10, 0, 0, tzinfo=NY).timestamp()) == utc(2024, 1, 10)
    assert day_bucket(datetime(2024, 1, 10, 23, 59, tzinfo=NY).timestamp()) == utc(2024, 1, 10)
    assert day_bucket(datetime(2024, 7, 4, 0, 30, tzinfo=NY).timestamp()) == utc(2024, 7, 4)


async def test_daily_bars_carry_their_new_york_date_at_utc_midnight():
    provider, requests = alpaca_mock.build(now=NOW)
    bars = await provider.get_bars(stock(), Timeframe.D1, utc(2024, 1, 2), utc(2024, 1, 5))
    assert [b.time for b in bars] == [utc(2024, 1, 2), utc(2024, 1, 3), utc(2024, 1, 4)]
    params = bar_requests(requests)[0].url.params
    assert params["start"] == "2024-01-02T05:00:00Z"  # New York midnight (EST)
    assert params["timeframe"] == "1Day"
    assert params["adjustment"] == "split"
    assert params["feed"] == "sip"


def test_bars_settle_once_sip_serves_all_of_them():
    provider, _ = alpaca_mock.build(now=NOW)

    def ny(*args) -> int:
        return int(datetime(*args, tzinfo=NY).timestamp())

    # 10:20 New York: SIP reaches 10:04, so the 10:00 bar and newer are still stitched.
    assert provider.settled_before(Timeframe.M5, ny(2024, 1, 10, 10, 20)) == ny(2024, 1, 10, 10, 0)
    assert provider.settled_before(Timeframe.M5, ny(2024, 1, 10, 10, 21)) == ny(2024, 1, 10, 10, 5)
    # A daily bar settles 16 minutes after New York midnight, not at midnight UTC.
    wednesday, thursday = utc(2024, 1, 10), utc(2024, 1, 11)
    assert provider.settled_before(Timeframe.D1, ny(2024, 1, 10, 19, 5)) == wednesday
    assert provider.settled_before(Timeframe.D1, ny(2024, 1, 11, 0, 15)) == wednesday
    assert provider.settled_before(Timeframe.D1, ny(2024, 1, 11, 0, 16)) == thursday


async def test_recent_bars_stitch_sip_minutes_then_iex_minutes():
    provider, requests = alpaca_mock.build(now=NOW)
    start = utc(2024, 1, 10, 17)  # 12:00 New York
    bars = await provider.get_bars(stock(), Timeframe.H1, start, start + 10 * 3600)
    assert [b.time for b in bars] == [start + h * 3600 for h in range(4)]  # 17:00..20:00 UTC
    # 17:00 and 18:00 UTC are final on SIP. The 19:00 bar holds the cut-off (19:44):
    # 44 SIP minutes and 16 IEX minutes. The 20:00 bar has one IEX minute so far.
    assert [b.volume for b in bars] == [100, 100, 44 * 100 + 16, 1]
    for request in bar_requests(requests):
        if request.url.params["feed"] == "sip":
            end = datetime.fromisoformat(request.url.params["end"]).timestamp()
            assert end <= NOW - 15 * 60


async def test_todays_daily_bar_is_built_from_minutes():
    provider, _ = alpaca_mock.build(now=NOW)
    bars = await provider.get_bars(stock(), Timeframe.D1, utc(2024, 1, 9), utc(2024, 1, 12))
    assert [b.time for b in bars] == [utc(2024, 1, 9), utc(2024, 1, 10)]
    # SIP minutes from New York midnight to the 14:44 cut-off, then IEX 14:44 to 15:00.
    assert bars[1].volume == (14 * 60 + 44) * 100 + 17


async def test_search_ranks_symbol_then_prefix_then_name():
    provider, requests = alpaca_mock.build()
    found = [i.symbol for i in await provider.search("aap", AssetClass.EQUITY)]
    assert found == ["AAPD", "AAPL"]
    assert [i.symbol for i in await provider.search("AAPL", AssetClass.EQUITY)][0] == "AAPL"
    assert [i.symbol for i in await provider.search("apple", AssetClass.EQUITY)] == ["AAPL"]
    assert [i.symbol for i in await provider.search("pine", AssetClass.EQUITY)] == ["PINE"]
    assert [i.symbol for i in await provider.search("brk", AssetClass.EQUITY)] == ["BRK.B", "BRKC"]
    assert requests[0].url.host == "paper-api.alpaca.markets"
    assert len(requests) == 1  # the asset list is cached


async def test_search_falls_back_to_the_live_host_for_live_account_keys():
    provider, requests = alpaca_mock.build("live_keys")
    assert (await provider.search("SPY", AssetClass.EQUITY))[0].session == "exchange"
    assert [r.url.host for r in requests] == ["paper-api.alpaca.markets", "api.alpaca.markets"]


async def test_keys_go_in_headers_only():
    provider, requests = alpaca_mock.build(now=NOW)
    await provider.get_bars(stock(), Timeframe.M1, utc(2024, 1, 9), utc(2024, 1, 9) + 60)
    assert requests[0].headers["APCA-API-KEY-ID"] == "made-up-key-id"
    assert "made-up" not in str(requests[0].url)


def test_missing_keys_mean_not_configured(monkeypatch):
    monkeypatch.delenv("ALPACA_API_KEY_ID", raising=False)
    monkeypatch.setenv("ALPACA_API_SECRET_KEY", "x")
    with pytest.raises(ProviderNotConfigured):
        AlpacaProvider.from_env()


# --- live ------------------------------------------------------------------


class FakeStream:
    """Alpaca's stream: the test pushes server messages; sent messages are recorded."""

    def __init__(self, busy: int = 0):
        self.connections: list[FakeConnection] = []
        self.busy = busy  # this many first connections are refused with 406

    def __call__(self, url: str):
        assert url == "wss://stream.data.alpaca.markets/v2/iex"
        connection = FakeConnection(busy=len(self.connections) < self.busy)
        self.connections.append(connection)
        return connection


class FakeConnection:
    def __init__(self, busy: bool = False):
        self.busy = busy
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.sent: list[dict] = []
        self.closed = False
        self.inbox.put_nowait([{"T": "success", "msg": "connected"}])

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        self.closed = True
        return False

    async def send(self, message: str):
        data = json.loads(message)
        self.sent.append(data)
        if data["action"] == "auth" and self.busy:
            self.inbox.put_nowait([{"T": "error", "code": 406, "msg": "connection limit exceeded"}])
        elif data["action"] == "auth":
            self.inbox.put_nowait([{"T": "success", "msg": "authenticated"}])

    async def __aiter__(self):
        while True:
            yield json.dumps(await self.inbox.get())


def trade(symbol: str, t: float, price: float, size: float) -> dict:
    iso = datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%S.%f") + "123Z"
    return {
        "T": "t",
        "S": symbol,
        "i": 1,
        "x": "V",
        "p": price,
        "s": size,
        "c": ["@"],
        "t": iso,
        "z": "C",
    }


async def settle():
    for _ in range(10):
        await asyncio.sleep(0)


async def test_stream_starts_from_the_stitched_bar_then_applies_iex_trades():
    feed = FakeStream()
    provider, _ = alpaca_mock.build(now=NOW, connect=feed)
    stream = provider.stream_bars(stock(), Timeframe.M1)
    first = await anext(stream)
    minute = int(NOW) - int(NOW) % 60
    assert (first.time, first.volume) == (minute, 1)  # the IEX minute so far
    await settle()
    connection = feed.connections[0]
    assert connection.sent[0] == {
        "action": "auth",
        "key": "made-up-key-id",
        "secret": "made-up-secret",
    }
    assert connection.sent[1] == {"action": "subscribe", "trades": ["AAPL"]}
    connection.inbox.put_nowait([trade("AAPL", NOW + 5, 12.0, 3), trade("SPY", NOW + 6, 1, 1)])
    bar = await anext(stream)
    assert (bar.time, bar.high, bar.close, bar.volume) == (minute, 12.0, 12.0, 4)
    connection.inbox.put_nowait([trade("AAPL", NOW + 61, 8.0, 2)])
    bar = await anext(stream)
    assert (bar.time, bar.open, bar.volume) == (minute + 60, 8.0, 2)
    await stream.aclose()
    await settle()
    assert connection.closed  # nothing left to stream: the one connection is freed


async def test_symbols_share_one_connection():
    feed = FakeStream()
    provider, _ = alpaca_mock.build(now=NOW, connect=feed)
    aapl = provider.stream_bars(stock("AAPL"), Timeframe.M1)
    spy = provider.stream_bars(stock("SPY"), Timeframe.M1)
    await anext(aapl)
    await settle()
    await anext(spy)
    await settle()
    assert len(feed.connections) == 1
    connection = feed.connections[0]
    assert {"action": "subscribe", "trades": ["SPY"]} in connection.sent
    await spy.aclose()
    await settle()
    assert connection.sent[-1] == {"action": "unsubscribe", "trades": ["SPY"]}
    assert not connection.closed
    await aapl.aclose()
    await settle()
    assert connection.closed


@pytest.mark.parametrize(
    ("code", "error"),
    [(402, ProviderAuthError), (409, ProviderAuthError), (500, ProviderUnavailable)],
)
async def test_stream_errors(code, error):
    feed = FakeStream()
    provider, _ = alpaca_mock.build(now=NOW, connect=feed)
    stream = provider.stream_bars(stock(), Timeframe.M1)
    await anext(stream)
    await settle()
    feed.connections[0].inbox.put_nowait([{"T": "error", "code": code, "msg": "made up"}])
    with pytest.raises(error):
        await anext(stream)


async def test_connection_limit_is_retried_then_reported():
    # 406 is often our own previous connection still closing, so it is retried.
    feed = FakeStream(busy=1)
    provider, _ = alpaca_mock.build(now=NOW, connect=feed)
    stream = provider.stream_bars(stock(), Timeframe.M1)
    await anext(stream)
    await settle()
    assert len(feed.connections) == 2
    assert {"action": "subscribe", "trades": ["AAPL"]} in feed.connections[1].sent
    await stream.aclose()

    feed = FakeStream(busy=99)
    provider, _ = alpaca_mock.build(now=NOW, connect=feed)
    stream = provider.stream_bars(stock(), Timeframe.M1)
    await anext(stream)
    with pytest.raises(ProviderUnavailable, match="one live connection"):
        await asyncio.wait_for(anext(stream), 2)
    assert len(feed.connections) == 4


async def test_connection_stays_open_briefly_for_the_next_symbol():
    feed = FakeStream()
    provider, _ = alpaca_mock.build(now=NOW, connect=feed, stream_linger=60)
    first = provider.stream_bars(stock("AAPL"), Timeframe.M1)
    await anext(first)
    await settle()
    await first.aclose()
    await settle()
    second = provider.stream_bars(stock("SPY"), Timeframe.M1)
    await anext(second)
    await settle()
    assert len(feed.connections) == 1 and not feed.connections[0].closed
    assert feed.connections[0].sent[-1] == {"action": "subscribe", "trades": ["SPY"]}
    await second.aclose()
