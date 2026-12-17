"""Live bars: aggregation of a base stream, and sharing one upstream between clients."""

import asyncio

import pytest

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import ProviderRateLimited, ProviderUnavailable, UnknownSymbol
from backend.core.registry import Registry
from backend.services.bars import BarsService, Series
from backend.services.streams import StreamHub

HOUR = 3600
DAY0 = 1_704_067_200  # 2024-01-01 00:00 UTC
NOW = DAY0 + 2 * HOUR + 600  # 02:10, in the 00:00-04:00 bucket

BTC = Instrument(
    symbol="BTC/USD",
    asset_class=AssetClass.CRYPTO,
    name="x",
    price_precision=2,
    volume_kind="real",
    session="24x7",
)


def bar(t: int, o: float, h: float, lo: float, c: float, v: float = 1) -> Bar:
    return Bar(time=t, open=o, high=h, low=lo, close=c, volume=v)


class ScriptedProvider:
    """History from a list; the stream yields whatever the test puts in its queue."""

    name = "Scripted"
    asset_classes = frozenset({AssetClass.CRYPTO})
    native_timeframes = frozenset({Timeframe.H1})

    def __init__(self, history: list[Bar] | None = None):
        self.history = history or []
        self.queue: asyncio.Queue[Bar | Exception] = asyncio.Queue()
        self.opened = 0
        self.closed = 0

    async def search(self, query, asset_class):
        return [BTC] if query.strip().upper() == "BTC/USD" else []

    async def get_bars(self, instrument, timeframe, start, end):
        return [b for b in self.history if start <= b.time < end]

    def settled_before(self, timeframe, now):
        return now - now % timeframe.seconds

    async def stream_bars(self, instrument, timeframe):
        self.opened += 1
        try:
            while True:
                item = await self.queue.get()
                if isinstance(item, Exception):
                    raise item
                yield item
        finally:
            self.closed += 1


def service(provider: ScriptedProvider) -> BarsService:
    return BarsService(Registry({AssetClass.CRYPTO: provider}), clock=lambda: NOW)


async def test_native_timeframe_passes_the_provider_stream_through():
    provider = ScriptedProvider()
    stream = service(provider).stream(Series(AssetClass.CRYPTO, "btc/usd", Timeframe.H1))
    provider.queue.put_nowait(bar(DAY0, 1, 2, 0, 1))
    assert await anext(stream) == bar(DAY0, 1, 2, 0, 1)
    await stream.aclose()


async def test_4h_combines_closed_hours_in_the_bucket_with_the_live_hour():
    history = [bar(DAY0, 10, 12, 9, 11, v=2), bar(DAY0 + HOUR, 11, 15, 10, 14, v=3)]
    provider = ScriptedProvider(history)
    stream = service(provider).stream(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H4))
    for item in [
        bar(DAY0 + 2 * HOUR, 14, 16, 8, 15, v=1),  # the live 02:00 bar
        bar(DAY0 + 2 * HOUR, 14, 17, 8, 16, v=2),  # ...updated
        bar(DAY0 + 3 * HOUR, 16, 16, 16, 16, v=1),  # 03:00, same bucket
        bar(DAY0 + 4 * HOUR, 20, 21, 19, 20, v=5),  # 04:00 starts the next 4h bar
    ]:
        provider.queue.put_nowait(item)
    got = [await anext(stream) for _ in range(4)]
    await stream.aclose()
    assert got == [
        bar(DAY0, 10, 16, 8, 15, v=6),
        bar(DAY0, 10, 17, 8, 16, v=7),
        bar(DAY0, 10, 17, 8, 16, v=8),
        bar(DAY0 + 4 * HOUR, 20, 21, 19, 20, v=5),
    ]


async def test_monthly_combines_closed_days_with_the_live_day():
    day = 86400
    feb = DAY0 + 31 * day
    history = [bar(DAY0 - day, 1, 1, 1, 1), bar(DAY0, 10, 12, 9, 11, v=2)]  # 31 Dec is last month
    provider = ScriptedProvider(history)
    provider.native_timeframes = frozenset({Timeframe.H1, Timeframe.D1})
    svc = BarsService(Registry({AssetClass.CRYPTO: provider}), clock=lambda: DAY0 + day + 60)
    stream = svc.stream(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.MO1))
    for item in [
        bar(DAY0 + day, 11, 15, 8, 14, v=3),  # the live 2 January
        bar(feb, 20, 21, 19, 20, v=5),  # 1 February starts the next month
    ]:
        provider.queue.put_nowait(item)
    got = [await anext(stream) for _ in range(2)]
    await stream.aclose()
    assert got == [bar(DAY0, 10, 15, 8, 14, v=5), bar(feb, 20, 21, 19, 20, v=5)]


async def test_two_clients_share_one_upstream_closed_when_the_last_leaves():
    provider = ScriptedProvider()
    hub = StreamHub(service(provider))
    async with hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1)) as first:
        provider.queue.put_nowait(bar(DAY0, 1, 1, 1, 1))
        assert await first.next() == [bar(DAY0, 1, 1, 1, 1)]
        async with hub.subscribe(Series(AssetClass.CRYPTO, "btc/usd", Timeframe.H1)) as second:
            assert await second.next() == [bar(DAY0, 1, 1, 1, 1)]  # current bar at once
            provider.queue.put_nowait(bar(DAY0, 1, 2, 1, 2))
            assert await first.next() == [bar(DAY0, 1, 2, 1, 2)]
            assert await second.next() == [bar(DAY0, 1, 2, 1, 2)]
            assert provider.opened == 1 and hub.active() == 1
        assert hub.active() == 1
    await asyncio.sleep(0)
    assert hub.active() == 0
    assert provider.closed == 1


async def test_a_slow_client_gets_only_the_newest_version_of_each_bar():
    provider = ScriptedProvider()
    hub = StreamHub(service(provider))
    async with hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1)) as client:
        for item in [bar(DAY0, 1, 1, 1, 1), bar(DAY0, 1, 3, 1, 3), bar(DAY0 + HOUR, 3, 3, 3, 3)]:
            provider.queue.put_nowait(item)
        for _ in range(5):
            await asyncio.sleep(0)
        assert await client.next() == [bar(DAY0, 1, 3, 1, 3), bar(DAY0 + HOUR, 3, 3, 3, 3)]


async def test_a_provider_error_reaches_every_client_and_ends_the_feed():
    provider = ScriptedProvider()
    hub = StreamHub(service(provider))
    async with hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1)) as client:
        provider.queue.put_nowait(ProviderRateLimited("slow down"))
        with pytest.raises(ProviderRateLimited):
            await client.next()
        assert hub.active() == 0


async def test_closing_the_hub_ends_every_stream_and_tells_its_clients():
    provider = ScriptedProvider()
    hub = StreamHub(service(provider))
    async with hub.subscribe(Series(AssetClass.CRYPTO, "BTC/USD", Timeframe.H1)) as client:
        provider.queue.put_nowait(bar(DAY0, 1, 1, 1, 1))
        assert await client.next() == [bar(DAY0, 1, 1, 1, 1)]
        hub.close()
        with pytest.raises(ProviderUnavailable):
            await client.next()
        assert hub.active() == 0
    await asyncio.sleep(0)
    assert provider.closed == 1


async def test_unknown_symbol_fails_before_subscribing():
    hub = StreamHub(service(ScriptedProvider()))
    with pytest.raises(UnknownSymbol):
        async with hub.subscribe(Series(AssetClass.CRYPTO, "NOPE", Timeframe.H1)):
            pass
    assert hub.active() == 0
