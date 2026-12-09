"""Alpaca market data for US stocks and ETFs, on the free (Basic) plan.

Docs (read 2026-12-08):
- bars: https://docs.alpaca.markets/us/reference/stockbarsingle-1
- limits: https://docs.alpaca.markets/docs/market-data-faq
- stream: https://docs.alpaca.markets/docs/streaming-market-data
- assets: https://docs.alpaca.markets/reference/get-v2-assets-1

History comes from SIP (every US exchange). The free plan only serves SIP queries that
end at least 15 minutes ago, so the bar that holds that cut-off and anything newer are
built from minute bars: SIP up to the cut-off, IEX (one exchange) after it. Volume in
that last stretch is understated. Live updates are IEX trades over one shared
WebSocket, because the free plan allows a single connection.

Checked against the live API with free-plan paper keys on 2026-12-08; see PLAN.md.
"""

import asyncio
import calendar
import collections
import contextlib
import json
import os
import time
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import websockets

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import (
    ProviderAuthError,
    ProviderError,
    ProviderNotConfigured,
    ProviderRateLimited,
    ProviderUnavailable,
    UnknownSymbol,
)
from backend.providers.common import BarBuilder, parse_time

DATA_URL = "https://data.alpaca.markets"
# Paper and live accounts have different keys and hosts; assets are the same on both.
ASSET_URLS = ("https://paper-api.alpaca.markets", "https://api.alpaca.markets")
STREAM_URL = "wss://stream.data.alpaca.markets/v2/iex"
PAGE_SIZE = 10_000  # the bars endpoint's maximum `limit`
REQUESTS_PER_MINUTE = 190  # free plan: 200 a minute; a little headroom
# Alpaca pages intraday bars by the minutes behind them (checked live: a 1Hour page holds
# about 190 bars), so long ranges are split into chunks fetched side by side. Ten days
# of 04:00-20:00 trading is under 10,000 minutes: usually one page per chunk.
CHUNK_SECONDS = 10 * 86_400
ATTEMPTS = 3
SIP_DELAY = 16 * 60  # SIP queries must end 15+ minutes ago; one minute of margin
ASSETS_TTL = 86_400
RECONNECTS = 4  # connection attempts in a row before the stream gives up
STREAM_LINGER = 30.0  # seconds the connection stays open after the last symbol leaves
NY = ZoneInfo("America/New_York")
TIMEFRAMES = {
    Timeframe.M1: "1Min",
    Timeframe.M5: "5Min",
    Timeframe.M15: "15Min",
    Timeframe.H1: "1Hour",
    Timeframe.D1: "1Day",
}
# Stream error codes from the docs' table.
STREAM_ERRORS: dict[int, Callable[[str], ProviderError]] = {
    402: lambda _: ProviderAuthError(
        "Alpaca rejected the API keys. Check ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY in .env."
    ),
    405: lambda _: ProviderUnavailable("Alpaca's free plan streams at most 30 symbols at once."),
    406: lambda _: ProviderUnavailable(
        "Alpaca's free plan allows one live connection, and another app is using it."
    ),
    409: lambda _: ProviderAuthError("Your Alpaca plan does not include the IEX live feed."),
}

Connect = Callable[[str], AbstractAsyncContextManager[Any]]


def _connect(url: str) -> AbstractAsyncContextManager[Any]:
    return websockets.connect(url, max_size=2**22)


# --- time -------------------------------------------------------------------
#
# Alpaca stamps a daily bar with midnight New York time (04:00 or 05:00 UTC). The app
# shows daily bars by their UTC date, so this provider moves each daily bar to 00:00
# UTC of its New York date. Other timeframes keep Alpaca's times.


def day_bucket(t: float) -> int:
    """00:00 UTC of the New York date that contains instant `t`."""
    return calendar.timegm(datetime.fromtimestamp(t, NY).date().timetuple())


def _real(x: int, timeframe: Timeframe) -> int:
    """A time in this provider's daily-bar scale, as a real instant (New York midnight)."""
    if timeframe is not Timeframe.D1:
        return x
    day = x - x % 86_400
    date = datetime.fromtimestamp(day, UTC).date()
    ny_midnight = datetime(date.year, date.month, date.day, tzinfo=NY).timestamp()
    return int(ny_midnight) + x - day


def _bucket(t: float, timeframe: Timeframe) -> int:
    if timeframe is Timeframe.D1:
        return day_bucket(t)
    return int(t) - int(t) % timeframe.seconds


