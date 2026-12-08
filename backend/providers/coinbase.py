"""Coinbase Exchange public market data. No credentials.

Docs: https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles
Candles are [time, low, high, open, close, volume], newest first, at most 300 per
request, and `start`/`end` are both inclusive (checked against the live API 2026-12-07).

Live bars are built from the WebSocket feed's `matches` channel (one message per trade),
starting from the current candle fetched over REST (checked against the live feed
2026-12-08: "subscriptions", then "last_match", then "match" messages; an unknown product
gets {"type": "error", "reason": "... is not a valid product"}).
"""

import asyncio
import json
import time
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime
from typing import Any

import httpx
import websockets

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import (
    ProviderAuthError,
    ProviderRateLimited,
    ProviderUnavailable,
    UnknownSymbol,
)

BASE_URL = "https://api.exchange.coinbase.com"
PAGE_SIZE = 300
MIN_INTERVAL = 0.11  # public limit is 10 requests per second per IP
ATTEMPTS = 3
PRODUCTS_TTL = 3600
FEED_URL = "wss://ws-feed.exchange.coinbase.com"
RECONNECTS = 3  # consecutive failed connections before the stream gives up

Connect = Callable[[str], AbstractAsyncContextManager[Any]]


def _connect(url: str) -> AbstractAsyncContextManager[Any]:
    return websockets.connect(url, max_size=2**20)


