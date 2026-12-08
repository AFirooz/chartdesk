"""A stand-in for the Coinbase Exchange API: real response shapes, made-up numbers."""

from datetime import datetime

import httpx

from backend.providers.coinbase import BASE_URL, PAGE_SIZE, CoinbaseProvider

PRODUCTS = [
    {
        "id": "BTC-USD",
        "base_currency": "BTC",
        "quote_currency": "USD",
        "quote_increment": "0.01",
        "base_increment": "0.00000001",
        "display_name": "BTC-USD",
        "status": "online",
        "trading_disabled": False,
    },
    {
        "id": "BTC-EUR",
        "base_currency": "BTC",
        "quote_currency": "EUR",
        "quote_increment": "0.01",
        "base_increment": "0.00000001",
        "display_name": "BTC-EUR",
        "status": "online",
        "trading_disabled": False,
    },
    {
        "id": "DOGE-USD",
        "base_currency": "DOGE",
        "quote_currency": "USD",
        "quote_increment": "0.00001",
        "base_increment": "0.1",
        "display_name": "DOGE-USD",
        "status": "online",
        "trading_disabled": False,
    },
    {
        "id": "OLD-USD",
        "base_currency": "OLD",
        "quote_currency": "USD",
        "quote_increment": "0.01",
        "base_increment": "1",
        "display_name": "OLD-USD",
        "status": "delisted",
        "trading_disabled": True,
    },
]
CURRENCIES = [
    {"id": "BTC", "name": "Bitcoin"},
    {"id": "DOGE", "name": "Dogecoin"},
    {"id": "USD", "name": "United States Dollar"},
    {"id": "EUR", "name": "Euro"},
]
ERROR_STATUS = {"auth": 401, "rate_limited": 429, "down": 503}


def build(scenario: str = "ok") -> tuple[CoinbaseProvider, list[httpx.Request]]:
    """A CoinbaseProvider wired to the mock, and the list of requests it has made."""
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if scenario == "network":
            raise httpx.ConnectError("made-up network failure")
        if scenario in ERROR_STATUS:
            return httpx.Response(ERROR_STATUS[scenario], json={"message": scenario})
        path = request.url.path
        if path == "/products":
            return httpx.Response(200, json=PRODUCTS)
        if path == "/currencies":
            return httpx.Response(200, json=CURRENCIES)
        product = path.split("/")[2]
        if product not in {p["id"] for p in PRODUCTS}:
            return httpx.Response(404, json={"message": "NotFound"})
        step = int(request.url.params["granularity"])
        start, end = (
            int(datetime.fromisoformat(request.url.params[k]).timestamp()) for k in ("start", "end")
        )
        times = range(-(-start // step) * step, end + 1, step)  # both ends inclusive
        if len(times) > PAGE_SIZE:
            return httpx.Response(400, json={"message": "exceeds 300"})
        candles = [[t, 99.0, 101.0, 100.0, 100.5, 1.5] for t in reversed(times)]
        return httpx.Response(200, json=candles)

    client = httpx.AsyncClient(base_url=BASE_URL, transport=httpx.MockTransport(handler))
    return CoinbaseProvider(client, min_interval=0, retry_delay=0), requests
