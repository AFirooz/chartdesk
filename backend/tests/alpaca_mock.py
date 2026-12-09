"""A stand-in for Alpaca's data and assets endpoints: shapes from the docs, made-up numbers.

SIP bars have volume 100 and IEX bars volume 1, so tests can tell the feeds apart.
"""

import time
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from backend.providers.alpaca import AlpacaProvider

NY = ZoneInfo("America/New_York")
STEPS = {"1Min": 60, "5Min": 300, "15Min": 900, "1Hour": 3600}
ASSETS = [
    {
        "id": "5",
        "class": "us_equity",
        "exchange": "NYSE",
        "symbol": "BRK.B",
        "name": "Berkshire Hathaway Inc. Class B",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": True,
    },
    {
        "id": "6",
        "class": "us_equity",
        "exchange": "NASDAQ",
        "symbol": "BRKC",
        "name": "Made-up Brick Co",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": True,
    },
    {
        "id": "1",
        "class": "us_equity",
        "exchange": "NASDAQ",
        "symbol": "AAPL",
        "name": "Apple Inc. Common Stock",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": True,
    },
    {
        "id": "2",
        "class": "us_equity",
        "exchange": "NASDAQ",
        "symbol": "AAPD",
        "name": "Direxion Daily AAPL Bear 1X Shares",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": False,
    },
    {
        "id": "3",
        "class": "us_equity",
        "exchange": "NYSE",
        "symbol": "SPY",
        "name": "SPDR S&P 500 ETF Trust",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": True,
    },
    {
        "id": "4",
        "class": "us_equity",
        "exchange": "NASDAQ",
        "symbol": "PINE",
        "name": "Alpine Income Property Trust",
        "status": "active",
        "tradable": True,
        "marginable": True,
        "shortable": True,
        "fractionable": True,
    },
]
ERROR_STATUS = {"auth": 401, "rate_limited": 429, "down": 503}


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _times(timeframe: str, start: float, end: float) -> list[int]:
    """Bar open times with start <= t <= end (Alpaca's end is inclusive)."""
    if timeframe == "1Day":
        day = datetime.fromtimestamp(start, NY).date()
        out = []
        while True:
            t = int(datetime(day.year, day.month, day.day, tzinfo=NY).timestamp())
            if t > end:
                return out
            if t >= start:
                out.append(t)
            day += timedelta(days=1)
    step = STEPS[timeframe]
    return list(range(int(-(-start // step) * step), int(end) + 1, step))


def build(
    scenario: str = "ok", now: float | None = None, **options
) -> tuple[AlpacaProvider, list[httpx.Request]]:
    """An AlpacaProvider wired to the mock, and the list of requests it has made.

    Scenarios: ok, auth, rate_limited, down, network, live_keys (only the live host
    accepts the keys for assets).
    """
    requests: list[httpx.Request] = []
    clock = (lambda: now) if now is not None else time.time

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if scenario == "network":
            raise httpx.ConnectError("made-up network failure")
        if scenario in ERROR_STATUS:
            return httpx.Response(ERROR_STATUS[scenario], text="<html>made-up error page</html>")
        url = request.url
        if url.path == "/v2/assets":
            if scenario == "live_keys" and url.host.startswith("paper-api"):
                return httpx.Response(401, json={"message": "unauthorized."})
            return httpx.Response(200, json=ASSETS)
        symbol = url.path.split("/")[3]
        if symbol not in {a["symbol"] for a in ASSETS}:  # checked live: 200, no bars
            return httpx.Response(200, json={"bars": [], "symbol": symbol, "next_page_token": None})
        p = url.params
        start = datetime.fromisoformat(p["start"]).timestamp()
        end = datetime.fromisoformat(p["end"]).timestamp()
        if p["feed"] == "sip" and end > clock() - 15 * 60:
            return httpx.Response(  # checked live
                403, json={"message": "subscription does not permit querying recent SIP data"}
            )
        volume = 100 if p["feed"] == "sip" else 1
        times = _times(p["timeframe"], start, end)
        offset = int(p.get("page_token", 0))
        limit = int(p["limit"])
        page = times[offset : offset + limit]
        bars = [
            {
                "t": _iso(t),
                "o": 10.0,
                "h": 11.0,
                "l": 9.0,
                "c": 10.5,
                "v": volume,
                "n": 3,
                "vw": 10.2,
            }
            for t in page
        ]
        more = offset + limit < len(times)
        return httpx.Response(
            200,
            json={
                "bars": bars,
                "symbol": symbol,
                "next_page_token": str(offset + limit) if more else None,
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    provider = AlpacaProvider(
        "made-up-key-id",
        "made-up-secret",
        client,
        clock=clock,
        requests_per_minute=10_000,
        retry_delay=0,
        **({"stream_linger": 0} | options),
    )
    return provider, requests
