# Charting App: Agent Build Brief

Dec 7, 2026 · @Ali

## How to use this brief

You are building a personal, open-source charting web app for one owner. Build it milestone by milestone in the order given under Milestones, starting with milestones 0 and 1.

- **This brief is your full context.** The conversation that produced it is not available to you.
- **Fixed rules:** everything under Architecture (design rules) and Public repo rules. Do not trade these away.
- **Defaults:** everything else. Improve a default when you can say why in the commit message.
- **Fact labels:** statements about external APIs are marked **Checked** (confirmed against the linked docs on 2026-12-07) or **Unverified** (from memory; confirm in the docs before coding against it).
- **When docs and this brief disagree, the docs win.** Record the difference under "Provider notes" in `docs/guide.md`.
- **The owner** is a software engineer who is comfortable with Python and reads code. Write for that reader in commits and the README.

## Background

The owner does chart analysis on stocks, FX and crypto, and no free tool gives them a drag-to-draw volume profile on their own data.

| Tool | Why it does not work |
| --- | --- |
| TradingView | The free plan's limits made it unusable. The owner has decided not to use it again. |
| thinkorswim (Schwab) | Included with the owner's brokerage account, but it cannot draw a volume profile histogram over a hand-picked range. |
| MetaTrader | Familiar to the owner, but US brokers do not offer US stocks on it. |
| Sierra Chart, TrendSpider | They have the feature but cost money every month. |

A search on 2026-12-07 found no existing open-source project that combines broker data, Lightweight Charts and a drag-to-draw volume profile. The building blocks exist separately, so most of the work is connecting them.

**What the owner has**

- A Schwab brokerage account (stocks and ETFs) and a FOREX.com account (FX).
- Free accounts they will create: Alpaca (stocks) and an OANDA demo (FX). Coinbase market data needs no account.
- A US location. Binance.com blocks US users; do not add any workaround for that.

**What the owner values**

- Simple code with no over-engineering, but clear separation between layers.
- A dense, classic desktop interface is fine. Visual polish is not a goal.
- The repo is public, so other people with different accounts should be able to run it.

## Scope

Version 1 is one chart in a desktop browser with three indicators, three drawing tools and a fixed range volume profile (FRVP), fed by five data sources.