class CoinbaseProvider:
    name = "Coinbase"
    asset_classes = frozenset({AssetClass.CRYPTO})
    native_timeframes = frozenset(
        {Timeframe.M1, Timeframe.M5, Timeframe.M15, Timeframe.H1, Timeframe.D1}
    )

    def __init__(
        self,
        client: httpx.AsyncClient | None = None,
        min_interval: float = MIN_INTERVAL,
        retry_delay: float = 0.5,
        connect: Connect = _connect,
    ):
        self._client = client or httpx.AsyncClient(base_url=BASE_URL, timeout=15)
        self._connect = connect
        self._min_interval = min_interval
        self._retry_delay = retry_delay
        self._throttle_lock = asyncio.Lock()
        self._next_slot = 0.0
        self._instruments: list[Instrument] = []
        self._instruments_at = 0.0

    # --- symbols -----------------------------------------------------------

    @staticmethod
    def _to_native(symbol: str) -> str:
        return symbol.replace("/", "-")

    @staticmethod
    def _to_canonical(product_id: str) -> str:
        return product_id.replace("-", "/")

    # --- protocol ----------------------------------------------------------

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]:
        if asset_class not in self.asset_classes:
            return []
        q = query.strip().upper()
        compact = q.replace("/", "").replace("-", "").replace(" ", "")
        if not compact:
            return []

        def rank(inst: Instrument) -> tuple | None:
            base, quote = inst.symbol.split("/")
            if inst.symbol == q or base + quote == compact:
                tier = 0
            elif base == compact:
                tier = 1
            elif base.startswith(compact):
                tier = 2
            elif compact in base + quote or q in inst.name.upper():
                tier = 3
            else:
                return None
            return (tier, quote != "USD", len(base), inst.symbol)

        ranked = [(r, inst) for inst in await self._load_instruments() if (r := rank(inst))]
        return [inst for _, inst in sorted(ranked, key=lambda pair: pair[0])]

    async def get_bars(
        self, instrument: Instrument, timeframe: Timeframe, start: int, end: int
    ) -> list[Bar]:
        step = timeframe.seconds
        first = -(-start // step) * step
        last = (min(end, int(time.time()) + 1) - 1) // step * step
        if first > last:
            return []
        product = self._to_native(instrument.symbol)
        windows = [
            (w, min(w + (PAGE_SIZE - 1) * step, last))
            for w in range(first, last + 1, PAGE_SIZE * step)
        ]
        pages = await asyncio.gather(*(self._candles(product, step, a, b) for a, b in windows))
        by_time = {
            int(c[0]): Bar(time=int(c[0]), low=c[1], high=c[2], open=c[3], close=c[4], volume=c[5])
            for page in pages
            for c in page
            if start <= c[0] < end
        }
        return [by_time[t] for t in sorted(by_time)]

    async def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        product = self._to_native(instrument.symbol)
        subscribe = json.dumps(
            {"type": "subscribe", "product_ids": [product], "channels": ["matches"]}
        )
        failures = 0
        while True:
            try:
                async with self._connect(FEED_URL) as ws:
                    await ws.send(subscribe)
                    # Start from the candle so far; trades then move it. Trades that
                    # happen while the candle is fetched may be missed or counted twice.
                    builder = await self._current_bar(instrument, timeframe)
                    if builder.bar:
                        yield builder.bar
                    async for raw in ws:
                        message = json.loads(raw)
                        kind = message.get("type")
                        if kind == "error":
                            reason = message.get("reason") or message.get("message", "")
                            if "not a valid product" in reason:
                                raise UnknownSymbol(f"Coinbase has no product {product}.")
                            raise ProviderUnavailable(f"Coinbase feed error: {reason}")
                        if kind != "match" or message.get("product_id") != product:
                            continue  # "last_match" is a trade from before the candle
                        failures = 0
                        bar = builder.trade(
                            _epoch(message["time"]),
                            float(message["price"]),
                            float(message["size"]),
                        )
                        if bar:
                            yield bar
            except (OSError, websockets.WebSocketException):
                pass  # dropped or refused; reconnect below
            failures += 1
            if failures >= RECONNECTS:
                raise ProviderUnavailable("Coinbase live feed is unreachable.")
            await asyncio.sleep(self._retry_delay * 2 ** (failures - 1))

    async def _current_bar(self, instrument: Instrument, timeframe: Timeframe) -> "BarBuilder":
        now = int(time.time())
        start = now - now % timeframe.seconds
        bars = await self.get_bars(instrument, timeframe, start, start + timeframe.seconds)
        return BarBuilder(timeframe.seconds, bars[-1] if bars else None)

    # --- HTTP --------------------------------------------------------------

    async def _candles(self, product: str, step: int, start: int, end: int) -> list[list[float]]:
        # ISO times: Coinbase answers "Invalid start" to epoch numbers before 2001.
        return await self._get(
            f"/products/{product}/candles",
            {"granularity": step, "start": _iso(start), "end": _iso(end)},
            symbol=product,
        )

    async def _load_instruments(self) -> list[Instrument]:
        if self._instruments and time.monotonic() - self._instruments_at < PRODUCTS_TTL:
            return self._instruments
        products, currencies = await asyncio.gather(
            self._get("/products"), self._get("/currencies")
        )
        names = {c["id"]: c["name"] for c in currencies}
        self._instruments = [
            Instrument(
                symbol=self._to_canonical(p["id"]),
                asset_class=AssetClass.CRYPTO,
                name=f"{names.get(p['base_currency'], p['base_currency'])} / "
                f"{names.get(p['quote_currency'], p['quote_currency'])}",
                price_precision=_decimals(p["quote_increment"]),
                volume_kind="real",
                session="24x7",
            )
            for p in products
            if p["status"] == "online" and not p["trading_disabled"]
        ]
        self._instruments_at = time.monotonic()
        return self._instruments

    async def _throttle(self) -> None:
        async with self._throttle_lock:
            loop = asyncio.get_running_loop()
            wait = self._next_slot - loop.time()
            if wait > 0:
                await asyncio.sleep(wait)
            self._next_slot = loop.time() + self._min_interval

    async def _get(self, path: str, params: dict | None = None, symbol: str = ""):
        error: Exception = ProviderUnavailable("Coinbase request failed.")
        for attempt in range(ATTEMPTS):
            if attempt:
                await asyncio.sleep(self._retry_delay * 2 ** (attempt - 1))
            await self._throttle()
            try:
                response = await self._client.get(path, params=params)
            except httpx.HTTPError as exc:
                error = ProviderUnavailable(f"Coinbase is unreachable: {type(exc).__name__}.")
                continue
            status = response.status_code
            if status == 200:
                return response.json()
            if status == 404:
                raise UnknownSymbol(f"Coinbase has no product {symbol or path}.")
            if status in (401, 403):
                raise ProviderAuthError("Coinbase refused the request.")
            if status == 429:
                error = ProviderRateLimited("Coinbase rate limit reached. Try again shortly.")
            elif status >= 500:
                error = ProviderUnavailable(f"Coinbase returned HTTP {status}.")
            else:
                raise ProviderUnavailable(f"Coinbase rejected the request (HTTP {status}).")
        raise error


class BarBuilder:
    """The current bar, moved by trades. A trade in a later bucket starts a new bar."""

    def __init__(self, step: int, bar: Bar | None = None):
        self.step = step
        self.bar = bar

    def trade(self, t: float, price: float, size: float) -> Bar | None:
        """Apply one trade; returns the changed bar, or None for a trade from an older bar."""
        start = int(t) - int(t) % self.step
        bar = self.bar
        if bar is None or start > bar.time:
            self.bar = Bar(time=start, open=price, high=price, low=price, close=price, volume=size)
        elif start == bar.time:
            self.bar = bar.model_copy(
                update={
                    "high": max(bar.high, price),
                    "low": min(bar.low, price),
                    "close": price,
                    "volume": bar.volume + size,
                }
            )
        else:
            return None
        return self.bar


def _epoch(iso: str) -> float:
    return datetime.fromisoformat(iso).timestamp()


def _decimals(increment: str) -> int:
    """'0.01' -> 2, '1' -> 0, '0.00000001' -> 8."""
    if "." not in increment:
        return 0
    return len(increment.rstrip("0").split(".")[1])


def _iso(t: int) -> str:
    return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