def _iso(t: int) -> str:
    return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _combine(bars: list[Bar], timeframe: Timeframe) -> list[Bar]:
    """Minute bars into `timeframe` bars (the stitched recent stretch only)."""
    out: list[Bar] = []
    for bar in bars:
        start = _bucket(bar.time, timeframe)
        if out and out[-1].time == start:
            last = out[-1]
            last.high = max(last.high, bar.high)
            last.low = min(last.low, bar.low)
            last.close = bar.close
            last.volume += bar.volume
        else:
            out.append(bar.model_copy(update={"time": start}))
    return out


class AlpacaProvider:
    name = "Alpaca"
    asset_classes = frozenset({AssetClass.EQUITY})
    # Alpaca also has 1Week, but its week boundary is not documented; the service
    # builds 1w from 1d and 4h from 1h.
    native_timeframes = frozenset(TIMEFRAMES)

    def __init__(
        self,
        key_id: str,
        secret: str,
        client: httpx.AsyncClient | None = None,
        connect: Connect = _connect,
        clock: Callable[[], float] = time.time,
        requests_per_minute: int = REQUESTS_PER_MINUTE,
        retry_delay: float = 0.5,
        stream_linger: float = STREAM_LINGER,
    ):
        self._key_id = key_id
        self._secret = secret
        # The keys travel only in these headers and the stream's auth message.
        headers = {"APCA-API-KEY-ID": key_id, "APCA-API-SECRET-KEY": secret}
        self._client = client or httpx.AsyncClient(timeout=20)
        self._client.headers.update(headers)
        self._connect = connect
        self._clock = clock
        self._requests_per_minute = requests_per_minute
        self._retry_delay = retry_delay
        self._throttle_lock = asyncio.Lock()
        self._sent: collections.deque[float] = collections.deque()  # request times, last 60 s
        self._instruments: dict[str, Instrument] = {}
        self._instruments_at = 0.0
        self._feed = _TradeFeed(self, stream_linger)

    @classmethod
    def from_env(cls) -> "AlpacaProvider":
        key_id = os.environ.get("ALPACA_API_KEY_ID", "").strip()
        secret = os.environ.get("ALPACA_API_SECRET_KEY", "").strip()
        if not key_id or not secret:
            raise ProviderNotConfigured("Set ALPACA_API_KEY_ID and ALPACA_API_SECRET_KEY in .env.")
        return cls(key_id, secret)

    # --- protocol ----------------------------------------------------------

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]:
        if asset_class not in self.asset_classes:
            return []
        q = query.strip().upper()
        if not q:
            return []

        def rank(inst: Instrument) -> int | None:
            name = inst.name.upper()
            if inst.symbol == q:
                return 0
            if inst.symbol.split(".")[0] == q:  # share classes: "BRK" finds BRK.A, BRK.B
                return 1
            if inst.symbol.startswith(q):
                return 2
            if any(word.startswith(q) for word in name.split()):
                return 3
            if q in name:
                return 4
            return None

        instruments = await self._load_instruments()
        ranked = [(r, inst) for inst in instruments.values() if (r := rank(inst)) is not None]
        ranked.sort(key=lambda pair: (pair[0], len(pair[1].symbol), pair[1].symbol))
        return [inst for _, inst in ranked]

    async def get_bars(
        self, instrument: Instrument, timeframe: Timeframe, start: int, end: int
    ) -> list[Bar]:
        now = int(self._clock())
        # Nothing after the bar that holds "now". Daily bars are on the 00:00 UTC scale.
        end = min(end, _bucket(now, timeframe) + timeframe.seconds)
        if start >= end:
            return []
        symbol = instrument.symbol
        if symbol not in await self._load_instruments():
            # Alpaca answers an unknown symbol with an empty list, not an error.
            raise UnknownSymbol(f"Alpaca has no symbol {symbol}.")
        sip_end = (now - SIP_DELAY) // 60 * 60
        boundary = _bucket(sip_end, timeframe)  # bars from here on are not final on SIP
        out: list[Bar] = []
        if start < boundary:
            out += await self._bars(symbol, timeframe, "sip", start, min(end, boundary))
        if max(start, boundary) < end:
            # SIP minutes up to the cut-off, then IEX minutes, combined into bars.
            first = _real(boundary, timeframe)
            minutes = await self._bars(symbol, Timeframe.M1, "sip", first, sip_end)
            minutes += await self._bars(symbol, Timeframe.M1, "iex", sip_end, now + 1)
            out += [b for b in _combine(minutes, timeframe) if start <= b.time < end]
        return out

    async def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        trades = self._feed.join(instrument.symbol)
        try:
            # Start from the bar so far (stitched SIP and IEX), then apply IEX trades.
            current = _bucket(self._clock(), timeframe)
            bars = await self.get_bars(instrument, timeframe, current, current + timeframe.seconds)
            builder = BarBuilder(
                timeframe.seconds,
                bars[-1] if bars else None,
                bucket=lambda t: _bucket(t, timeframe),
            )
            if builder.bar:
                yield builder.bar
            while True:
                item = await trades.get()
                if isinstance(item, ProviderError):
                    raise item
                bar = builder.trade(*item)
                if bar:
                    yield bar
        finally:
            self._feed.leave(instrument.symbol, trades)

    # --- HTTP --------------------------------------------------------------

    async def _bars(
        self, symbol: str, timeframe: Timeframe, feed: str, start: int, end: int
    ) -> list[Bar]:
        """Bars with start <= time < end in this provider's time scale, all pages."""
        lo, hi = _real(start, timeframe), _real(end, timeframe)
        if lo >= hi:
            return []
        if timeframe is Timeframe.D1:
            return await self._pages(symbol, timeframe, feed, lo, hi, start, end)
        chunks = [(a, min(a + CHUNK_SECONDS, hi)) for a in range(lo, hi, CHUNK_SECONDS)]
        parts = await asyncio.gather(
            *(self._pages(symbol, timeframe, feed, a, b, start, end) for a, b in chunks)
        )
        return [bar for part in parts for bar in part]

    async def _pages(
        self,
        symbol: str,
        timeframe: Timeframe,
        feed: str,
        lo: int,
        hi: int,
        start: int,
        end: int,
    ) -> list[Bar]:
        """One request range [lo, hi) of real time, following page tokens."""
        params: dict[str, Any] = {
            "timeframe": TIMEFRAMES[timeframe],
            "start": _iso(lo),
            "end": _iso(hi - 1),  # Alpaca's end is inclusive
            "limit": PAGE_SIZE,
            "adjustment": "split",
            "feed": feed,
            "sort": "asc",
        }
        out: list[Bar] = []
        while True:
            page = await self._get(f"{DATA_URL}/v2/stocks/{symbol}/bars", params, symbol=symbol)
            for raw in page.get("bars") or []:
                t = parse_time(raw["t"])
                when = day_bucket(t) if timeframe is Timeframe.D1 else int(t)
                if start <= when < end:
                    out.append(
                        Bar(
                            time=when,
                            open=raw["o"],
                            high=raw["h"],
                            low=raw["l"],
                            close=raw["c"],
                            volume=raw["v"],
                        )
                    )
            token = page.get("next_page_token")
            if not token:
                return out
            params["page_token"] = token

    async def _load_instruments(self) -> dict[str, Instrument]:
        if self._instruments and time.monotonic() - self._instruments_at < ASSETS_TTL:
            return self._instruments
        params = {"status": "active", "asset_class": "us_equity"}
        assets = None
        for base in ASSET_URLS:
            try:
                assets = await self._get(f"{base}/v2/assets", params)
                break
            except ProviderAuthError:
                continue  # keys for the other account type
        if assets is None:
            raise ProviderAuthError(
                "Alpaca rejected the API keys. Check ALPACA_API_KEY_ID and "
                "ALPACA_API_SECRET_KEY in .env."
            )
        self._instruments = {
            a["symbol"]: Instrument(
                symbol=a["symbol"],
                asset_class=AssetClass.EQUITY,
                name=a.get("name") or a["symbol"],
                price_precision=2,
                volume_kind="real",
                session="exchange",
            )
            for a in assets
            if a.get("status") == "active"
        }
        self._instruments_at = time.monotonic()
        return self._instruments

    async def _throttle(self) -> None:
        """At most `requests_per_minute` in any 60 seconds; bursts are fine."""
        async with self._throttle_lock:
            loop = asyncio.get_running_loop()
            while self._sent and self._sent[0] <= loop.time() - 60:
                self._sent.popleft()
            if len(self._sent) >= self._requests_per_minute:
                await asyncio.sleep(self._sent[0] + 60 - loop.time())
                self._sent.popleft()
            self._sent.append(loop.time())

    async def _get(self, url: str, params: dict, symbol: str = "") -> Any:
        error: Exception = ProviderUnavailable("Alpaca request failed.")
        for attempt in range(ATTEMPTS):
            if attempt:
                await asyncio.sleep(self._retry_delay * 2 ** (attempt - 1))
            await self._throttle()
            try:
                response = await self._client.get(url, params=params)
            except httpx.HTTPError as exc:
                error = ProviderUnavailable(f"Alpaca is unreachable: {type(exc).__name__}.")
                continue
            status = response.status_code
            if status == 200:
                return response.json()
            message = _message(response)
            if status == 401 or (status == 403 and "subscription" not in message):
                raise ProviderAuthError(
                    "Alpaca rejected the API keys. Check ALPACA_API_KEY_ID and "
                    "ALPACA_API_SECRET_KEY in .env."
                )
            if status == 404 or (status in (400, 422) and "symbol" in message.lower()):
                raise UnknownSymbol(f"Alpaca has no symbol {symbol}.")
            if status == 429:
                error = ProviderRateLimited("Alpaca rate limit reached. Try again shortly.")
            elif status >= 500:
                error = ProviderUnavailable(f"Alpaca returned HTTP {status}.")
            else:
                raise ProviderUnavailable(f"Alpaca refused the request (HTTP {status}): {message}")
        raise error