| Area | Required in version 1 |
| --- | --- |
| Chart | Candlesticks, scroll back through history, live update of the last candle |
| Price scale | Linear and logarithmic, switchable |
| Timeframes | 5m, 15m, 1h, 4h, D, W, M (the owner's set, 2026-12-09; see F7). 1m stays in the backend for the volume profile. |
| Indicators | LSMA, SMMA, Ichimoku (used rarely; off by default) |
| Drawings | Trend line, horizontal line, box |
| Volume profile | FRVP drawn by picking a start and end on the chart. This is the feature the owner cannot do without. |
| Asset classes | Stocks and ETFs, FX, crypto |
| Data sources | Coinbase, Alpaca, OANDA, Schwab, FOREX.com |

**Not in version 1.** Do not build these, even partly:

- Order placement or anything that touches account balances or positions
- A database or disk cache (use an in-memory cache until it is measurably slow)
- User accounts, cloud hosting, mobile layout (Docker was on this list until the owner asked for it on 2026-12-15, to run the app on this machine only; see F16)
- Multi-chart layouts, alerts (wanted later since 2026-12-16; see F20), a plugin system, a scripting language (F10's indicator scripts are TypeScript files in the repo, built with the app; that is not a scripting language in the app)
- Aggregated crypto volume across exchanges (planned later; see Milestones)

**Added by the owner on 2026-12-08** (see "Owner's additions"): drawing editing and styles, a symbol list panel with per-symbol indicators, notes per symbol, and saving all analyses to disk. Saving analyses is a file of the owner's own work, not a market-data cache, so the "no database or disk cache" rule above still holds for bars.

## Architecture

The product never knows which provider its data comes from; it knows only the asset class.

&#91;embedded content: architecture · frontend, three backend layers, five providers\]

Requests flow from the frontend through the API routes and services to the registry, which hands back whichever provider the config names for that asset class. Every provider implements the same `DataProvider` interface.

**Design rules (fixed)**

1. The frontend, the API routes and the services see only `Instrument`, `Bar` and `AssetClass`. Nothing outside `backend/providers/` and `backend/core/registry.py` may import a provider or branch on a provider name.
2. Asset class is the only distinction product code may branch on (see Asset classes).
3. A config file maps each asset class to one provider. Swapping providers is a config change, never a code change.
4. Indicators are pure functions in the frontend. They take bars and return series.
5. The volume profile is computed in the backend, because it needs finer bars than the chart shows.
6. All times are UTC epoch seconds between layers. Convert for display only at the edge of the UI.
7. No abstraction without a second user. Add a base class, a helper or a setting only when two real callers need it.
8. Never change a price that comes from a provider (owner's rule, 2026-12-09). Bars reach the chart, the indicators and the volume profile exactly as the provider sent them, bad prints included. No heuristic can reliably tell a bad print from a real spike, and edited prices make every analysis built on them untrustworthy. A bad print may be handled only in the view, for example by leaving it out of the axis fit. Split adjustment, which the provider applies on request, is the one exception.

**Stack**

| Layer | Choice |
| --- | --- |
| Backend | Python 3.12+, FastAPI, httpx, pydantic, websockets |
| Frontend | TypeScript (strict), Vite, Lightweight Charts v5, no UI framework |
| Tooling | uv and ruff for Python, npm and vitest for the frontend, pytest for the backend |
| Running | Local only. `make dev` starts the backend on port 8000 and Vite on 5173 with `/api` proxied to the backend. `make dev BACKEND_PORT=8010` moves the backend when 8000 is taken. `make test` runs both test suites. `docker compose up -d` runs the built app in the background at `http://monkcharts.localhost` (F16). |

**Repository structure**

```
backend/
  core/
    models.py          # AssetClass, Timeframe, Instrument, Bar
    combine.py         # fine bars folded into coarser ones (the service, and Alpaca's stitch)
    provider.py        # DataProvider protocol, provider errors
    registry.py        # asset class -> provider, from config; the keys each provider needs
  providers/
    coinbase.py  alpaca.py  oanda.py  schwab.py  forexcom.py
    common.py          # what providers share: retries, pacing, pair search, day scale, live bar
  services/
    bars.py            # paging, cache, timeframe aggregation
    volume_profile.py  # FRVP math
    keys.py            # provider keys entered in the app (F22)
  api/
    routes.py          # REST + WebSocket
    frontend.py        # the built frontend, served in the Docker image only
  tests/
frontend/
  src/
    api/client.ts      # the only file that calls /api
    chart/chart.ts     # chart setup, theme, scale toggle; draws what shown-bars.ts reports
    chart/shown-bars.ts  # which bars are on screen: loads, older pages, live updates, kept bars (no DOM)
    indicators/        # script.ts (the script API)  scripts/ (the indicators, by category)  layer.ts  store.ts
    drawings/          # line.ts  hline.ts  box.ts  frvp.ts  (one kind each)  kinds.ts  store.ts
    ui/                # toolbar.ts  search.ts
config.toml            # committed; no secrets
.env.example           # committed; names only
.env                   # never committed
Makefile  README.md  LICENSE  NOTICE  PLAN.md
Dockerfile  compose.yaml  .dockerignore   # run in the background (F16)
.github/workflows/publish.yml            # publishes the image for each version tag (F16)
```

**Configuration**

`config.toml` holds the provider mapping. Secrets are entered in the app (F22) or live in `.env`.

```toml
[providers]
crypto = "coinbase"
equity = "alpaca"     # change to "schwab" once approved
fx     = "oanda"      # or "forexcom"
```

An asset class with no working provider (missing keys, not configured) is reported as disabled by the API and greyed out in the UI. The app must start and work with only Coinbase configured.

## Data model and provider interface

Four small types and one protocol are the whole contract between the product and its data sources.

```python
class AssetClass(str, Enum):
    EQUITY = "equity"      # stocks and ETFs
    FX = "fx"
    CRYPTO = "crypto"

class Timeframe(str, Enum):
    M1 = "1m"; M5 = "5m"; M15 = "15m"
    H1 = "1h"; H4 = "4h"; D1 = "1d"; W1 = "1w"

class Instrument(BaseModel):
    symbol: str            # canonical: "AAPL", "EUR/USD", "BTC/USD"
    asset_class: AssetClass
    name: str              # "Apple Inc.", "Euro / US Dollar"
    price_precision: int   # decimals to display
    volume_kind: Literal["real", "tick"]
    session: Literal["exchange", "24x5", "24x7"]

class Bar(BaseModel):
    time: int              # bar open, UTC epoch seconds
    open: float; high: float; low: float; close: float
    volume: float

class DataProvider(Protocol):
    name: str                                  # shown as the data-source label
    asset_classes: frozenset[AssetClass]
    native_timeframes: frozenset[Timeframe]

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]: ...
    async def get_bars(self, instrument: Instrument, timeframe: Timeframe,
                       start: int, end: int) -> list[Bar]: ...
    def stream_bars(self, instrument: Instrument,
                    timeframe: Timeframe) -> AsyncIterator[Bar]: ...
    def settled_before(self, timeframe: Timeframe, now: int) -> int: ...
```

**Rules every provider follows**

- **Symbols:** the provider converts canonical symbols to its own format (`BTC/USD` to `BTC-USD`, `EUR/USD` to `EUR_USD`) and back. Native symbols never leave the provider.
- **`get_bars`:** returns bars with `start <= time < end`, ascending, no duplicates. The provider handles its own pagination, rate limits and retries. It is only called with a timeframe from `native_timeframes`.
- **`stream_bars`:** yields the current bar each time it changes. The same `time` as the previous message means an update; a new `time` means a new bar. A provider that only streams trades or quotes builds the bar itself. A provider with no stream may poll.
- **`settled_before`** (added 2026-12-12, owner's approval): at instant `now`, bars with `time` below the answer are final, so the service may cache them. Never later than the open of the bar that holds `now`; earlier when the provider is still filling in its newest bars (Alpaca: the bar that holds the SIP cut-off and everything after it; a daily bar until 16 minutes after New York midnight). Coinbase, OANDA and the fake provider answer with the current bar's open.
- **Errors:** raise one of `ProviderAuthError`, `ProviderRateLimited`, `UnknownSymbol`, `ProviderUnavailable`. The API layer turns these into error responses.
- **Login state:** each provider owns its own tokens and sessions. Nothing about authentication appears in the protocol.

**What the services add on top**

- **Aggregation:** a timeframe the provider lacks is built from a finer native one in `services/bars.py` (for example 4h from 1h, 1w from 1d). Providers never aggregate.
- **Cache:** an in-memory cache of settled bars, keyed by asset class, symbol and timeframe. The provider says which bars are settled (`settled_before`); the current bar never is, and neither is a bar the provider is still filling in.
- **Newest bar:** the bar that holds "now" may carry a time ahead of the clock (an FX day is shown on the date it ends), so the service asks for bars up to one base bar past now.
- **Stock extras, later:** dividends and split events will be one optional method that only equity providers implement. Do not add it in version 1.

## Asset classes

Stocks, FX and crypto differ in trading hours, in what "volume" means and in a few extras; these are the only differences product code may act on.

|  | Stocks and ETFs | FX | Crypto |
| --- | --- | --- | --- |
| `session` | `exchange`: sessions with overnight and weekend gaps | `24x5`: closed on weekends | `24x7` |
| `volume_kind` | `real`: shares traded | `tick`: count of price updates at one broker | `real`: units traded on one exchange |
| Canonical symbol | `AAPL` | `EUR/USD` | `BTC/USD` |
| Price adjustment | Split-adjusted bars | None | None |
| Extras, after version 1 | Dividends, extended-hours toggle | Bid, ask or mid price | Volume summed across exchanges |

**How the product uses these**

- **Volume label:** when `volume_kind` is `tick`, the FRVP and any volume display say "tick volume". Spot FX has no central exchange, so true volume does not exist for it.
- **Stock bars:** request split-adjusted prices so a split does not show as a price gap. Do not adjust for dividends.
- **Extended hours:** in version 1, show whatever bars the provider returns. A regular-hours-only toggle is a later feature.
- **FX price:** use mid prices in version 1.
- **Precision:** format prices with `price_precision` from the instrument.

## Backend API

The frontend talks to the backend through four REST endpoints and one WebSocket, none of which mention a provider except as a display label.

| Endpoint | Returns |
| --- | --- |
| `GET /api/asset-classes` | Each asset class, whether it is enabled, and its data-source label |
| `GET /api/instruments?asset_class=&q=` | Up to 20 instruments matching the search text |
| `GET /api/bars?asset_class=&symbol=&timeframe=&end=&limit=` | Up to `limit` bars with `time < end`, ascending. `end` defaults to now, `limit` to 1000. |
| `GET /api/volume-profile?asset_class=&symbol=&start=&end=&rows=&value_area=` | The profile for a time range (see FRVP) |
| `WS /api/stream?asset_class=&symbol=&timeframe=` | The current bar each time it changes |

**Shapes**

```json
// GET /api/asset-classes
[{"asset_class": "crypto", "enabled": true, "source": "Coinbase"},
 {"asset_class": "equity", "enabled": false, "source": null, "reason": "not_configured"}]

// GET /api/bars
{"instrument": {"symbol": "BTC/USD", "asset_class": "crypto", "name": "Bitcoin / US Dollar",
                "price_precision": 2, "volume_kind": "real", "session": "24x7"},
 "timeframe": "1h",
 "bars": [{"time": 1796601600, "open": 0, "high": 0, "low": 0, "close": 0, "volume": 0}],
 "has_more": true}

// WS /api/stream message
{"type": "bar", "bar": {"time": 1796605200, "open": 0, "high": 0, "low": 0, "close": 0, "volume": 0}}

// Any error
{"error": {"code": "auth_required", "message": "Schwab login has expired. Run `make schwab-login`."}}
```

**Behaviour**

- **History paging:** the chart asks for older bars by passing the oldest `time` it holds as `end`. `has_more` is false when the provider has nothing older.
- **Error codes:** `not_configured`, `auth_required`, `rate_limited`, `unknown_symbol`, `upstream_error`. Each maps from one provider error. A malformed request (bad timeframe, missing parameter) returns `bad_request` in the same shape.
- **Symbol lookup:** the API receives a symbol, the protocol takes an `Instrument`. The bars service resolves one to the other through `search`, so a provider's `search` must return the exact instrument when the query is a canonical symbol.
- **History end:** markets close, so an empty window does not mean history has ended. The bars service keeps looking further back and sets `has_more` to false after 7 empty days in a row.
- **Stream lifetime:** one upstream subscription per symbol and timeframe, shared by all connected clients and closed when the last one leaves.
- **Stream fallback:** if a stream fails, the WebSocket sends an error message and the frontend falls back to polling `/api/bars` every few seconds.
- **Binding:** listen on `127.0.0.1` only (in Docker, publish on `127.0.0.1` only; F16). This app holds broker credentials and has no login of its own.

## Frontend

The frontend is one page: a toolbar across the top, a drawing toolbar down the left, and the chart filling the rest.

**Chart ([Lightweight Charts v5](https://tradingview.github.io/lightweight-charts/docs))**

- **Checked:** v5 creates series with `chart.addSeries(CandlestickSeries, options)`; the v4 form `addCandlestickSeries` is gone ([migration guide](https://tradingview.github.io/lightweight-charts/docs/migrations/from-v4-to-v5)).
- **Checked:** the log scale is `PriceScaleMode.Logarithmic` on the price scale options; the toolbar toggles between it and `PriceScaleMode.Normal`.
- **Checked:** custom drawings attach with `series.attachPrimitive(obj)`, where the object implements `ISeriesPrimitive` ([plugin docs](https://tradingview.github.io/lightweight-charts/docs/plugins/intro)).
- **Checked:** the library has no built-in indicators or drawing tools. Everything in this section is ours to compute and draw.
- **Checked** (v5.3.0 typings): load older bars when the visible range nears the left edge, using `chart.timeScale().subscribeVisibleLogicalRangeChange` and `series.barsInLogicalRange(range).barsBefore`.
- **Time display:** the library treats timestamps as UTC. Show clock times in the browser's local zone through the localization and tick-mark formatters. Dates on the time axis are UTC dates, and daily and weekly bars are labelled with their UTC date. Reason: the library puts day, month and year marks on UTC boundaries and caches their labels, so local dates there read wrong ("Nov" on the mark where December starts) and a daily bar opening at 00:00 UTC would show as the previous day in any US time zone. The intraday crosshair label shows local date and time.

**Toolbar**

- Asset class selector (disabled classes greyed out), symbol search, timeframe buttons
- Log / linear toggle
- Indicators menu: add, remove, edit length and colour. More than one instance of the same indicator is allowed.
- A small data-source label, such as "Data: Coinbase", from `/api/asset-classes`

**Indicators**

Each is a pure function from bars to one or more arrays of `{time, value}`, drawn as line series on the main pane.

| Indicator | Definition | Defaults |
| --- | --- | --- |
| LSMA | The end point of a least-squares regression line fitted to the last `length` closes. Same as TradingView's `ta.linreg(src, length, 0)`. | length 25, source close |
| SMMA | First value is the simple average of the first `length` closes; after that `smma = (prev * (length - 1) + close) / length`. Same as Wilder's smoothing and TradingView's `ta.rma`. | length 7, source close |
| Ichimoku | Tenkan = midpoint of highest high and lowest low over 9 bars. Kijun = the same over 26. Span A = average of Tenkan and Kijun. Span B = midpoint over 52. Chikou = close. | 9, 26, 52, displacement 26 |

```ts
// LSMA at bar i, for i >= length - 1. x runs 0..length-1 over the window, oldest first.
// slope = (n*sum(x*y) - sum(x)*sum(y)) / (n*sum(x*x) - sum(x)^2)
// intercept = (sum(y) - slope*sum(x)) / n
// lsma = intercept + slope * (n - 1)
```

- **Settings, as built** (owner's request, 2026-12-07: "like TradingView, custom build it and choose colour and line format"): the toolbar's Indicators menu only adds. Each instance has a legend row over the chart with hide, settings and remove, and shows its values under the crosshair. The settings dialog has inputs (length, source, LSMA offset; the four Ichimoku lengths) and, per line, colour, width 1 to 4 px, style solid / dashed / dotted and a show switch. Defaults stay at the brief's values, which are also TradingView's. Settings are global, not per symbol.
- **Source and long lengths** (added 2026-12-07 from the owner's notes): `source` (open, high, low, close) is a per-instance setting next to length and colour, and lengths of 200 and more must work. Milestone 2 was checked against the owner's reference chart.
- **SMMA warm-up:** SMMA is recursive, so its value depends on where the series starts. Compute it over every loaded bar, and recompute when older history arrives. As built: an indicator definition may declare a warm-up (SMMA: 7 lengths, which leaves the seed under 0.1% weight), and the chart keeps 1,000 bars plus the largest warm-up loaded, up to the API's 5,000-bar limit.
- **Ichimoku offsets:** Span A and Span B are drawn `displacement - 1` bars ahead of the bar they are computed on; Chikou is drawn `displacement - 1` bars back. This matches TradingView.
- **Future bars:** drawing ahead needs timestamps past the last bar. Generate them by stepping the timeframe from the last bar. For stocks and FX this ignores closed hours; that is acceptable in version 1.
- **Cloud fill:** shade between Span A and Span B, green when A is above B and red otherwise. This needs a custom primitive.
- **Live:** recompute the tail of each indicator when the current bar updates.

**Drawings**

| Tool | Interaction | Stored as |
| --- | --- | --- |
| Trend line | Click two points | Two `(time, price)` anchors |
| Horizontal line | Click once | One price |
| Box | Click two corners | Two `(time, price)` anchors |
| FRVP | Click start, click end | Start time, end time, options (see FRVP) |

- **Anchors are data coordinates,** never pixels, so drawings survive zoom, scroll, timeframe changes and the log toggle.
- **Editing:** select by click, drag an anchor to adjust, Delete or Backspace to remove (a Mac's delete key is Backspace), Escape to cancel a drawing in progress, or a drag (the drawing goes back to where it was and stays selected; nothing is saved).
- **Persistence:** browser `localStorage`, keyed by asset class and symbol. Indicator settings, the last symbol, timeframe and scale mode are saved the same way. (Since F5: the backend's workspace file, through `frontend/src/storage.ts`.)
- **Build or reuse, decided 2026-12-07: built.** `lightweight-charts-drawing` 0.11.2 is MIT and declares `lightweight-charts ^5.0.0`, so it passes the brief's two tests. It was not used because the FRVP tool needs its own placing, selecting, dragging and saving code anyway, and one mechanism for all four tools is less code than two; the package is 2.9 MB unpacked for two shapes; it has gone from 0.1 to 0.11 with one anonymous maintainer, which is a poor fit for an app that will hold broker credentials. The three tools are small series-primitive drawings in `drawings/`.
- **As built:** tools are click, then click. One primitive draws every drawing. Clicking a drawing selects it without blocking the chart's pan; only grabbing a handle (or a horizontal line) takes the mouse from the chart. An anchor seen on a coarser timeframe sits on the bar that contains its time; times outside the loaded bars are placed by stepping the timeframe.
- **Original note:** first evaluate the npm package [`lightweight-charts-drawing`](https://cdn.jsdelivr.net/npm/lightweight-charts-drawing@0.1.1/README.md), which offers trend lines, rectangles and more for this library. Use it for lines and boxes only if it works with the current v5 release and its licence is permissive. Otherwise write the three tools as primitives; the library's own plugin examples include a trend line and a rectangle. The FRVP tool is custom either way.

## Fixed range volume profile (FRVP)

The user picks a start and an end on the chart, and the app draws a horizontal histogram of volume by price for that range, with the point of control and the value area marked.

**Inputs**

| Input | Default | Notes |
| --- | --- | --- |
| Start time, end time | From the two clicks | Snapped to bar boundaries |
| Rows | 24 | Number of price rows |
| Value area | 70% | Share of total volume |

**Backend: choosing the bars**

- Use the finest timeframe whose bar count for the range is at most 5,000, trying 1m, 5m, 15m, 1h, 1d in that order.
- If the provider's history at that timeframe does not reach back to the start (the first bar returned is later than the start by more than a few bars), fall back to the next coarser timeframe.
- Return the timeframe that was used, so the UI can show it.

**Backend: the math (`services/volume_profile.py`, a pure function over bars)**

1. `lo` = lowest low and `hi` = highest high across the bars. Row height = `(hi - lo) / rows`.
2. For each bar, spread its volume evenly over the price span `[low, high]`: each row receives the share of the bar's volume equal to the share of that span it overlaps. A bar with `high == low` gives all its volume to one row.
3. Count a bar's volume as "up" when `close >= open`, otherwise "down". None of the sources give per-trade direction cheaply, so this is the accepted approximation.
4. Point of control (POC) = the row with the most total volume. On a tie, take the row nearest the middle of the range.
5. Value area: start with the POC row. Repeatedly compare the next row above with the next row below and add the larger (both on a tie), until the included volume reaches the value-area share. VAH = top of the highest included row; VAL = bottom of the lowest.

Matching TradingView's numbers exactly is not required. The result must be deterministic and unit-tested.

**As built (2026-12-07)**

- **Which history check:** a first bar more than 3 bars after the start triggers one extra lookup for any older bar at that timeframe. Older bars exist: the gap is a market closure, keep the timeframe. None: history does not reach, use the next coarser one. Without this, every stock range starting on a weekend would fall back.
- **POC tie:** nearest the middle of the range, then the lower row.
- **`value_area`** in the API is a share (0.7), not a percentage. `poc_row` is null and `rows` is empty when the range has no bars.
- **Range:** `start <= time < end`. The drawing stores an exclusive end (last clicked bar plus one bar), so the range means the same thing on every timeframe.
- **On screen (2026-12-12):** the box runs from the left edge of the first bar in the range to the right edge of the last one. Next to a closed market these are found by bar, not by time: an exclusive end inside the closure (Saturday, for a range ending on Friday's daily bar) belongs to the last bar before it, and a start inside it (a daily range seen on 1h) to the first bar after it. Before this the box stopped one bar short of a Friday, and started one bar early.
- **Refresh (2026-12-13):** the response says whether the range's bars are settled (`settled`: `end`, and the end of the last bar before it, are at or below the provider's `settled_before` for the timeframe used; `BarsService.settled`). While they are not (the current bar is in the range, or Alpaca is still filling in its newest bars), the profile is fetched again every 60 s for as long as it is drawn. Before this a profile over the current bar kept the numbers of its first fetch while the candles moved.
- **Retry (2026-12-12):** a failed profile fetch is tried again every 15 s for as long as the profile is drawn, with its message kept on the profile meanwhile. Not for errors a retry cannot cure (`not_configured`, `auth_required`, `unknown_symbol`).
- **Cache:** a profile range that ends within 5,000 bars below the cached run extends that run, so dragging an edge refetches only the new bars.
- **Selecting:** a profile is hit on its two edges and its histogram, not its whole box, so the chart can be panned from inside a wide profile.

**Response**

```json
{"timeframe_used": "5m", "volume_kind": "real", "settled": true,
 "price_low": 0, "price_high": 0, "row_height": 0,
 "rows": [{"price_low": 0, "price_high": 0, "up": 0, "down": 0}],
 "poc_row": 11, "vah": 0, "val": 0, "total_volume": 0}
```

**Frontend: drawing it (`drawings/frvp.ts`, a series primitive)**

- A lightly shaded box spans the time range, from `price_low` to `price_high`.
- Histogram bars start at the left edge of the range and extend right. The longest row takes 30% of the range's width, and never less than 60 px, so a narrow range still gets a readable histogram (it then reaches past the range's right edge).
- Each bar is split into up and down colours. Rows outside the value area are drawn dimmer.
- A POC line runs across the whole range. VAH and VAL are thinner lines.
- Convert every row's price bounds to pixels through the series' price-to-coordinate method, so the profile stays correct on the log scale.
- When `volume_kind` is `tick`, show a small "tick volume" tag on the profile.

**Interaction**

- Dragging either edge changes the range and refetches the profile, debounced by about 300 ms.
- Only the start, end and options are saved. The profile is recomputed on load.
- Several FRVPs can exist on one chart.

## Data providers

Five providers cover three asset classes; build them in the order below, because the first needs no credentials and the last two wait on approvals.

| Order | Provider | Asset class | Credentials | Status on 2026-12-07 |
| --- | --- | --- | --- | --- |
| 1 | Coinbase | Crypto | None | Ready |
| 2 | Alpaca | Stocks and ETFs | API key ID and secret | Owner creating a free account |
| 3 | OANDA | FX | Demo account token | Owner creating a demo account |
| 4 | Schwab | Stocks and ETFs | OAuth app key and secret | Waiting for Schwab to approve the app |
| 5 | FOREX.com | FX | Username, password, AppKey | Waiting for an AppKey from support |

### Coinbase

- **Checked:** candles come from `GET https://api.exchange.coinbase.com/products/{product_id}/candles` with no authentication, at most 300 candles per request, from 1-minute to 1-day granularity ([docs](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles)).
- **Checked** (live API, 2026-12-07): granularity is given in seconds (60, 300, 900, 3600, 21600, 86400), and each candle is an array `[time, low, high, open, close, volume]`, newest first. `start` and `end` are both inclusive. Intervals with no trades are omitted.
- **Checked** (live API, 2026-12-07): send `start` and `end` as ISO 8601 strings. Epoch numbers work only for recent dates; anything before about 2001 returns `400 Invalid start`.
- **Checked** (live API, 2026-12-07): the product list for search is `GET /products`. It has no full names, so names come from `GET /currencies`.
- **Checked:** the live feed is `wss://ws-feed.exchange.coinbase.com`, usable without authentication. The `ticker` channel sends a price update on every match; the `matches` channel sends each trade ([overview](https://docs.cdp.coinbase.com/exchange/websocket-feed/overview), [channels](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels)).
- **Checked** (live feed, 2026-12-08): after `{"type": "subscribe", "product_ids": ["BTC-USD"], "channels": ["matches"]}` the feed sends `subscriptions`, one `last_match` (an earlier trade), then a `match` per trade with string `price` and `size` and an ISO `time`; about 25 a second on BTC-USD. An unknown product gets `{"type": "error", "reason": "X is not a valid product"}`.
- **As built:** the stream fetches the current candle over REST, then applies each `match`; a trade in a later bucket starts a new bar. It reconnects after a drop and gives up after three failures in a row. 4h and 1w are built in the bars service from the 1h and 1d streams plus the closed bars already in the bucket. The stream endpoint sends at most four messages a second per client, keeping only the newest version of each bar.
- **Native timeframes:** 1m, 5m, 15m, 1h, 1d. The service builds 4h and 1w.
- **Paging:** walk long ranges in 300-candle windows and stay under the public rate limit.
- **Volume caveat:** this is Coinbase's volume only, roughly 5% of global spot trading. State that in the README.

### Alpaca

- **Checked:** historical bars are `GET https://data.alpaca.markets/v2/stocks/{symbol}/bars` with headers `APCA-API-KEY-ID` and `APCA-API-SECRET-KEY` ([reference](https://docs.alpaca.markets/us/reference/stockbars)).
- **Checked:** `feed=sip` is all US exchanges and `feed=iex` is one exchange. `adjustment` defaults to `raw`; use `adjustment=split`. `limit` is 1 to 10,000 and results page with `next_page_token`.
- **Checked:** on the free plan, SIP queries must end at least 15 minutes in the past, and the live stream is IEX only at `wss://stream.data.alpaca.markets/v2/iex`, limited to 30 symbols ([FAQ](https://docs.alpaca.markets/us/docs/market-data-faq), [plans](https://docs.alpaca.markets/us/docs/about-market-data-api)).
- **Use SIP for history.** In Alpaca's own example, one day of AAPL is 51.9 million shares on SIP and 0.9 million on IEX. An IEX-only volume profile is not usable.
- **Last 15 minutes:** fill the gap between the newest SIP bar and now from IEX bars and the IEX stream. Volume in that window is understated; accept that.
- **Checked** (docs, 2026-12-08): timeframes are `[1-59]Min`, `[1-23]Hour`, `1Day`, `1Week`, `[1,2,3,4,6,12]Month`. `start` and `end` are RFC 3339 and both inclusive. `limit` defaults to 1,000, maximum 10,000. The single-symbol response is `{"bars": [...], "symbol", "next_page_token"}` with bar keys `t, o, h, l, c, v, n, vw`; intervals with no trades have no bar. A daily bar's `t` is midnight New York time. Free plan: 200 requests a minute, history since 2016 ([bars](https://docs.alpaca.markets/us/reference/stockbarsingle-1), [FAQ](https://docs.alpaca.markets/docs/market-data-faq)).
- **Checked** (docs): symbol search uses `GET /v2/assets?status=active&asset_class=us_equity` on the trading host (`paper-api.alpaca.markets` or `api.alpaca.markets`) with the same two headers.
- **Checked** (docs): the stream sends JSON arrays: `[{"T":"success","msg":"connected"}]`, then after `{"action":"auth","key","secret"}` `[{"T":"success","msg":"authenticated"}]`. Subscribe with `{"action":"subscribe","trades":["AAPL"]}`. Trades are `{"T":"t","S","p","s","t",...}`. Errors are `{"T":"error","code","msg"}`: 402 auth failed, 405 symbol limit, 406 connection limit, 409 insufficient subscription. The free plan allows one connection ([streaming](https://docs.alpaca.markets/docs/streaming-market-data)).
- **Checked** (live API with paper keys, 2026-12-08): bad keys get 401 (an HTML page on the data host, `{"message": "unauthorized."}` on the trading host). A SIP query ending inside the last 15 minutes gets 403 `{"message": "subscription does not permit querying recent SIP data"}`. An unknown symbol gets 200 with an empty `bars` list, so the provider checks the symbol against the asset list. Paper keys work on `paper-api` only (401 on `api`). History starts 2016-01-04. A SIP `1Day` query ending at the cut-off includes today's partial bar. `1Week` bars start on Monday (midnight New York). Intraday pages are cut at about 10,000 underlying minutes, so a `1Hour` page holds about 190 bars however high `limit` is. A second stream connection gets `[{"T":"error","code":406,"msg":"connection limit exceeded"}]`. Trades carry nanosecond times and condition codes such as `"I"` (odd lot); IEX trades on AAPL arrive every few seconds.
- **As built:** the provider moves daily bars to 00:00 UTC of their New York date. The bar that holds the 15-minute SIP cut-off, and anything newer, is built in the provider from SIP minutes before the cut-off and IEX minutes after it. This is the one place a provider combines bars. Live bars apply every IEX trade, odd lots included, to that stitched bar. All streamed symbols share one WebSocket, kept open 30 s after the last one leaves so a timeframe or symbol switch reuses it; a 406 is retried. Intraday ranges are fetched in 10-day chunks side by side, within 190 requests a minute. 1w is built from 1d in the service, because Alpaca's week boundary is not documented. `.env` is read at startup by `backend/core/settings.py`, outside `providers/`; every keyed provider needs it.

### OANDA

- **Checked:** the demo environment is `https://api-fxpractice.oanda.com`, with streaming at `https://stream-fxpractice.oanda.com`. Requests carry `Authorization: Bearer <token>` ([guide](https://developer.oanda.com/rest-live-v20/development-guide)).
- **Checked:** candles are `GET /v3/instruments/{instrument}/candles` with `price` (M, B or A; default M), `granularity` (S5 up to M) and `count` (default 500, maximum 5,000). Do not send `count` when both `from` and `to` are given ([endpoint](https://developer.oanda.com/rest-live-v20/instrument-ep)).
- **Checked:** candle volume is OANDA's own tick count, so `volume_kind` is `tick`.
- **Checked** (docs, 2026-12-10): each candle has `time`, `volume` (integer, number of prices), `complete` and a `mid` object with string prices `o`, `h`, `l`, `c`. `Accept-Datetime-Format: UNIX` gives times as epoch-second strings. Daily candles align to `dailyAlignment` (default 17) in `alignmentTimezone` (default America/New_York); times come back in UTC. Errors are JSON with `errorMessage`; a bad token gets 401. Limits: 120 requests a second, 20 streams per IP, 2 new connections a second ([guide](https://developer.oanda.com/rest-live-v20/development-guide/), [candles and pricing](https://developer.oanda.com/rest-live-v20/pricing-ep/), [candle fields](https://developer.oanda.com/rest-live-v20/instrument-df/)).
- **Checked** (docs): the pair list is `GET /v3/accounts/{accountID}/instruments` (`name` like `EUR_USD`, `type` CURRENCY, METAL or CFD, `displayPrecision`), and the account ID comes from `GET /v3/accounts`. The price stream is `GET /v3/accounts/{accountID}/pricing/stream?instruments=EUR_USD` on the stream host: one JSON object per line, `PRICE` (with `bids` and `asks`, each `[{price, liquidity}]`) at most four a second per instrument, and `HEARTBEAT` every 5 seconds ([account](https://developer.oanda.com/rest-live-v20/account-ep/)).
- **Environment:** read `OANDA_ENV` (`practice` or `live`) to pick the host. Default to `practice`.
- **As built (2026-12-10), checked against the live API with a practice token the same day:**
  - Read-only: the provider only sends GETs, to the four paths above (a test checks it). The account is used for its ID only.
  - Native 1m, 5m, 15m, 1h, 1d; the service builds 4h (UTC hours), 1w and 1mo. Mid candles, tick volume, currency pairs only.
  - Daily candles keep OANDA's 17:00 New York alignment and are labelled with the trading day they end on, at 00:00 UTC (Sunday 17:00 opens Monday's bar), as TradingView shows FX days.
  - Ranges are fetched with `from` and `to` (no `count`) in windows of 4,000 candles, side by side, at most 50 requests a second. The newest window sends `from` and `count` instead, because OANDA refuses a `to` in the future.
  - Live: stream mid prices move the current bar (+1 volume per price); every 10 seconds it is replaced by OANDA's candle (keeping the newer streamed close and the wider range). Reconnects after a drop; gives up after four failed connections in a row.
  - **Checked live (2026-12-10):** a `to` in the future gets 400 "Invalid value specified for 'to'. Time is in the future"; `to` is exclusive; no candles while the market is closed (last H1 Friday 21:00 UTC, next Sunday 22:00 UTC in winter); the practice account lists 68 currency pairs; daily history reaches back to 2002; times follow the UNIX header in candles and the stream; the stream sent about one price a second on EUR/USD at a quiet hour. Every timeframe loads 1,000 bars in under half a second.

### Schwab

- **Library:** use [schwab-py](https://schwab-py.readthedocs.io/en/latest/client.html), which handles the OAuth login and token refresh.
- **Checked:** price history covers stocks and ETFs only. It has no options, futures, FX or crypto.
- **Checked:** per-minute history currently reaches back about 48 days. Daily history goes back years.
- **Checked:** the access token lasts 30 minutes and refreshes automatically. The refresh token lasts 7 days and cannot be extended; after that the user must log in through the browser again.
- **Checked:** the owner's app uses callback URL `https://127.0.0.1:8182` and has both the "Accounts and Trading Production" and "Market Data Production" products. The app works only once its status is "Ready for Use" ([setup](https://schwab-py.readthedocs.io/en/stable/getting-started.html)).
- **Login flow:** provide `make schwab-login`, which runs schwab-py's browser login and writes the token file to the path in `SCHWAB_TOKEN_PATH`. When the refresh token has expired, raise `ProviderAuthError` so the UI shows "run `make schwab-login`".
- **Never call a trading or account endpoint.** The app's credentials can trade; this code must only read market data.
- **Unverified:** schwab-py has one price-history helper per frequency (every minute, five minutes, fifteen minutes, thirty minutes, day, week) and a streaming client with a chart-equity subscription for minute bars. Confirm names, the request limit (reported as 120 per minute) and whether history is split-adjusted.
- **Native timeframes:** 1m, 5m, 15m, 1d, 1w. The service builds 1h and 4h.

### FOREX.com

- **Checked:** the REST API base is `https://ciapi.cityindex.com/TradingAPI`. `POST /session` with `UserName`, `Password` and `AppKey` returns a session ID; later requests send `Session` and `UserName` headers ([spec](https://apis.io/apis/forex-com/forex-com-session-api/)).
- **Checked:** the pricing API offers tick history and OHLC bar history per `marketId`, and live prices stream over Lightstreamer ([spec](https://apis.io/apis/forex-com/forex-com-pricing-api/), [API page](https://forex.com/en-us/premium-trader-tools/api-trading)).
- **Unverified:** the bar-history path and its parameters, the market search endpoint that maps `EUR/USD` to a `marketId`, and the Lightstreamer adapter and item names. Read FOREX.com's documentation portal once the owner has access.
- **Credentials:** the owner has asked for a demo API login. Prefer it; a live login in `.env` is a real password.
- **Streaming:** Lightstreamer is the hard part. Use the official Lightstreamer Python client. If it is not working after a reasonable effort, ship this provider with polling and say so in the README.
- **Volume:** tick volume, the same as OANDA.

## Public repo rules

The repo is public from the first commit, so secrets and market data must never enter it. These rules are fixed.

**Secrets**

- `.gitignore` excludes `.env`, token files and any cache directory before the first commit that adds code.
- `.env.example` lists every variable name with empty values: `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`, `OANDA_API_TOKEN`, `OANDA_ENV`, `OANDA_ACCOUNT_ID` (optional; the first account the token lists otherwise), `SCHWAB_APP_KEY`, `SCHWAB_APP_SECRET`, `SCHWAB_CALLBACK_URL`, `SCHWAB_TOKEN_PATH`, `FOREXCOM_USERNAME`, `FOREXCOM_PASSWORD`, `FOREXCOM_APP_KEY`.
- Never log a secret, a token or a full request header. Never paste one into a test, a commit message or an issue.
- If a secret is ever committed, stop and tell the owner. It must be revoked, not just deleted.

**Market data**

- Commit no real price data: no cached bars, no downloaded CSVs, no recorded API responses. Exchanges and brokers restrict redistribution.
- No screenshot of real prices either: each provider's terms rule it out without written consent (checked 2026-12-15, ADR 0011). Screenshots use the fake provider.
- Test fixtures use the provider's real response shape with made-up numbers.

**Licences and attribution**

- Lightweight Charts is Apache 2.0 and requires attribution with a link to TradingView. Keep its `attributionLogo` option on, and add a `NOTICE` file with the attribution text from the library's README.
  - **Checked** (library README and typings, v5.3.0, 2026-12-09): the licence asks for the attribution notice from `NOTICE` plus a link to https://www.tradingview.com/ on a page available to users. The logo on the chart is one way to meet the link requirement; "if you already fulfill this requirement then you can disable this attribution logo". The owner would like the logo gone. When that is done, add a visible "Charts: TradingView Lightweight Charts™" link in the app (toolbar or an About line) in the same change, and keep `NOTICE`.
- Do not use TradingView's Advanced Charts library. It is proprietary and not offered for personal projects.
- Our own code: AGPL-3.0-only (owner, 2026-12-11), with a section 7(b) term in `NOTICE` requiring credit to the author. Dependencies keep their own licences; they must stay AGPL-compatible (MIT, BSD, Apache 2.0, MPL 2.0 are). No outside contributions are taken for now, so the owner stays the sole copyright holder; a contributor agreement would be needed before accepting any.
- Add only dependencies with permissive licences (MIT, BSD, Apache 2.0).
- Do not name the app or repo after TradingView, Schwab or any other provider.

**README must include** (kept short, owner 2026-12-11; feature detail, provider setup steps and "Provider notes" live in `docs/guide.md`)

- What the app is, with screenshots (BTC/USD daily first, then stocks, drawings and the indicator list; demo prices)
- A quick start that works with zero keys (Coinbase only)
- Which keys each provider needs, linking to the guide's setup steps
- A statement that the project is not affiliated with any provider, that each user brings their own keys and follows each provider's terms, and that nothing in it is financial advice

**Things this repo will not contain**

- Order placement, in any form
- Workarounds for regional blocks, such as Binance.com's block on US users

## Milestones

Eleven milestones, built in order; each ends with passing tests, an updated README and one or more commits.

| # | Milestone | Done when | Needs from owner |
| --- | --- | --- | --- |
| 0 | Repo skeleton: structure, `.gitignore`, `.env.example`, `LICENSE`, `NOTICE`, README stub, Makefile, this brief as `PLAN.md` | A fresh clone runs an empty page and a health endpoint with `make dev` | Repo created |
| 1 | Coinbase to chart: core models, provider protocol, registry, Coinbase provider, bars endpoint, candles, symbol search, timeframe buttons, log toggle, history paging | BTC/USD renders with real data on all seven timeframes and scrolls back at least a year on 1d | Nothing |
| 2 | Indicators: LSMA, SMMA, Ichimoku with settings | Values match hand-computed fixtures in unit tests; the owner confirms they look right against a reference chart | Nothing |
| 3 | Drawings: trend line, horizontal line, box | Drawings survive reload, zoom, a timeframe change and the log toggle | Nothing |
| 4 | FRVP: profile service, endpoint and drawing tool | Picking a range shows histogram, POC, VAH and VAL; the math has unit tests; it draws correctly on the log scale | Nothing |
| 5 | Live updates: stream endpoint, Coinbase stream | The last candle and indicator tails update without a refresh; a new candle appears at the timeframe boundary | Nothing |
| 6 | Alpaca: provider, split-adjusted bars, SIP and IEX stitching | AAPL works with no change outside `providers/`, `registry.py` and config | Alpaca keys |
| 7 | OANDA: provider and stream | EUR/USD works; the FRVP shows the "tick volume" tag | OANDA demo token |
| 8 | Schwab: provider, `make schwab-login`, expired-login handling | Changing `equity = "schwab"` in config switches stocks to Schwab; an expired login shows a clear prompt | Schwab app "Ready for Use" |
| 9 | FOREX.com: provider, with stream or polling | Changing `fx = "forexcom"` in config switches FX | AppKey and demo login |
| 10 | After version 1: crypto volume summed across US-accessible exchanges through CCXT, with a toggle | The FRVP can switch between Coinbase-only and aggregated volume | Owner's go-ahead |

**Milestone 6 tests the architecture.** If adding Alpaca needs a change to the frontend, the API routes or the services, the abstraction is wrong. Fix the interface then, before adding more providers.

**Pause for the owner's review** after milestones 1, 4 and 6. Otherwise continue to the next milestone.

**Paused after milestone 6 (owner, 2026-12-08).** Build F1 to F5 under "Owner's additions" first, in that order, with a pause for the owner's review after each one. Milestones 7 to 10 resume after F5 or when the owner says so.

**Milestones 8 (Schwab) and 9 (FOREX.com) skipped (owner, 2026-12-10):** Alpaca and OANDA cover what the owner needs. Their sections stay as notes in case that changes.

**When credentials are missing,** build the provider against made-up fixtures, mark it "untested against the live API" in the README, and move on.

## Owner's additions (2026-12-08)

Features the owner asked for after milestone 6. They come before milestones 7 to 10. Build order: F1 (done), F7 (done), F2 (done), F6 (done), F3 (done), F4 (done), F5 (done), F8 (done), F9 (done), F10 (done), F11 (done), then F12 and F13 (2026-12-11), then F14, then F15. Feature 5 comes last by the owner's choice, but features 3 and 4 keep all saved state behind one storage module so feature 5 only changes where that module writes.

### F1. Log scale: audit and make it correct

The owner: "the log scale doesn't work well with the indicators and drawings. In TradingView it felt different. I just need it to be correct." Nothing specific is known to be wrong yet, so this starts as an audit.

- **Get a reference first.** Ask the owner for one TradingView screenshot in log scale (BTC/USD 1d with indicators, one trend line and one volume profile), and take the same view in this app. List every visible difference before changing code.
- **What to check, each against TradingView:**
  - Indicator lines: values are computed in price space and plotted through the price scale; they must sit on the same prices as TradingView's in both modes.
  - Ichimoku cloud: the fill between the spans, in log mode.
  - Autoscale: which series count toward the visible price range (candles only, or indicator lines too) and what happens to the range on the toggle.
  - Trend lines: TradingView draws a trend line straight on screen in whichever mode is active, through the same two anchors, so toggling changes the prices it passes through. Confirm that, and that hit-testing and handles follow it.
  - Boxes and horizontal lines: corners and price stay on their prices.
  - Volume profile: whether rows are equal in price (thinner at the top in log mode) or equal on screen, and which TradingView does.
  - Labels: price-axis labels for horizontal lines, the crosshair price.
- **Done when:** the side-by-side comparison shows no unexplained difference, every fix has a test where the logic is testable (coordinate conversion, hit-testing), and README states the log-scale behaviour of each drawing.
- **Audit, 2026-12-09.** Compared this app with TradingView's public COINBASE:BTCUSD chart (anonymous, so axis and candles only; drawings and indicators there need a sign-in).
  - **Checked** (library source, v5.3.0): Lightweight Charts' log mode is `log10(price + 0.0001)`, a true logarithm for any real price. Indicator lines, the cloud, every drawing and every volume-profile row are placed through that scale, and in the browser the trend-line ends, box corners, horizontal line and clicked points all landed on their prices in both modes.
  - **Found and fixed in the view: a bad print.** Coinbase's BTC/USD daily bar for 2017-04-15 has a low of 0.06 (open 1,173, close 1,179). TradingView does not show it. Here it stretched the log axis from 0.02 to 8,000,000 and squashed the chart into the top third whenever it was in view. The first fix cut such wicks in the backend; the owner rejected changing prices (design rule 8), so it was removed. Now only the axis fit ignores a wick more than 10 times beyond the bar's open and close (`frontend/src/chart/autoscale.ts`); the wick is still drawn and the data is untouched.
  - **Known and left as the provider sends it:** Alpaca's NVDA daily bar for 2024-06-10, the first day after the 10-for-1 split, has a high of 195.95 against a close of 121.79; Alpaca's own hourly and minute bars show no such trade. It is 1.6 times the body, under the axis-fit threshold, so it shows as a long wick.
  - **Found and fixed: number format.** TradingView shows `104,250.00`; this app showed `104250.00`. One formatter now serves the axis, crosshair, legend and line labels.
  - **Same as TradingView, left alone:** log-mode axis labels are uneven values (TradingView: 72,000 / 34,000 / 24,000 / 17,000; here 70,000 / 32,500 / 14,500). The library chooses tick positions and has no option for it. The last-price label covers the tick label under it in both apps.
  - **Checked against the owner's TradingView screenshots** (2026-12-09, BTCUSDT 1D, in `docs/Real TradingView Screenshots/`, not committed): volume-profile rows are equal in price, so in log mode they are thinner towards the top, the same as here. Boxes and horizontal lines keep their prices in both modes, the same as here. Log-mode axis labels are uneven there too (150,000 / 135,000 / 123,000 / 111,000 / 99,000 / 91,000).
  - **Still not verified:** that a trend line stays straight on screen with fixed ends when the scale is toggled, which is what this app does. The screenshots have no trend line.

### F2. Editable drawings

Today a drawing can be selected, adjusted by its handles and deleted; nothing else. Add, for every drawing type unless noted:

| Feature | Detail |
| --- | --- |
| Move as a whole | Drag the body (not a handle) to move the drawing, keeping its shape: both anchors shift by the same number of bars and the same price change (the same ratio for a drawing linked to the log scale). |
| Style | Colour, line width and line style (solid, dashed, dotted), like the indicator lines. Boxes also get a fill colour and opacity. The volume profile keeps its own colours but gets the same dialog for rows and value area. |
| Hide / show | A hidden drawing is not drawn and cannot be clicked, so it is reached from the drawing list below. |
| Lock | A locked drawing can be selected and its settings opened, but not moved, resized or deleted until unlocked. A selected locked drawing shows no handles and no lock mark (owner, 2026-12-10). |
| Extend | Trend lines extend left, right or both (ray and infinite line). Horizontal lines already span the chart; also allow a horizontal ray from its anchor time. |
| Scale link | Each drawing chooses "follow chart" (default, TradingView's behaviour: straight on screen in either mode), "log" or "linear". A drawing linked to log is straight in log space, so in linear mode a trend line is drawn as a curve through the same anchors, and the reverse for one linked to linear. Extensions are computed in the linked space. |

- **How to reach it:** selecting a drawing shows a small floating bar near it (colour, width, style, extend, lock, hide, settings, delete, as on TradingView); its settings button (a gear) opens the full settings dialog. Double-click does nothing (owner, 2026-12-10; it used to open the dialog). New drawings take the last style used for that tool.
- **Toolbar on the left, as on TradingView** (owner, 2026-12-09): the drawing tools stay in the vertical bar on the left edge, icons only. Below the tools, three actions for the current symbol's drawings:
  - **Hide all / show all:** one toggle. It hides every drawing without changing each drawing's own hidden setting, so "show all" brings back exactly what was visible before. The state is remembered.
  - **Delete all:** removes every drawing on the current symbol, after a confirmation that says how many. Locked drawings are kept; that is what the lock is for.
  - These act on drawings only, not on indicators.
- **Drawing list:** the right panel (F3) lists the current symbol's drawings with show/hide, lock and delete, so hidden drawings can be found again.
- **Storage:** each drawing gains `style`, `hidden`, `locked`, `extend` and `scale`. Drawings saved before F2 load with defaults.
- **Colours and themes:** a drawing or indicator line whose colour the owner has not chosen stores no colour and takes the theme's default (F6). Only an explicit choice is saved, and it survives a theme switch.
- **Seen in the owner's own chart (`docs/BTCUSD2.09.png`, not committed) but not in F2; ask before building:** a price label at the end of a line, such as "(48451.85)"; text notes on the chart ("Support", "Major Support"); an arrow; a parallel channel (two parallel trend lines with a dotted midline).
- **Done when:** each row of the table works on all drawing types it applies to; move, extend and the scale link have unit tests of their geometry; everything survives reload, zoom, timeframe changes and the log toggle.
- **As built (2026-12-10):**
  - Storage fields: `style` (`color`, `width`, `line`, `fill`, `fillOpacity`; only what the owner chose), `hidden`, `locked`, `scale` (`log` or `linear`; missing = follow chart), `extend` (trend lines `left`/`right`/`both`; horizontal lines `right` = ray). Horizontal lines now store the `time` they were placed at, which a ray starts from; one drawn before F2 gets the time in the middle of the screen when it becomes a ray. Bad values fall back to the default on load.
  - Scale link is offered on trend lines only: on boxes, horizontal lines and volume profiles it changes nothing visible. It also sets the space a move uses.
  - **Scale link removed (owner, 2026-12-10):** every drawing follows the chart, always; no setting. A saved `scale` field is dropped on load, so a line once linked to log or linear is drawn straight on screen. A move uses the chart's current mode (ratio in log, difference in linear). The curve code and its tests are gone.
  - Move: anchors shift by whole bars (snapping a finer-timeframe anchor to its bar only when the move changes time) and by a ratio (log) or difference (linear). A volume profile moves in time only and keeps its last bar in range across a market closure.
  - The floating bar sits at the top centre of the chart rather than next to the drawing, so it does not jump while the chart scrolls; TradingView also shows it above the chart.
  - Until F3's right panel exists, the drawing list is a pop-over from the left toolbar.
  - **Show on (owner, 2026-12-10):** each drawing's settings have "Show on": log and linear scale (default), log scale only, or linear scale only. Stored as `showOn: 'log' | 'linear'`, missing = both. On the other scale it is not drawn and cannot be clicked, like a hidden one; toggling log deselects it. The drawing list marks it "(log only)" / "(linear only)".
  - Hide all is per symbol (owner, 2026-12-10; it was one switch for every symbol). Picking a drawing tool turns it off, so a new drawing is never invisible.
  - Delete all moved from the left toolbar to the top right of the drawing list, as a small button (owner, 2026-12-10), so it takes two clicks plus the confirmation. It only ever touched the current symbol's drawings.
  - Delete all asks in a dialog, Cancel focused.
  - Volume profile option "Dates on the time axis" (owner, 2026-12-10), off by default, saved as `dates: true`: labels the first and last bar on the time axis in the crosshair label's muted grey (owner: blue was too loud). No vertical lines.
  - Code: `frontend/src/drawings/trend.ts` (path, extension, scale link), `move.ts`, `style.ts`; `frontend/src/ui/drawing-bar.ts`, `drawing-dialog.ts`, `drawing-list.ts`, `icons.ts` (own simple line icons, not TradingView's), `controls.ts`.
  - **The set of drawings, tested without a browser (2026-12-15):** `frontend/src/drawings/set.ts` (`DrawingSet`) holds the drawings of the symbol on screen, the selection and "hide all", and does every save; it has no DOM and no chart, and `set.test.ts` tests its rules (22 tests): a locked drawing is not deleted and does not move, "delete all" keeps the locked ones, a drawing that is hidden, under "hide all" or set to the other scale cannot be selected and loses its selection, a drag is saved only when it ends, a placed drawing is saved and selected. `layer.ts` keeps the tool, the mouse and keys, and the painting, and keeps its public methods, so `main.ts` and the UI did not change. The mouse stays untested on the owner's choice (the full move of press, move, release and key into a tested object was offered and not taken). No behaviour changed.

### F3. Symbol list panel, with per-symbol indicators

- **Panel:** a collapsible panel on the right edge, open or closed state remembered. It holds one list of symbols (asset class and symbol), in the owner's order.
- **List actions:** add the current symbol with one click, add by search, remove, reorder by dragging, click a row to load it. A symbol from a disabled asset class stays in the list, greyed out.
- **Per symbol:** each symbol keeps its own drawings (as today) and its own indicator set with settings (today indicators are global). It also remembers its last timeframe.
- **New symbols:** a symbol with no saved indicators starts with none. ("Save as default" was built, then removed on 2026-12-11 at the owner's request as over-engineered; a saved layout is to come later.)
- **Not included:** live prices or daily change in the list rows. That needs quotes for every listed symbol and would hit Alpaca's 30-symbol stream limit; ask before adding it.
- **Done when:** a list of symbols across asset classes loads each one with its own drawings, indicators and timeframe, and survives reload.
- **As built (2026-12-10):**
  - All saved state now goes through `frontend/src/storage.ts` (`load`, `save`, `forget`, and `loadText`/`saveText` for the theme, which `index.html` reads before the scripts). F5 changes only that module. Reads never throw.
  - List: `monkcharts.symbols`, `[{assetClass, symbol}]`, no duplicates (`frontend/src/watchlist.ts`); panel state `monkcharts.panelOpen`, open by default. UI in `frontend/src/ui/symbol-panel.ts`: header with "+" (disabled when the current symbol is listed), an asset-class select and search box that add without opening, rows with the asset class, × on hover, HTML drag and drop, the current symbol outlined. An empty list shows a hint.
  - **Quotes and flags (owner, 2026-12-11):** columns Symbol, Last, Chg, Chg% replace the asset-class label. `GET /api/quotes?items=asset_class:symbol&...` (at most 50) answers from the two newest daily bars through the bars service, so the change is since the previous daily close as the chart's daily bars define it; a failing symbol gets its own `error`. The panel polls every 5 s (stocks every 15 s, for Alpaca's 200 requests a minute) while it is open and the page is visible. The 15 s is set per asset class in `frontend/src/ui/quote-poller.ts`, because the frontend never knows the provider: it is the one number that follows a provider's quota without being in the provider, a known exception to design rule 3, to be looked at again when another stock provider is configured. A flag per row (`flagged: true` on the entry), a dim outline when off and filled red when on. The panel is 340 px wide.
  - Indicators: `monkcharts.indicators.{assetClass}.{symbol}`; any change saves the symbol's own set, an empty one too. Old `monkcharts.indicators.default` and `monkcharts.indicators` keys are no longer read (left in storage, not deleted).
  - Timeframe per symbol: `timeframes` in `monkcharts.view`, keyed `assetClass:symbol`. Opening a symbol with none keeps the current timeframe.
  - The indicator set switches before the bars are fetched, because it decides how much history to load.
  - **Older bars after a switch (2026-12-13):** a request for older bars sent while another symbol or timeframe was loading could answer after the new chart was drawn, and its bars were put in front of the new chart's. An answer now counts only if the chart it was asked for is still the one on screen.
  - **One owner for the bars on screen (2026-12-13):** `frontend/src/chart/shown-bars.ts` (`ShownBars`) decides which bars are on screen: the first load, the newest bars merged into kept ones, older pages, live updates, and the bars kept for the list. It has no DOM and is handed the backend's fetch and stream, so its tests run in Node with a made-up backend (`shown-bars.test.ts`). `chart.ts` only draws what it reports (`chart`, `bars`, `bar`). One rule: an answer or a live bar changes the screen only while the chart it was asked for is on screen. `show` resolves to `undefined` when a later load took over, so `main.ts` keeps no load counter.
  - **Newest bars not fetched (2026-12-13):** when the fetch of the newest bars fails (after kept bars were drawn), `ShownBars` tells `onStale`, `main.ts` shows the reason and "Recent bars may be missing. Trying again in 5s." (for example "Alpaca is unreachable: ConnectError. Recent bars may be missing. Trying again in 5s."; wording by the owner, 2026-12-14), and the fetch is tried again every 5 s for as long as that chart is on screen. The message goes when it works. Before, the kept bars stayed and nothing said so.
  - **One message for the chart on screen (2026-12-14):** `chart.onContext` gives the indicators and the drawings the same `ChartContext` (asset class, symbol, bars, step, timeframe, session, price decimals), so each layer always has a symbol together with its bars. Before, the indicators were told the next symbol before its bars were loaded, to say how much history to load; a failed load then had to put the old symbol back and send the bars again (`chart.resend()`), and the old chart had to be frozen during the load. Now `main.ts` reads the warm-up of the symbol being opened from its saved indicators (`warmupOf(loadInstances(...))`) and passes the bar count to `chart.show(key, minBars)`. While a chart loads, the last one stays on screen with its own indicators and its live updates; when the load fails nothing has to be put back but the view and the toolbar. This also ends the wasted request for older bars of the chart being left. One small change: an indicator added before any chart has loaded (the first load failed) is not saved.
  - **The view holds only charts that loaded (2026-12-14):** `frontend/src/view.ts` has the view's saved form (its checks, and 1m read as 5m), `symbolOf`, `openingOf`, `openingFor`, `barsKeyOf` and `opened`; `view.test.ts` tests it without a browser (19 tests). A click makes an `Opening` (symbol, timeframe, extended hours); `main.ts` loads it, and the view takes it up and is saved only once its bars are on screen. So the saved view is always a chart that loaded: a timeframe clicked and reloaded before its bars arrive is not remembered (the owner's choice). `main.ts` keeps `target`, what the toolbar shows and the next click builds on; a failed load sets it back to the view. Before, a click wrote into the view first and a failed load copied four fields back from `shown`; log scale or countdown switched during a load saved a chart that had not loaded. The bars kept for the list and the bars opened both come from `barsKeyOf(openingFor(...))`, so they cannot differ. Crypto and FX bars are always asked for as `extended` (they are the same either way), so the stocks' EXT toggle no longer makes the kept bars of the other asset classes load again; daily stock bars are left alone, since which timeframes have sessions is the backend's rule (`backend/services/session.py`).
  - **Zoom after a reload (2026-12-13):** about 1 reload in 5 opened at about 141 bars instead of 200 when the bars arrived before the first frame. The chart was made before the symbol list, so it measured its place 355 px too wide, the opening range was turned into a bar width for that size, and the library keeps the bar width when the size is corrected. `main.ts` now makes the symbol list before the chart.
  - **A load that fails (2026-12-12):** the last chart stays on screen, so the indicators, the toolbar (asset class, timeframe, EXT) and the saved view go back to it, and its live updates go on. Before this the failed symbol's indicator set stayed in place over the old candles, and the old chart stopped updating.
  - The drawing list stays a pop-over from the left toolbar; moving it into the panel is left for the owner to ask.
  - The asset-class select and search box in the panel were removed (owner, 2026-12-10): "+" is the only way to add, so a symbol is added by opening it first.

### F4. Notes per symbol

- A notes area in the right panel for the current symbol: plain text, saved as you type, with the time of the last edit. A symbol with notes shows a small mark in the list.
- Notes are per symbol, not per timeframe or per drawing.
- **Done when:** notes save and come back after reload and after switching symbols.
- **As built (2026-12-10):**
  - `monkcharts.notes`: `{"assetClass:symbol": {text, edited}}`, one object so the list can mark noted symbols; `edited` is epoch ms. Blank text removes the entry. Code in `frontend/src/notes.ts`, UI at the bottom of `frontend/src/ui/symbol-panel.ts`.
  - Saved on every keystroke (localStorage is cheap; F5's backend store will batch writes). The edit time is shown in local time, "Edited 10 Dec 2026, 19:05".
  - The mark is a small grey dot after the symbol. The text box can be resized by its corner; the size is not remembered.
  - Full page (owner, 2026-12-10): an expand button in the notes header moves the same notes section into a modal dialog (900 px wide, nearly full height) and back, so text, cursor and scroll carry over. Esc or the button closes it.
  - Markdown (owner chose the library, 2026-12-10): `marked` 18.3.0 renders (GitHub flavour, single newlines are line breaks) and `DOMPurify` 3.5.0 sanitises, pinned exact, about 50 KB together (`frontend/src/ui/markdown.ts`). The text stays plain; an eye/pencil button in the notes header switches between the text box and the rendered preview, remembered in `monkcharts.notesMode`. Double-click on the preview edits. Links open in a new tab. Images and `<style>` are removed, so a note never loads anything from the web.

### F5. Keep all analyses between runs

- **Today:** drawings, indicator settings and the last view live in the browser's `localStorage`. That already survives stopping and starting the server, but it is tied to one browser and one address (port 5173 and 5174 are separate stores), and clearing browser data deletes it.
- **Change:** the backend stores everything in one JSON file, `data/workspace.json` by default (`data/` is already in `.gitignore`; it holds the owner's own analyses, never market data or secrets). The frontend reads it at start and saves changes after a short pause.
  - Endpoints: `GET /api/workspace` and `PUT /api/workspace`, or one entry per symbol if the file grows; decide when building.
  - The file has a `version` number for future changes to its shape.
  - Writes are atomic (write a temporary file, then rename), and the previous version is kept as `workspace.json.bak`.
  - On first run, anything already in `localStorage` is moved into the file.
  - Export and import buttons download and upload the whole file, for backups and moving machines.
- **Two tabs:** the last save wins. Say so in the README; do not build merging.
- **Done when:** stopping the server, restarting it and opening the app in a different browser shows the same symbol list, drawings, indicators and notes; README says where the file is and how to back it up.
- **As built (2026-12-10):** a JSON file, not SQLite (owner's choice).
  - Backend `backend/services/workspace.py`: `{"version": 1, "entries": {key: value}}`, keys are the frontend's `monkcharts.*` storage keys. Temp file + fsync + rename; the previous file copied to `.bak` first. An unreadable or newer-version file is never written over; every call fails with a message naming the `.bak`. A lock serialises writes.
  - Endpoints: `GET /api/workspace` (whole file), `PATCH /api/workspace` `{"entries": {key: value or null}}` (per-key changes, null removes), `PUT /api/workspace` (import a whole file), `GET /api/workspace/export` (download). Without a configured file (`create_app(registry)`, tests, demos) they answer 503 and the frontend stays in localStorage.
  - Path: `MONKCHARTS_WORKSPACE`, else `[workspace] path` in `config.toml`, else `data/workspace.json`, relative to the repo root.
  - Frontend `storage.ts` keeps the same synchronous API: a top-level await reads the file once before any module loads state, reads come from memory, changes go out per key after 400 ms (retried every 5 s on failure; until 2026-12-13 the retry ran every 400 ms by mistake, flushed with keepalive when the tab is hidden or closed). Every write is mirrored to localStorage; the theme must be, for the first paint. It reaches the backend only through `api/client.ts`. When the backend has a file that cannot be read at the start (unreadable file, backend down), the page says so in a dialog with the backend's message, which names the `.bak`, and in the Workspace menu's tooltip: that session shows the browser's copy, its changes stay in the browser, and they are not added to the file later. Only a 503 (no file set up) is the quiet browser-only mode.
  - **Tested without a browser (2026-12-14):** `storage.ts` holds its state in one class, `SavedWork`, built from the backend calls and the browser's store; the functions the app imports (`load`, `save`, `forget` and the rest) are the app's one `SavedWork` with the real calls and `localStorage`, so no caller changed. `storage.test.ts` runs it with a made-up backend and store and vitest's clock (16 new tests): changes of a short while go out in one request, the last save of a key wins, a failed save is tried again after 5 s with what changed meanwhile, a file that could not be read is never written, a leaving page sends at once, the first start moves the browser's keys in once, settings stay out of the workspace and its export, and an import drops changes still waiting. The timer is not handed in: the tests use vitest's clock, as `shown-bars.test.ts` does.
  - **Unchanged values are not sent (2026-12-14):** `save` and `saveText` do not send a value equal to the one already held (compared as JSON); the browser copy is still written. Before, every page load sent one request with the view, the panel state and the notes mode as they already were. A value whose save failed is still waiting, so it is still sent. 3 tests.
  - Moving old state in: the first time a browser starts with the file (no `monkcharts-synced` mark in its localStorage), its `monkcharts.*` keys that the file lacks are added; the file wins on keys both have. Per browser, so opening a fresh browser first does not block the old one's state.
  - Renamed from chartdesk (owner, 2026-12-16; other products had that name): keys, the `MONKCHARTS_*` variables and the address changed with it. Keys saved as `chartdesk.*` are read as `monkcharts.*`, in `workspace.json`, `user.json` and an imported export (`current_key` in `backend/services/workspace.py`, `checkWorkspaceFile` in `frontend/src/storage.ts`); the file gets the new keys at its next save, and the old one stays as the `.bak`. The old `CHARTDESK_*` variables and `chartdesk.localhost` are not read or answered. A browser's own `chartdesk.*` copies are left where they are.
  - Import checks the file before asking. Errors clear after 6 s.
  - Toolbar "Workspace" menu: Export… (a download built in the browser, works in both modes) and Import… (asks first, then reloads); its tooltip says where saves go.

### F7. Timeframe set

The owner wants exactly these chart intervals: **5m, 15m, 1h, 4h, D, W, M** (2026-12-09).

- **Remove 1m from the toolbar.** The backend keeps 1m bars: the volume profile is built from them.
- **Labels:** the daily, weekly and monthly buttons read D, W and M.
- **Add monthly.** No provider is asked for monthly bars; the bars service builds them from daily bars by calendar month in UTC, the way it builds weekly from daily.
  - A month is not a fixed number of seconds. `Timeframe.seconds`, the bucket function, the cache's "closed bar" test and the live stream's bucket test all assume one today, and so do the frontend's steps past the last bar (drawing anchors in the future, the Ichimoku projection). Each needs a calendar-aware version for monthly.
  - Time axis and crosshair: a monthly bar is labelled with its month and year.
  - This changes `Timeframe` in `core/models.py`, which every provider imports. Providers keep their native lists; none gains monthly.
- **Saved views:** a saved timeframe of 1m falls back to 5m.
- **Done when:** the toolbar shows the seven intervals; monthly bars match the first open, highest high, lowest low, last close and summed volume of their days for every asset class, with unit tests including a partial current month; live updates move the current monthly bar; drawings and indicators work on it.
- **As built (2026-12-10):**
  - Backend value `1mo` (`Timeframe.MO1`); `Timeframe.fixed` is false for it, and `seconds` is 31 days, used only to size requests. `bucket_start` and `bucket_end` in `backend/services/bars.py` give calendar boundaries; `base_timeframe` builds months from the coarsest native timeframe that divides a day (1d on Coinbase and Alpaca). The live monthly bar is the closed days of the month plus the live day.
  - Paging: one window asks for at most 5,000 base bars, and a gap of 7 days or more before a window's first bar ends history (the same rule as 7 empty days). Without this, Coinbase monthly fetched 68 empty pages back to 1970 (8 s cold); now 2 s, and weekly no longer fetches a second, empty window.
  - Frontend: `frontend/src/chart/step.ts` replaces the timeframe-in-seconds number. `Step.add` and `Step.between` place times past the loaded bars (drawing anchors, the FRVP end, the Ichimoku projection, the polling catch-up) by calendar month on M.
  - Crosshair on M reads "Nov 2025"; D and W keep the UTC date.
  - Checked live: BTC/USD 138 months from 2015-07, NVDA 132 from 2016-01; BTC/USD November 2026 equals its 30 days; the 1mo stream moves the December bar for BTC/USD and AAPL.

### F6. Themes

The owner wants to switch between looks, and likes two: the dark TradingView-like layout under "Target look", and a black-and-white one ("clean and minimal") from an older chart of theirs, `docs/BTCUSD2.09.png`.

- **What a theme is:** one named set of colours and default line formats, used by the page (CSS variables), the chart (background, text, grid, crosshair, axis), the candles, and the defaults for indicator lines, drawings and the volume profile. No component keeps a colour of its own.
- **Themes to ship:**

| | Dark | Mono |
| --- | --- | --- |
| Background | `#14171f` | Black |
| Text and axis | Light grey | Light grey |
| Grid | None | None |
| Crosshair | `#2b2e37`, dashed | Dim grey, dashed |
| Price bars | Candles: teal up, red down | OHLC bars, all white: a vertical line from low to high, the open as a tick on the left, the close as a tick on the right |
| Drawings by default | One accent colour | White |
| Indicator lines by default | A colour per line | White and grey, told apart by format |
| Volume profile | Blue and gold value area, red POC | White value area, grey outside it, white POC |
| Last-price label | Teal or red | Teal or red, the one colour kept |

- **Mono tells lines apart by format, not colour** (the owner: "to distinguish between lines, we can use different formats for them"): width (1 to 4 px), style (solid, dashed, dotted) and white against grey. Indicator defaults cycle through formats in the order added: solid 2 px white, dashed, dotted, then thin grey solid, and so on. The owner's chart uses thick solid lines for the main channel, thin solid for supports, dotted for the midline and dashed for price levels.
- **Mono uses bars, not candles** (owner, 2026-12-09: "I want them to be bars. The direction is inferred from the open / close price on the bar. They are not candles anymore"). Up and down bars are the same white. The library has a bar series (`BarSeries`) for this. The chart, the drawings and the Ichimoku cloud are all attached to the candle series today, so a theme switch must swap the main series and re-attach them; the main series type becomes part of the theme.
- **Switching:** a control in the toolbar; the choice is remembered. Everything restyles at once, without a reload and without moving the view.
- **Explicit choices win:** a line or drawing the owner gave a colour keeps it in every theme; everything left on its default follows the theme (see F2, "Colours and themes").
- **Done when:** both themes can be switched back and forth with nothing left in the other theme's colours; saved drawings and indicators look right in both; README shows a screenshot of each.
- **As built (2026-12-10):**
  - **Changed by the owner the same day:** a theme never recolours what is on the chart. Indicator lines, the cloud and the volume profile have the same colours in both themes. A new drawing (not a volume profile) gets the theme's colour, cyan in Dark and white in Mono, saved in its `style`, so it keeps it after a switch; a drawing saved without a colour shows cyan. The last-style memory per tool keeps width, line style and fill opacity, not colours. The table above (drawings white by default, lines told apart by format, white profile) was the first version and is replaced by this. The last-price label has no line across the chart in either theme.
  - `frontend/src/theme.ts` holds each theme's chart, price-bar and last-price colours; the page's colours are CSS variables in `style.css` under `:root` (Dark) and `:root[data-theme='mono']`. An inline script in `index.html` sets the saved theme before the first paint. Saved under `monkcharts.theme`.
  - The theme select is at the right end of the toolbar.
  - Indicator lines now save only a chosen colour, width or style (`monkcharts.indicators` becomes `{version: 2, instances}`). A version-1 save is migrated once: values equal to the line's default are dropped.
  - A theme switch that changes candles to bars replaces the price series; the drawings and the Ichimoku cloud move to the new series, and the visible range is restored.
  - The last-price label is an axis label drawn by the app in both themes, so it stays teal or red on Mono's white bars.
  - The volume profile now uses the owner's TradingView settings from "Target look": 32 rows by default (new profiles only), blue and gold value area, muted rows outside it, red POC, dotted VAH and VAL, nearly transparent box. The "1d bars" label is kept.
  - A horizontal line's axis label picks black or white text for its colour.

### F8. Transparent fills

The owner (2026-12-10): allow the box inside, the highlights and the filling inside to be transparent.

- Every fill can be made fully transparent: a box's fill and the volume profile's box and rows (value area and outside it).
- One click: a "transparent" swatch in the colour picker of the floating bar and the settings dialog, next to the existing fill opacity (0 to 100% in the dialog today). The edge line stays.
- **Done when:** a box and a volume profile can each be set transparent from the floating bar and the dialog, and it survives reload and a theme switch.
- **As built (2026-12-10):** a native colour picker cannot hold a transparent swatch, so it is a toggle beside it.
  - Box: transparent is `fillOpacity: 0`. The bar's slashed-square button toggles it (back to the default 12%); the dialog adds a "Transparent fill" checkbox tied to the opacity field, which brings back the opacity the box had. The tool's style memory keeps it, so the next box is transparent too, as with any opacity.
  - Volume profile: `clear: ['box' | 'outside' | 'valueArea']`, saved only when set. The bar's button makes all three transparent or none; the dialog has a checkbox for each. Edges, VAH/VAL and the POC are always drawn.
  - Click-through (owner, 2026-12-10): a transparent box is selected by its edge only, and a profile with both kinds of rows transparent by its two edges only; clicks inside reach the chart (pan) or a drawing under it.

### F9. Crosshair cursor

The owner (2026-12-10): inside the chart, hide the mouse pointer and show a small, minimal, slightly thicker cross instead.

- Over the plot area only: the pointer becomes a small cross (about 15 px, 2 px strokes, in the theme's text colour, readable on both themes). The axes, toolbars and panels keep the normal pointer.
- The drawing layer's hover cursors (move, resize) still win over a drawing or handle.
- The full-chart crosshair lines stay as they are.
- **Done when:** in both themes the pointer is the small cross over the plot and normal elsewhere.
- **As built (2026-12-10):** a CSS cursor, an inline SVG 16 px cross with 2 px strokes in the theme's text colour and a faint dark halo (so it shows on Mono's white bars), hotspot at its centre. Per theme as `--cross-cursor` in `style.css`, applied to the chart element; the axes set their own pointer. The drawing layer uses the same cross while a drawing tool is active (it showed the system crosshair) and still sets move, grab and pointer over drawings and handles. The system crosshair is the fallback.

### F10. Indicator scripts on the `trading-signals` library

The owner (2026-12-10): a collection of indicators he does not have to define or maintain one by one.

- **Library:** `trading-signals` (MIT, no runtime dependencies, 127 indicators in 8.4.1), chosen over `indicatorts` (90). Approved by the owner 2026-12-10. It supplies the maths only; it has no chart and no data.
  - Pinned to an exact version, like `marked` and `dompurify`. Nothing changes until an upgrade is made on purpose.
  - Works bar by bar (`add`, `getResult`, `isStable`), which a later backtest loop also needs.
- **One script per indicator**, a short TypeScript file under `frontend/src/indicators/scripts/`, built with the app (no editor in the app, nothing evaluated at run time). The script itself declares its inputs, placement and lines, so there is no separate definition:
  ```ts
  // scripts/rsi.ts (the shape, not the final API)
  export default script('rsi', 'Relative Strength Index (RSI)', (s) => {
    const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
    const source = s.input.source('source', 'Source', 'close');
    s.pane('below'); // default: on the price chart
    s.plot('rsi', 'RSI', s.run(new RSI(length), source));
    s.level(70);
    s.level(30);
  });
  ```
  - The app runs a script once with the defaults to learn its inputs, lines and placement, and builds today's `IndicatorDef` from that. The settings dialog, legend, storage and themes stay as they are.
  - Inputs and lines have explicit keys, so a label can change without losing saved settings.
  - A script must declare the same inputs and lines whatever the input values are (no `if` around `input` or `plot`); a test checks it.
- **One adapter, no maths in our layer.** `s.run` is the only code between the bars and the library. It does three things: feeds each bar in the shape the indicator asks for (the library says so in `inputShape`: price, high/low/close, volume and so on), puts each result on its bar's time, and leaves out results until the indicator is stable.
  - Indicators are computed from scratch over the loaded bars on every change, as today. No state is kept between updates, so live values cannot drift from a full recompute. Use the library's `replace` only if this is measurably slow.
  - History to load: the library's `getRequiredInputs()`, or more when the script says so (recursive averages need longer to settle).
- **The three indicators we have** (LSMA, SMMA, Ichimoku) become scripts with the same type, input keys and line keys, so saved workspaces load unchanged.
  - `lsma.ts`, `smma.ts` and `ichimoku.ts` stay as test references (owner, 2026-12-10). If the library's values match ours after warm-up, the script uses the library. If not, the script keeps our maths and the difference is written here; the owner's charts do not change silently.
- **What ships:** every library indicator that draws as lines on the price chart (moving averages, bands, channels, stops). Indicators that need a pane below wait for F11. Any that fit neither (signals, counts) are listed here and skipped.
- **Indicators menu:** gets a filter box, since the list grows from 3 to dozens.
- **Trusting the numbers** (owner's decisions, 2026-12-10):
  - **Snapshot test:** one fixture of made-up bars goes through every script; the values are committed. Between upgrades the library cannot change, so a changed number means our layer changed. After an upgrade the diff shows which indicators moved.
  - **Upgrades:** upstream changes are accepted (the library has more people on it than this app does). Update the snapshot, name the version in the commit. No review of their changelog is required.
  - **No second source.** A TA-Lib cross-check was offered and skipped.
  - **Layer tests, run for every script:** each value sits on the right bar time; nothing is shown before the indicator is stable; identities hold (SMA 1 = the source, a flat series gives a flat line); a script missing from the fixture run fails the suite.
  - **TradingView:** cannot be an automated test (it needs real prices, which are never committed). The owner checks the look by hand. Where the library seeds an average differently from TradingView, the first bars differ; note it per indicator when found.
- **Done when:** the Indicators menu lists the shipped overlays with a filter; each can be added, set and removed like today's three; a workspace saved before F10 loads with the same lines; the snapshot and layer tests cover every script.
- **As built (2026-12-11):** `trading-signals` 8.4.1, pinned exact.
  - `frontend/src/indicators/script.ts`: `script(info, body)` returns an `IndicatorDef` (plus its `body`, for tests). The body gets `s.input.int/float/source`, `s.bars`, `s.run(indicator, source)` (one value per bar index, `null` until `isStable`; bars fed as one number for `price`/`volume` shapes, the whole bar otherwise), `s.pick` (one field of object results), `s.shift` (by bars; later values past the last bar are drawn ahead by `Step`), `s.plot(key, label, values, colour, width)`, `s.cloud`, `s.warmup`. Warmup is the larger of `s.warmup` and every run indicator's `getRequiredInputs()`. A `null` between values is a gap in the line (whitespace data in the chart). The legend title is the short name and the input values, unless the script gives `title`.
  - New input kind `float` (min, max, step), with a decimal field in the settings dialog.
  - 35 scripts in `frontend/src/indicators/scripts/`, listed in `scripts/index.ts`: LSMA, SMMA and Ichimoku first, the rest by name. LSMA reads the end point from the library's `LinearRegression` slope and intercept; SMMA is the library's `WSMA` (SMA seed, like ours; its `RMA` seeds with the first value); Ichimoku uses the middle of `DonchianChannels` for each midpoint, because the library's `IchimokuCloud` answers only once the longest window is full, which would start Tenkan and Kijun 40 bars later than before. All three match our maths to 9 decimals in the reference tests.
  - Supertrend, PSAR, volatility stop and Gann HiLo plot two lines (up, down) with gaps at flips. FRAMA rounds an odd length up (the library needs it even). PSAR keeps the maximum above the step (the library throws otherwise). The Alligator uses the library's delayed lines, so they are not drawn ahead of the last bar.
  - **Skipped:** VWAP (the library's is cumulative from the first loaded bar, so it would change as history loads; TradingView resets it each session); Swing High/Low, ZigZag, Breakout Bar Low and Higher Low Trail (sparse points or signals, not lines). The rest of the library needs a pane (F11).
  - A script that throws while computing draws nothing and logs the error; the other indicators are unaffected.
  - Indicators menu: a filter box at the top (every typed word must appear; Enter adds the first match).
  - Tests (`scripts.test.ts`): a committed snapshot of every script's values over 200 made-up daily bars (`__snapshots__/scripts.txt`, 10 significant digits); per script: every line draws, every value sits on a bar time or a step past the last bar, the same inputs and lines at the smallest and largest inputs, no failure at the smallest inputs, nor with any one input large and the rest small or the other way round (2026-12-12: AO and AC with the fast length above the slow one are the same line upside down, and DMA keeps each line on its own length; the library takes the shorter length first and threw otherwise); the adapter (stability, input shapes, gaps, shifts); identities (every average flat on a flat series except MAMA, SMA 1 equals the source); LSMA, SMMA and Ichimoku against `lsma.ts`, `smma.ts` and `ichimoku.ts`.

### F11. Pane below the chart

The owner (2026-12-10): a pane under the chart, for indicators that are not on the price scale (RSI, MACD and the like).

- **Panes:** each indicator whose script says `pane('below')` gets its own pane under the price chart, as on TradingView. Lightweight Charts v5 has panes built in (shared time axis, crosshair across panes, a separator to drag).
  - Each pane has its own price scale, always linear; the log toggle acts on the price pane only.
  - Its legend row sits at the pane's top left with the same eye, gear and X. Hiding the indicator keeps the pane; removing it removes the pane.
  - Pane heights can be dragged and are remembered with the indicator.
  - Drawings and the volume profile stay on the price pane.
- **Script additions:** `plot` gains a histogram style (MACD), and `level` draws a fixed horizontal guide (RSI 30 and 70).
- **What ships:** the library's remaining indicators that draw as lines or histograms in a pane (RSI, MACD, Stochastic, ATR, ADX, CCI, OBV, MFI and so on), each one a script, each in the F10 snapshot.
- **Done when:** RSI and MACD show in panes below in both themes, with settings, hide, remove and resize; panes survive reload and a symbol switch; the price pane's log toggle, drawings and volume profile work as before.
- **As built (2026-12-11):** 86 pane scripts, so 121 indicators in all.
  - Script API: `s.pane({ format })` (`'price'`, `'compact'` for volumes, or a number of decimals; default 2), `s.level(value)`, `s.histogram(key, label, values, colour)`, `s.apply(indicator, values)` (a library indicator over another one's values, for signal lines) and `s.when(values, keep)` (splits values so each part has its colour). `IndicatorDef` gains `pane` and `levels(inputs)`; `LineDef` gains `kind: 'histogram'`. Shorthand (2026-12-12): `s.input.int`'s range is 1 to 2000 when left out, `s.histogramBySign(values)` is the green and red pair around zero, and `script.ts` names the four usual colours (`BLUE`, `GREEN`, `RED`, `ORANGE`).
  - Histograms are two series: positive and negative (MACD, TTM squeeze, WAE, derivative oscillator), rising and falling (Awesome, Accelerator) or up and down bars (Volume). The settings dialog shows only colour for them.
  - Layer: a pane script's series go in a new pane at the bottom (`addSeries(..., paneIndex)`), so panes follow the order indicators were added; the library removes a pane when its last series goes. Levels are dashed price lines on the first series, kept in view by its autoscale. Values read in the pane's format in the legend and on its scale.
  - Heights: the pane's stretch factor as a share of the price pane's (`Instance.height`, 0.05 to 20, default 0.3), read after each drag (pointerup) and set when the pane is created. Reset in the settings dialog keeps it (2026-12-12).
  - Crosshair: one `CrosshairLines` per pane (series primitive, bottom z-order); the vertical line in every pane, the horizontal one only in the pane under the mouse (`paneIndex`). Detached by hand before a pane's series are removed: the library does not detach primitives on `removeSeries`, and a listener that throws stops the chart's later ones.
  - Legend: a pane's row sits in its own box at the pane's top-left (`pane.getHTMLElement()`), moved on render, on resize and every frame while a separator is dragged.
  - Drawings use the price pane's height (`panes()[0].getHeight()`), so clicks in a pane below draw nothing.
  - Indicators menu filter ranks matches: the type, the name or its bracketed abbreviation equal to the text first, then names starting with it. "rsi" adds RSI, "volume" adds Volume.
  - Scaling: ROC is shown in percent (the library gives a fraction); Stochastic RSI's K and D are SMAs of the library's raw value times 100, as on TradingView. OBV, A/D, PVT and Williams A/D are cumulative from the first loaded bar.
  - **Skipped:** TD Sequential (counts), Swing Index and Accumulative Swing Index (a futures limit move), Market Facilitation Index (meant as coloured bars).
  - **Library definitions (owner, 2026-12-11):** SMMA, LSMA and Ichimoku now use the library fully, under its names: "Wilder's Smoothed Moving Average (SMMA)" (`WSMA`), "Linear Regression (LSMA)" (`LinearRegression`'s `prediction`, the fitted line one bar ahead; the offset input is gone) and "Ichimoku Cloud" (`IchimokuCloud`: lines start when the 52-bar window is full; no displacement, no Chikou). Types, the remaining input keys and the line keys are unchanged, so saved charts load. Our own `lsma.ts`, `smma.ts`, `ichimoku.ts` and their reference tests are removed. Scripts take `alsoKnownAs` (other names, not shown), which the menu filter matches too (an exact other name ranks first, one it starts with next); set on these three and on Momentum (MOM, MTM).
  - **No per-line show switch (owner, 2026-12-11):** removed from the settings dialog, and a single line is not named there. A line's saved `visible` is dropped on load (the field is gone from the code, 2026-12-12), so a line hidden before shows again; the legend's hide acts on the whole indicator.
  - **Files (owner, 2026-12-11):** the scripts are grouped by category instead of one file each: `moving-averages.ts`, `bands-and-stops.ts`, `oscillators-part1.ts` and `-part2.ts` (split by name, a file past about 30 scripts gets parts), `trend-strength.ts`, `volatility.ts` and `volume.ts`, one `export const` per script. `scripts/index.ts` loads every export of every file (`import.meta.glob`), so a new script needs no list entry, and it throws if two share a type. No index of which file holds what: grep for the type, e.g. `grep -rn "type: 'rsi'" frontend/src/indicators/scripts`.

### F12. Price axis corner: auto, log, bar countdown (owner, 2026-12-11)

- **Asked:** A and L toggles on the price axis, in place of the toolbar's log button; a toggle for a countdown to the current bar's close on the last-price label.
- **As built (2026-12-11):** `ui/scale-corner.ts` fills the empty square under the price axis (sized from `priceScale('right').width()` and `timeScale().height()`, on the time scale's size changes) with A, L and a clock. A is the price scale's `autoScale`: the library turns it off when the axis is dragged and on with a double-click or a log switch, so the button re-reads it after pointerup, double-click and a new chart. L and the clock are saved in the view (`logScale`, `countdown`). The countdown is a series primitive (`chart/countdown.ts`) with one price-axis label one label height (11 px font: 15.6 px) under the last price, in its colour, redrawn every second. Close times: the next bar for crypto and intraday; stocks' and FX's D/W/M bars end at 20:00 / 17:00 New York on their date, Friday, or the month's last weekday (no holiday calendar). Hidden once past.

### F13. Defaults per indicator and drawing tool (owner, 2026-12-11)

- **Asked:** "Save as default" in each indicator's and drawing's settings; per user, in a JSON file that will later also hold saved layouts.
- **As built (2026-12-11):** a second backend file, `data/user.json` beside the workspace file (`/api/user`, GET and PATCH, keys under `monkcharts.user.`; the workspace refuses those keys and the user file every other). `storage.ts` sends each key to its file; workspace export and import leave user keys out. `defaults.ts` keeps `monkcharts.user.indicatorDefaults` (type → inputs and line choices; `createInstance` starts from it, checked by `restore`) and `monkcharts.user.drawingDefaults` (kind → style and options: line and hline style and extend, box style, profile rows, value area, clear and dates; never anchors, lock, hide or show-on). Dialog footers: Reset (to the saved default, else built-in), Save as default, Forget default (while one is saved). Without a saved default a new drawing keeps the old rule (theme colour, the tool's last width and line style).

### F14. Extended hours on or off for stocks (owner, 2026-12-11)

- **Asked:** a toggle to show or hide pre-market and after-hours candles; hidden by default; indicators computed on regular-hours bars only; daily and longer bars unchanged.
- **As built (2026-12-11):** an EXT button on the right of the toolbar, after the data source, shown for stocks only; saved in the view as `extendedHours` (default off). `/api/bars`, `/api/stream` and `/api/volume-profile` take `session=regular|extended` (default `extended`). With `regular`, intraday stock bars (`session.applies`: instrument session "exchange", timeframe under a day) are built in `backend/services/session.py` and `bars.py`'s `_Plan`: base bars that divide half an hour (15m for 1h and 4h on Alpaca), only 09:30-16:00 New York, bucketed from the open (1h: 09:30 ... 15:30, the last a half hour; 4h: 09:30 and 13:30). Request windows start at 00:00 UTC, never inside regular hours. The cache still holds the native bars, so both modes share it. The live bar skips trades outside regular hours; before the open nothing comes until 09:30. The stream hub opens one feed for both modes when the mode changes nothing. The countdown ends an intraday stock bar at 16:00 New York when regular. The volume profile counts the same hours as the bars. No holiday or early-close calendar: such a day just has fewer bars.

### F15. Listed symbols open at once (owner, 2026-12-11)

- **Asked:** remove the short wait when switching symbols; keep bars for the symbols in the right-hand list, not the last 10 opened; no over-engineering.
- **As built (2026-12-11):** `frontend/src/chart/bar-cache.ts`, in the page's memory only. After each chart load, `main.ts` hands the chart the list's keys (asset class, symbol, that symbol's last timeframe or the current one, the session); the cache drops other keys and fetches the missing ones one at a time (1000 bars). Leaving a chart stores its bars (newest 5000, with live and older history) if listed. Opening a kept key draws it at once, then fetches the newest bars and merges them (`withFresh`: same times replaced, older kept if they reach the fresh ones, newer live bars kept). A backend cache file was considered and left out: it helps only after a backend restart, and Alpaca's split-adjusted history would go stale after a split.

### F16. Run in Docker, in the background (owner, 2026-12-15)

- **Asked:** "create a docker image and container so that it's easy to run in the background and set it up."
- **Owner's answers (2026-12-15):** a port unlikely to clash with others; the image stays on this machine for now; `make dev` stays the way to develop.
- **As built (2026-12-15):** ADR 0010 is amended. Commands and notes are in `docs/guide.md` under "Running in Docker".
  - `Dockerfile`, two stages: Node builds `frontend/dist`; a Python image installs from `uv.lock` and runs uvicorn as user 1000, with no access log (an open page asks for prices every few seconds). No second web server. `backend/tests` goes in too, because the demo provider lives there.
  - The backend serves the built frontend (`backend/api/frontend.py`) only when `MONKCHARTS_FRONTEND` names it, which the image sets. Not simply when `frontend/dist` exists, as first proposed: an old build in the working folder would then be served beside `make dev`, showing an outdated app over the real saved work. Files are sent with `Cache-Control: no-cache`, so a rebuilt image never shows the old page.
  - `compose.yaml`: `127.0.0.1:80`, so the address is `http://monkcharts.localhost` with no port to remember (owner, 2026-12-15; it was 24278 for a few hours). Names under `.localhost` always lead to this machine, so the app is told which ones to answer to: `MONKCHARTS_HOSTS`, `monkcharts.localhost` and `tradingview.localhost` (owner, 2026-12-15); any other name gets a 400. `make dev` sets no list. A random port, or a retry when the port is taken, was asked about and left out: the address would change. Also: `restart: unless-stopped`, `.env` handed in at start and optional, `data/` mounted as a folder (saving writes a new file and renames it), `config.toml` read-only. `MONKCHARTS_WORKSPACE` is fixed to `data/workspace.json`, because a path outside the mounted folder would be lost with the container.
  - `.dockerignore` shuts everything out and lets in only what the image needs.
  - `backend/tests/test_docker.py` checks the served page, the `127.0.0.1` publish and the `.dockerignore` list.
- **Published (owner, 2026-12-17):** "upload the docker image so people can just use docker to install", "as small as possible", and the saved work in `~/.config/monkcharts`.
  - `.github/workflows/publish.yml` builds the image for amd64 and arm64 and pushes it to `ghcr.io/afirooz/monkcharts` when a version tag is pushed (`v0.2.0` gives `0.2.0`, `0.2` and `latest`). To release: `git tag vX.Y.Z && git push origin vX.Y.Z`.
  - Size: 358 MB to 100 MB on disk, 78 MB to 22 MB to download. Alpine instead of Debian; uv stays in a build stage, only the packages folder goes on; plain `uvicorn` instead of `uvicorn[standard]`, in development too, so what is tested is what ships (dropped: uvloop, httptools, watchfiles, python-dotenv; pyyaml moved to the dev group for the tests). The layers were kept rather than flattened into one: an update then downloads only the layers that changed.
  - `compose.yaml` is all a user needs, so it may not build, or read or mount a file next to it (a test checks this). It names the published image; `make image` builds the same name from a clone. `config.toml` is now inside the image (mounting your own stays possible), and no `.env` is handed in: keys are entered in the app (F22).
  - The folder mounted at `/app/data` is `~/.config/monkcharts`, not `./data`. `make dev` still saves in `data/` in the clone. A second mount, the named volume `keys`, holds the provider keys (F22).

### F22. Provider keys in the app (owner, 2026-12-17)

- **Asked:** "a page where people can put their APIs from the website"; `.env` only when developing from the repo. Where to save them, and which wins, was left to judgment.
- **As built (2026-12-17):** ADR 0015 has the decision and what was left out.
  - Toolbar → **Workspace → Provider keys…** (`frontend/src/ui/keys-dialog.ts`). The backend lists the providers `config.toml` names and the fields each needs (`SOURCES` in `backend/core/registry.py`), so the frontend names no provider.
  - `backend/services/keys.py` keeps them in an env file, mode 600: in Docker in the named volume `monkcharts_keys`, from source in `.env` itself (both the owner's choices, 2026-12-17).
  - `GET /api/keys` never returns a secret value. `PATCH /api/keys` saves, builds every provider again, and drops the bar cache and the open streams; the page then reloads. Keys are not checked when saved.

### Later, not planned yet

Do not build these; they are here so F10 and F11 do not close the door on them.

- **Strategies and backtesting** (owner, 2026-12-10: wanted later, details open). The idea so far: a strategy is a script in F10's format that also calls `buy()` and `sell()`, run bar by bar by our own small engine (positions, fees, stops, a trades list, an equity curve). `indicatorts`' backtest was looked at and is too basic (one gain number per strategy).
- **Pine Script:** skipped (owner, 2026-12-10). If it comes back: PineTS, or plain TypeScript or Python.
- **Saved layouts** (owner, 2026-12-11: to think about). They go in `data/user.json` (F13).
- **Skipped (owner, 2026-12-11):** milestone 10 (crypto volume summed across exchanges) and the rest of "Target look" beyond F12.

### Wanted later, brainstorm first (owner, 2026-12-16)

Do not build these yet. Each one starts with its own brainstorming round with the owner: go through its questions, agree on the smallest useful version, and write the answers here. Only then is it scheduled and built. The order below is not a build order. The questions are a starting point, not a full list.

#### F17. US economic calendar

- **Asked:** important US dates, such as interest rate decisions.
- **To brainstorm:**
  - Which events: only the big ones (Fed decisions, CPI, jobs report, GDP), or more?
  - Where they show: marks on the time axis, a list in the right panel, or both? Past events too?
  - Dates only, or also the actual and forecast numbers?
  - Source: free, official and allowed for this use. Candidates: the Fed's, BLS's and BEA's own schedules, or the FRED API. **Unverified.**
  - An event is neither a bar nor an instrument, so it does not fit `DataProvider`. It needs its own small interface.

#### F18. Fibonacci retracement

- **Asked:** a Fibonacci retracement drawing tool.
- **To brainstorm:**
  - Which levels by default, and can they be changed per drawing and saved as a default (F13)?
  - On the log scale: are the levels spaced by price or by log price? ADR 0008 says a drawing follows the chart's scale and has no setting for it.
  - Are extensions (levels beyond 100%) part of it?
  - What it shows: lines, fills between levels, labels with the price, the percentage or both?
  - It should be a fifth tool in the existing drawing mechanism (ADR 0008), not a new one.

#### F19. Compare symbols

- **Asked:** several symbols on one chart, as % change.
- **To brainstorm:**
  - What is 0%: the first visible bar (moves while scrolling) or a date the owner picks?
  - Does the main symbol stay as candles, or does everything become lines?
  - Different trading hours: how do crypto's weekend bars line up with stocks that are closed? No price may be made up to fill a gap (ADR 0002).
  - What happens to drawings and indicators, which are in prices, while the axis is in %?
  - How many symbols at once, and is the comparison saved per symbol?

#### F20. Price alerts

- **Asked:** price alerts. They were on the "Not in version 1" list; the owner now wants them later.
- **To brainstorm:**
  - Who checks: the open page, or the backend, which keeps running in Docker (F16) with the page closed?
  - How the owner is told: in the page, a browser notification, a sound, or something that reaches a phone? The last one sends data to an outside service.
  - What sets one off: a price level only, or also crossing a trend line, a box or an indicator?
  - Once or every time? On a touch, or only when the bar closes?
  - A bad print must not set one off. What happens to a level crossed while the computer was asleep?

#### F21. Let an AI agent read the chart, and maybe draw on it

- **Asked:** some way to feed an agent the prices, drawings, indicators and other data, and maybe let it use the app, draw and analyse.
- **To brainstorm:**
  - Two steps, decided separately: first an agent that only reads, then one that can draw.
  - How it connects: an export for pasting into a chat, the existing HTTP API with a short guide, or an MCP server?
  - **The providers' terms come first.** A cloud model means sending prices to a third party, and the terms quoted in ADR 0011 restrict that. Is it allowed per provider, or only with a model that runs on this machine?
  - Indicators are computed in the browser (ADR 0005), so the backend cannot hand them over today. Who computes them for the agent?
  - Saved work is read once, when the page opens, so a drawing made by an agent would not show until a reload, and the page could save over it. How do the two stay in step?
  - The owner's work must be safe: are the agent's drawings marked as its own, and can they be undone or removed in one go?
  - What it can never do stays the same: no orders, no account endpoints, no access to the keys in `.env`, and nothing reachable from outside this machine (ADR 0010).

### Target look: the owner's TradingView layout

The owner's screenshots (2026-12-09) show the interface this app should grow towards: "This UI is what we are aiming for", to some extent, and not yet. Nothing here is scheduled except the colours, which become the Dark theme in F6; use the rest when a feature touches the same area (F2 for the drawing toolbar and profile style, F3 for the right panel). Do not copy TradingView's logo, name or icons; match the layout and behaviour.

**Chart area**

- No visible grid lines. Candles teal and red.
- **Colours the owner asked for** (measured from the screenshots, 2026-12-09; the owner finds this app's "too bright and distracting"):
  - Background `#14171f`, a neutral near-black. This app uses `#131722`, about as dark but bluer.
  - Crosshair: a 1 px dashed line (5 px on, 6 px off) in `#2b2e37`, barely lighter than the background. This app uses the library's default `#758696`, which is far brighter.
  - This app also draws grid lines in `#1e222d`; the target has none.
- Top-left legend in one line: symbol name, timeframe and exchange ("Bitcoin / TetherUS · 1D · Binance"), a market-status pill ("Open"), then the day's change and percent in green or red. Under it the indicator legend, collapsible to a count ("⌄ 2").
- Price axis: thousands separators and two decimals; major round levels in bold; the last-price label also shows the time left in the current bar (`07:31:31`). Small "A" (auto) and "L" (log) toggles at the bottom-right corner of the axis, in place of a toolbar button.
- Horizontal lines carry their price in a coloured label on the axis, in the line's own colour.
- Bottom bar: range buttons (1D, 5D, 1M, 3M, 6M, YTD, 1Y, 5Y, All), a go-to-date button, and the clock with the time zone on the right.

**Left drawing toolbar** (icons only, top to bottom): cursor, trend-line group, horizontal-line group, patterns, measure and prediction tools, brush, text, then ruler and zoom, then magnet (snap to candle prices), keep-drawing mode, lock all drawings, hide all drawings, delete all. F2 covers lock and hide per drawing; "lock all", "hide all" and the magnet are the natural additions.

**Right panel** (F3): a named symbol list with a menu to switch lists and an add button; columns Symbol, Last, Chg, Chg%; an icon and a coloured flag per row; the current symbol outlined; changes coloured green or red. Below the list, a detail area for the selected symbol. The panel collapses with a small handle on its left edge. (Last, Chg, Chg% and the flag were added on 2026-12-11; see F3.)

**Volume profile, the owner's settings** (the FRVP dialog has tabs Inputs, Style, Coordinates, Visibility):

| Setting | Owner's value | This app today |
| --- | --- | --- |
| Rows layout / row size | Number of rows, 32 | Number of rows, 24 |
| Volume | Up/Down | Up/Down |
| Value area volume | 70 | 70 |
| Extend right | Off | Not available |
| Values (numbers on rows) | Off | Not available |
| Width (% of the box) / placement | 30, left | 30, left |
| Value area up / down | Blue / gold, solid | Green / red, 60% opaque |
| Up / down outside the value area | Dark navy / dark grey, nearly transparent | Green / red, 25% opaque |
| VAH and VAL | On, grey dotted lines across the box | On, thin solid lines |
| POC | On, red solid line across the box | On, amber solid line |
| Developing POC, developing VA | Off | Not available |
| Histogram box | Nearly transparent | Faint blue-grey fill, edge lines |
| Label | None | "1d bars" above the box |

When F2 gives drawings a style dialog, make these the volume profile's defaults: 32 rows, blue and gold value area, muted rows outside it, red POC, dotted VAH and VAL. (Done in F6, 2026-12-10; the "This app today" column is from before that.)

## Testing

Test the math and the provider contract; do not chase coverage on UI glue.

| What | How |
| --- | --- |
| Indicator math | The library's own (F10); ours only for what we add around it (`valueAt` on series with gaps) |
| Library indicators (F10) | One committed snapshot of every script over made-up bars, plus the layer tests listed under F10 (our LSMA, SMMA and Ichimoku reference tests went with those files, 2026-12-11) |
| Volume profile math | Unit tests (pytest): one bar, a zero-range bar, a bar spanning all rows, a POC tie, the value-area walk, total volume conserved |
| Timeframe aggregation | Unit tests: 1h to 4h and 1d to 1w, including a partial last bucket |
| Provider contract | One shared pytest suite that every provider must pass: ascending bars, no duplicates, `start <= time < end`, correct symbol mapping, pagination across the provider's page size, each error type |
| API routes | A few tests with a fake in-memory provider registered for each asset class |

- **No network in tests.** Providers are tested against made-up fixtures served by a mock HTTP transport.
- **The fake provider** lives in the test folder and generates deterministic bars. It also serves as a demo mode: `crypto = "fake"` in config must run the whole app offline. Since 2026-12-16 each symbol starts from a round price near its real one and moves as a made-up random walk, so screenshots look like a market (ADR 0011); stocks and FX have no weekend bars, and Monday opens where Friday closed.
- **Manual check per milestone:** run the app, exercise the new feature, and note what you checked in the commit or the summary to the owner.

## Working agreements

Decide small things yourself, ask before anything that changes the shape of the project, and never touch the fixed rules.

| Decide yourself | Ask the owner first |
| --- | --- |
| Names, file layout inside a module, colours, spacing | Adding a UI framework, a database or any large dependency |
| Small libraries that replace real work, with a permissive licence | Changing the `DataProvider` protocol after milestone 6 |
| Fixing a default in this brief when the docs prove it wrong | Anything listed under "Not in version 1" |
| How to structure tests | Anything that would store or send the owner's credentials anywhere new |

**How to work**

- Read the provider's current docs before writing its client. Treat every **Unverified** line here as a question to answer first.
- Build the thinnest version that meets a milestone's "done when", then stop. Do not start the next milestone's work early.
- Keep commits small and named for what changed. One milestone may be several commits.
- When something in this brief turns out to be wrong or impossible, say so plainly, propose the smallest fix, and update `PLAN.md` in the same commit.
- Report at each pause point in a few lines: what works, what you checked by hand, what is unverified, what you need.
- If a provider's terms forbid something this brief asks for, stop and tell the owner.

## Open items for the owner

Nothing below blocks milestones 0 to 5 except the first item.

- [x] Create a public GitHub repo (`AFirooz/monkcharts`, named `chartdesk` until 2026-12-16); the owner commits and pushes
- [x] Choose a licence for the project's own code: AGPL-3.0-only with credit to the author (2026-12-11)
- [x] Create a free Alpaca account and put the key ID and secret in `.env` (milestone 6, done)
- [x] Create an OANDA demo account and put its API token in `.env` (milestone 7, done)
- [x] ~~Schwab app key and secret~~: milestone 8 skipped (owner, 2026-12-10)
- [x] ~~FOREX.com AppKey~~: milestone 9 skipped (owner, 2026-12-10)
- [x] Indicator defaults: built-in ones stay as they are; the owner saves their own per indicator instead (F13, 2026-12-11)
- [x] Extended-hours stock bars: kept, behind a toggle that hides them by default (F14, 2026-12-11)
- [x] F1 screenshot: dropped (2026-12-11); F1 is done
- [x] F5 storage: JSON files under `data/`, no database (confirmed 2026-12-11)
