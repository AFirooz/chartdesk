"""A stand-in for OANDA's v20 REST and stream hosts: shapes from the docs, made-up numbers.

Candles are generated for any range, mid prices as strings and UNIX times, as OANDA sends
them with `Accept-Datetime-Format: UNIX`. With `market_hours`, there are no candles while
the market is closed (Friday 17:00 to Sunday 17:00 New York); without it every slot has
one, which the shared provider contract expects.
"""

import json
import time
from collections.abc import Callable
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from backend.providers.oanda import OandaProvider

NY = ZoneInfo("America/New_York")
ACCOUNT = "000-000-0000000-000"  # made up
STEPS = {"M1": 60, "M5": 300, "M15": 900, "H1": 3600}
INSTRUMENTS = [
    {"name": "EUR_USD", "type": "CURRENCY", "displayName": "EUR/USD", "displayPrecision": 5},
    {"name": "EUR_GBP", "type": "CURRENCY", "displayName": "EUR/GBP", "displayPrecision": 5},
    {"name": "USD_JPY", "type": "CURRENCY", "displayName": "USD/JPY", "displayPrecision": 3},
    {"name": "XAU_USD", "type": "METAL", "displayName": "Gold", "displayPrecision": 3},
    {"name": "SPX500_USD", "type": "CFD", "displayName": "US SPX 500", "displayPrecision": 1},
]
NATIVE = {i["name"] for i in INSTRUMENTS}
ERROR_STATUS = {"auth": 401, "rate_limited": 429, "down": 503}
CANDLE = {"o": "1.08000", "h": "1.09000", "l": "1.07000", "c": "1.08500"}
VOLUME = 7


def closed(t: float) -> bool:
    """FX is shut from Friday 17:00 to Sunday 17:00 New York."""
    ny = datetime.fromtimestamp(t, NY)
    weekday, hour = ny.weekday(), ny.hour
    return (weekday == 4 and hour >= 17) or weekday == 5 or (weekday == 6 and hour < 17)


def candle_times(granularity: str, start: float, end: float, market_hours: bool) -> list[int]:
    """Open times with start <= t < end (while the market is open, with `market_hours`)."""
    skip = closed if market_hours else (lambda t: False)
    if granularity == "D":  # 17:00 New York each trading day
        day = datetime.fromtimestamp(start, NY).date() - timedelta(days=1)
        out = []
        while True:
            t = int(datetime(day.year, day.month, day.day, 17, tzinfo=NY).timestamp())
            if t >= end:
                return out
            if t >= start and not skip(t):
                out.append(t)
            day += timedelta(days=1)
    step = STEPS[granularity]
    first = int(-(-start // step) * step)
    return [t for t in range(first, int(-(-end // 1)), step) if t < end and not skip(t)]


def price_line(t: float, bid: float, ask: float, instrument: str = "EUR_USD") -> bytes:
    return json.dumps(
        {
            "type": "PRICE",
            "instrument": instrument,
            "time": f"{t:.9f}",
            "bids": [{"price": f"{bid:.5f}", "liquidity": 1000000}],
            "asks": [{"price": f"{ask:.5f}", "liquidity": 1000000}],
            "closeoutBid": f"{bid:.5f}",
            "closeoutAsk": f"{ask:.5f}",
            "status": "tradeable",
            "tradeable": True,
        }
    ).encode()


def heartbeat(t: float) -> bytes:
    return json.dumps({"type": "HEARTBEAT", "time": f"{t:.9f}"}).encode()


def build(
    scenario: str = "ok",
    now: float | None = None,
    streams: list[list[bytes] | int] | None = None,
    market_hours: bool = False,
    **options,
) -> tuple[OandaProvider, list[httpx.Request]]:
    """An OandaProvider wired to the mock, and the list of requests it has made.

    Scenarios: ok, auth, rate_limited, down, network. `streams` scripts the price
    stream: one item per connection, a list of lines or an HTTP status to answer with.
    """
    requests: list[httpx.Request] = []
    clock: Callable[[], float] = (lambda: now) if now is not None else time.time
    scripts = list(streams or [])

    def rest(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if scenario == "network":
            raise httpx.ConnectError("made-up network failure")
        if scenario in ERROR_STATUS:
            return httpx.Response(
                ERROR_STATUS[scenario], json={"errorMessage": "made-up error message"}
            )
        path = request.url.path
        if path == "/v3/accounts":
            return httpx.Response(200, json={"accounts": [{"id": ACCOUNT, "tags": []}]})
        if path == f"/v3/accounts/{ACCOUNT}/instruments":
            return httpx.Response(200, json={"instruments": INSTRUMENTS, "lastTransactionID": "1"})
        native = path.split("/")[3]
        if native not in NATIVE:
            return httpx.Response(
                400, json={"errorMessage": "Invalid value specified for 'instrument'"}
            )
        p = request.url.params
        if "to" in p:
            assert "count" not in p, "count must not be sent with from and to"
            if float(p["to"]) > clock():  # checked live
                return httpx.Response(
                    400,
                    json={
                        "errorMessage": "Invalid value specified for 'to'. Time is in the future"
                    },
                )
            times = candle_times(p["granularity"], float(p["from"]), float(p["to"]), market_hours)
        else:
            count = int(p.get("count", 500))
            times = candle_times(p["granularity"], float(p["from"]), clock() + 1, market_hours)
            times = times[:count]
        if len(times) > 5000:
            return httpx.Response(400, json={"errorMessage": "Maximum value for 'count' exceeded"})
        candles = [
            {"complete": True, "volume": VOLUME, "time": f"{t}.000000000", "mid": CANDLE}
            for t in times
        ]
        return httpx.Response(
            200, json={"instrument": native, "granularity": p["granularity"], "candles": candles}
        )

    def stream(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        script = scripts.pop(0) if scripts else 503
        if isinstance(script, int):
            return httpx.Response(script, json={"errorMessage": "made-up stream error"})
        return httpx.Response(200, content=b"\n".join(script) + b"\n")

    client = httpx.AsyncClient(
        base_url="https://api-fxpractice.oanda.com", transport=httpx.MockTransport(rest)
    )
    stream_client = httpx.AsyncClient(
        base_url="https://stream-fxpractice.oanda.com", transport=httpx.MockTransport(stream)
    )
    provider = OandaProvider(
        "made-up-token",
        "practice",
        client=client,
        stream_client=stream_client,
        clock=clock,
        requests_per_second=100_000,
        retry_delay=0,
        **options,
    )
    return provider, requests