def _message(response: httpx.Response) -> str:
    try:
        return str(response.json().get("message", ""))
    except (ValueError, AttributeError):
        return ""


Trade = tuple[float, float, float]  # time, price, size


class _TradeFeed:
    """IEX trades for every streamed symbol over one WebSocket. The free plan allows a
    single connection, so it is shared, and kept open for a while after the last symbol
    leaves: switching symbol or timeframe then reuses it instead of racing a new
    connection against the old one's close (Alpaca answers that with 406)."""

    def __init__(self, provider: AlpacaProvider, linger: float):
        self._provider = provider
        self._linger = linger
        self._queues: dict[str, set[asyncio.Queue]] = {}
        self._task: asyncio.Task | None = None
        self._closer: asyncio.Task | None = None
        self._ws: Any = None  # set while connected and authenticated

    def join(self, symbol: str) -> asyncio.Queue:
        queue: asyncio.Queue[Trade | ProviderError] = asyncio.Queue()
        new = symbol not in self._queues
        self._queues.setdefault(symbol, set()).add(queue)
        if self._closer:
            self._closer.cancel()
            self._closer = None
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run())
        elif new:
            self._send({"action": "subscribe", "trades": [symbol]})
        return queue

    def leave(self, symbol: str, queue: asyncio.Queue) -> None:
        queues = self._queues.get(symbol)
        if queues is None:
            return
        queues.discard(queue)
        if queues:
            return
        del self._queues[symbol]
        self._send({"action": "unsubscribe", "trades": [symbol]})
        if not self._queues and self._task and not self._closer:
            self._closer = asyncio.create_task(self._close_later())

    async def _close_later(self) -> None:
        await asyncio.sleep(self._linger)
        self._closer = None
        if not self._queues and self._task:
            self._task.cancel()  # frees the plan's single connection
            self._task = None

    def _send(self, message: dict) -> None:
        if self._ws is not None:  # otherwise the connection subscribes once it is up
            asyncio.create_task(_quietly(self._ws.send(json.dumps(message))))

    def _fail(self, error: ProviderError) -> None:
        for queues in self._queues.values():
            for queue in queues:
                queue.put_nowait(error)
        self._queues.clear()

    async def _run(self) -> None:
        provider = self._provider
        failures = 0
        error: ProviderError = ProviderUnavailable("Alpaca live feed is unreachable.")
        while self._queues:
            try:
                async with provider._connect(STREAM_URL) as ws:
                    auth = {"action": "auth", "key": provider._key_id, "secret": provider._secret}
                    await ws.send(json.dumps(auth))
                    async for raw in ws:
                        for message in json.loads(raw):
                            kind = message.get("T")
                            if kind == "error":
                                code = message.get("code", 0)
                                make = STREAM_ERRORS.get(code)
                                msg = message.get("msg", "")
                                error = (
                                    make(msg)
                                    if make
                                    else ProviderUnavailable(f"Alpaca feed error: {msg}")
                                )
                                if code == 406:  # often our own previous connection closing
                                    raise _Retry
                                raise error
                            if kind == "success" and message.get("msg") == "authenticated":
                                self._ws = ws
                                subscribe = {"action": "subscribe", "trades": list(self._queues)}
                                await ws.send(json.dumps(subscribe))
                            elif kind == "t":
                                failures = 0
                                trade = (parse_time(message["t"]), message["p"], message["s"])
                                for queue in self._queues.get(message.get("S"), ()):
                                    queue.put_nowait(trade)
            except ProviderError as exc:
                self._fail(exc)
                return
            except (_Retry, OSError, websockets.WebSocketException):
                pass  # dropped, refused or busy; reconnect below
            finally:
                self._ws = None
            failures += 1
            if failures >= RECONNECTS:
                self._fail(error)
                return
            await asyncio.sleep(provider._retry_delay * 2 ** (failures - 1))


async def _quietly(send: Any) -> None:
    """A subscribe or unsubscribe on a connection that may be closing. If it fails, the
    connection's own loop sees the drop and reconnects."""
    with contextlib.suppress(Exception):
        await send


class _Retry(Exception):
    """A connection failure worth retrying."""
