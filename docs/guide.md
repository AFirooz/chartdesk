# monkcharts guide

How each part of the app works, and what each data provider's data looks like.
Setup and licence are in the [README](../README.md).

## Contents

- [Symbol list](#symbol-list)
- [Where your work is saved](#where-your-work-is-saved)
- [Indicators](#indicators)
- [Drawings](#drawings)
- [Fixed range volume profile](#fixed-range-volume-profile)
- [Themes](#themes)
- [Price axis: auto, log and countdown](#price-axis-auto-log-and-countdown)
- [Extended hours (stocks)](#extended-hours-stocks)
- [Live updates](#live-updates)
- [Running in Docker](#running-in-docker)
- [How it is put together](#how-it-is-put-together)
- [Provider setup](#provider-setup)
- [Provider notes](#provider-notes)

## Symbol list

The panel on the right holds your symbols, across asset classes, in your order.

- **+** adds the symbol on the chart. To add another, open it from the toolbar's
  search first.
- Click a row to open it. Drag a row to reorder; hover it for × to remove it.
- Each row shows the last price and the change since the previous daily close
  (Last, Chg, Chg%), refreshed every 5 seconds (stocks every 15, to stay inside
  Alpaca's free-plan request limit) while the panel is open.
- The flag at the left of a row marks it; click again to clear it.
- Each symbol opens on the timeframe you last used on it, with its own drawings
  and indicators.
- Listed symbols open at once: their bars are fetched ahead in the background
  (one at a time, after the chart loads) and kept in the page, then the newest
  bars are fetched and merged in. If that fetch fails, a red message over the
  chart says that recent bars may be missing; it is tried again every 5 s and
  the message goes when it works. Symbols not in the list load as before. A
  reload starts the page's copy over.
- A symbol whose asset class has no data provider set up stays listed, greyed out.
- The handle on the panel's left edge collapses it; open or closed is remembered.
- **Notes** under the list belong to the symbol on the chart: plain text, saved
  as you type, with the time of the last edit. A dot in a row means that symbol
  has notes. Clearing the text removes them. The expand button in the notes
  header opens them full page; the same button or Esc puts them back.
  Notes are Markdown: the eye button shows them formatted (headings, lists,
  bold, links, code, tables), the pencil or a double-click goes back to editing.

## Where your work is saved

The symbol list, drawings, indicators, notes, timeframes and theme are saved by the
backend in one file, `data/workspace.json` (change it under `[workspace]` in
`config.toml`, or with `MONKCHARTS_WORKSPACE`). Any browser that opens the app sees
the same workspace, and it survives restarts. `data/` is never committed. In Docker
the folder is `~/.config/monkcharts` on your machine instead of `data/`.

- **Backup:** toolbar → **Workspace → Export…** downloads the whole file; **Import…**
  replaces everything with one. Or copy `data/workspace.json` while the app is
  stopped. Each save keeps the previous file as `data/workspace.json.bak`.
- **First run:** the first time each browser opens the app, what it saved before
  is added to the file; where both have the same item, the file's copy wins.
- **Two tabs:** each change is saved per item; if two tabs change the same item, the
  last save wins. Nothing is merged.
- If the backend has no workspace file, the app saves in the browser only, as
  before (hover **Workspace** to see which).
- If the workspace file cannot be read when the page loads (a damaged file, or the
  backend not running), a dialog says why and names the backup to restore. Until
  you reload, the page shows this browser's copy, and changes stay in this browser:
  they are not added to the file.
- **Your defaults** (each indicator's and drawing tool's "Save as default") apply
  to every symbol and are kept apart, in `data/user.json` next to the workspace
  file (later also saved layouts). A workspace export or import leaves them out;
  back them up by copying that file.
- **Provider keys** you enter in the app are kept apart from all of this and are
  never part of an export. See [Provider setup](#provider-setup).

## Indicators

The **Indicators** button adds one to the chart; type in the box at the top of
the menu to filter it (it also matches other names, e.g. "SMMA", "LSMA" or "least
squares"), Enter adds the first match. Add the same one again for a
second instance. Each appears in the legend at the top-left of the chart, with
its values under the crosshair. Hover a legend row for hide, settings and remove;
double-clicking the name also opens settings. Settings apply as you change them
and are remembered across reloads.

In the settings, **Save as default** makes new ones of that indicator start with
these inputs and colours, on every symbol. **Reset** goes back to your default (or
the built-in settings when none is saved); **Forget default** drops it, so new ones
start with the built-in settings again.

Each symbol keeps its own indicators; a new symbol starts with none.

The maths comes from the [`trading-signals`](https://github.com/bennycode/trading-signals)
library (MIT, pinned to one version). Each indicator is a short script in
`frontend/src/indicators/scripts/` that declares its inputs and lines and calls the
library; there is no other definition to maintain. The scripts are grouped by
category, one file each (oscillators in two parts), and every script in the folder
is loaded. To find one: `grep -rn "type: 'rsi'" frontend/src/indicators/scripts`.
On the price chart:

- **Moving averages:** SMA, EMA, WMA, DEMA, TEMA, HMA, RMA, Wilder's (SMMA), Linear Regression (LSMA), TRIMA,
  ZLEMA, ALMA, T3, KAMA, FRAMA, VIDYA, McGinley Dynamic, Super Smoother,
  Spencer's 15-point, VWMA, MAMA/FAMA, Hilbert trendline, dual moving average.
- **Bands and channels:** Bollinger, Keltner, Donchian, acceleration bands.
- **Stops and trend:** Supertrend, Parabolic SAR, volatility stop, Gann HiLo,
  Chandelier exit, Chande Kroll stop, Williams Alligator, Ichimoku Cloud.

In a pane of their own under the chart, one pane per indicator, in the order
added:

- **Oscillators:** RSI, Stochastic, Stochastic RSI, MACD, CCI, Williams %R, ROC,
  momentum, TRIX, TSI, Ultimate, Awesome and Accelerator oscillators, CMO, PPO,
  APO, DPO, KST, Coppock, Connors RSI, Laguerre RSI, QQE, SMI, STC, WaveTrend,
  Fisher transform and more.
- **Trend strength:** ADX, ADXR, DX, Aroon, Vortex, random walk index, VHF.
- **Volatility:** ATR, NATR, true range, Bollinger width and %B, choppiness,
  TTM squeeze, mass index, Ulcer index, z-score and more.
- **Volume:** volume, OBV, accumulation/distribution, Chaikin oscillator and
  money flow, MFI, force index, Klinger, ease of movement, PVT, NVI, PVI and more.

A pane has its own scale (always linear: the **L** button acts on the price chart)
and its legend row at its top-left. Drag the line between two panes to resize
them; the height is kept with the indicator. Hiding an indicator keeps its pane;
removing it closes the pane. Guides such as RSI's 70 and 30 are dashed grey
lines. Drawings and the volume profile stay on the price chart.

- OBV, accumulation/distribution, PVT and Williams A/D count from the first
  loaded bar, as TradingView counts from the first bar it has: the line's shape
  is right, its level shifts as older history loads.
- Histograms (MACD, Awesome oscillator, volume) are drawn as two parts, each with
  its own colour: positive and negative, rising and falling, or up and down bars.

Every line has its own colour, width (1 to 4 px) and style (solid, dashed, dotted);
a line is named in the settings only when the indicator has several. Lines are not
hidden one by one: the legend's eye hides the whole indicator. Sources are open,
high, low, close, hl2, hlc3 and ohlc4.
Switching theme does not change them.

- Wilder's Smoothed Moving Average, Linear Regression and Ichimoku are the
  library's own, as it defines them. Wilder's matches TradingView's `ta.rma`.
  Linear Regression is plotted at the fitted line's projection one bar ahead, so it
  runs one slope ahead of TradingView's LSMA, and has no offset. Ichimoku's lines
  start once the longest window (Span B, 52) is full, and the spans are drawn on
  their own bar: no displacement, no lagging line.
- Recursive averages (EMA, SMMA, Supertrend and others) need history before the
  visible bars to settle; the chart loads extra bars for them (7 lengths for
  SMMA, 700 for SMMA 100). On a symbol with less history than that, early
  values differ from a chart that has more. The library seeds EMA and RMA with
  the first value, so their first bars can differ slightly from TradingView's.
- Supertrend, Parabolic SAR, volatility stop and Gann HiLo draw a green line in
  an up trend and a red one in a down trend, with a gap at each flip.
- The Alligator's lines end on the last bar; TradingView draws them a few bars
  ahead.

## Drawings

The toolbar on the left has the tools. Each is click, then click; nothing is
press-and-drag.

| Tool | How | Stored as |
| --- | --- | --- |
| Trend line | Click two points | Two (time, price) anchors |
| Horizontal line | Click once | One price |
| Box | Click two opposite corners | Two (time, price) anchors |
| Volume profile | Click the start, click the end | Start, end, rows, value area |

- **Select and edit.** Click a drawing to select it. Drag its body to move it
  whole, or a handle to reshape it. Delete or Backspace removes it; Escape
  cancels a drawing in progress, or a drag (the drawing goes back to where it was).
- **Defaults.** In a drawing's settings, **Save as default** makes new drawings
  of that tool start with its style and options (extend; for the volume profile
  rows, value area, transparent fills and dates). **Reset** and **Forget default**
  work as for indicators. Without a saved default a new drawing takes the theme's
  colour and the width and line style last chosen for the tool.
- **Drawing bar.** A selected drawing shows a bar at the top of the chart:
  colour (and fill for boxes), transparent fill (boxes and volume profiles),
  width, line style, extend (trend lines), ray (horizontal lines), lock, hide,
  settings and delete.
  Its settings button (the gear) opens the full settings; double-click does not.
- **Lock.** A locked drawing can be selected and its settings changed, but it
  cannot be moved, resized or deleted, not even by "delete all".
- **Hide.** A hidden drawing is not drawn and cannot be clicked. The drawing list
  (the last button on the left toolbar) shows it again.
- **Show on.** In the settings, a drawing can show on the log scale only, the
  linear scale only, or both (the default). The drawing list marks it
  "(log only)" or "(linear only)".
- **Hide all / show all** (left toolbar) hides every drawing on the current
  symbol without changing each one's own hidden setting. It is remembered per
  symbol.
- **Delete all** is at the top right of the drawing list, so it is never one click
  away. It deletes the current symbol's drawings after a confirmation, keeping
  locked ones; other symbols' drawings are not touched.
- **Transparent fills.** The bar's slashed-square button makes a box's fill, or
  a volume profile's box and rows, fully transparent; the edges, levels and POC
  stay. In the settings a profile's box, rows outside the value area and value
  area rows can each be transparent on their own. A transparent box (or a
  profile with all rows transparent) is selected by its edge, not its inside.
- **Extend.** A trend line can continue past its left end, its right end, or
  both. A horizontal line can be a ray to the right from where it was placed.
- **Log scale.** Every drawing follows the chart: a trend line is straight on
  screen in linear and in log, so toggling the scale changes the prices it
  passes through between its anchors (as on TradingView). Moving a drawing keeps
  its proportions in log mode and its price distances in linear mode.
- **Style memory.** A new drawing takes the width and line style last chosen
  for its tool.
- **Colours.** A new drawing is cyan in Dark and white in Mono, and keeps its
  colour when you switch theme.
- **Pointer.** Over the chart the mouse pointer is a small cross; the axes,
  toolbars and panel keep the normal one.
- Drawings are saved per asset class and symbol, as times and
  prices, so they stay put through zoom, scroll, timeframe changes and the log
  scale. On a coarser timeframe an anchor sits on the bar that contains its time.
- The price scale fits the candles, not the drawings, so a drawing can run off
  the top or bottom of the chart. Drag the price axis to see it; double-click the
  axis to fit the candles again.

## Fixed range volume profile

Pick the ▤ tool, click the first bar of the range, then the last. Both edges
snap to loaded bars (never past the last bar), and a range covers at least two
bars. The app draws a histogram of volume by price for that range:

- rows start at the left edge of the range; the longest takes 30% of its width,
  and at least 60 px, so a narrow range still shows a histogram;
- each row is split into up volume and down volume (blue and gold inside the
  value area). A bar counts as up when it closed at or above its
  open; no data source here gives the direction of each trade;
- the red line is the point of control (the row with the most volume), the two
  dotted lines are the value area high and low,
  and rows outside the value area are dimmer;
- the label above the box shows which bars the profile was built from, and says
  "tick volume" for FX, where real volume does not exist.

Drag either edge to change the range, or the histogram to move the whole range;
the profile reloads a moment after you stop. Select it and click the gear to
change the number of rows (default 32) or the value area (default 70%), or to
turn on **Dates on the time axis**, which labels its first and last bar on the
time axis (off by default). A chart can hold several profiles.

A profile whose range reaches the current bar is loaded again every minute, so
it follows the candles under it. Once every bar in the range is final it is not
loaded again.

If a profile cannot be loaded, a red label at its box says "Volume profile
failed" with the reason, or "Volume profile not updated" when an earlier
profile is still drawn. The load is tried again every 15 s, unless waiting
cannot help (no data provider set up, or an unknown symbol).

The backend builds the profile from the finest bars that cover the range in at
most 5,000 bars, trying 1m, 5m, 15m, 1h and 1d, and spreads each bar's volume
evenly across its low-to-high span. The numbers will not match another
platform's exactly: they depend on the bar size, the row count and the data
source.

## Themes

The select at the right end of the toolbar switches theme. Everything restyles at
once, without a reload and without moving the view, and the choice is remembered.

| | Dark | Mono |
| --- | --- | --- |
| Background | `#14171f`, no grid | Black, no grid |
| Price bars | Candles, teal up and red down | OHLC bars, all white: open tick left, close tick right |
| Last-price label | Teal or red, on the axis only | Teal or red, on the axis only |
| New drawings | Cyan | White |

Switching theme never recolours what is already on the chart: drawings keep the
colour they were made with (or that you gave them), and indicator lines, the
Ichimoku cloud and the volume profile have the same colours in both themes.

![The Mono theme, in demo mode with made-up prices](screenshot-mono.png)

## Price axis: auto, log and countdown

Three buttons sit in the corner under the price axis:

- **A** (auto) fits the axis to the visible bars. Dragging the axis by hand turns it
  off; click **A** or double-click the axis to turn it back on. A new symbol or
  timeframe starts with it on.
- **L** switches the axis between linear and logarithmic (remembered).
- **The clock** shows the time left in the current bar under the last-price label
  (remembered). Crypto and intraday bars close when the next one opens. Daily,
  weekly and monthly stock and FX bars close at the end of the New York session:
  20:00 for stocks (after-hours included, as in the bars), 17:00 for FX; a week on
  Friday, a month on its last weekday (holidays are not known). With extended hours
  hidden, an intraday stock bar closes at 16:00 at the latest. Nothing shows once
  that time has passed, e.g. at the weekend.

In log mode everything is placed through the same scale, so nothing moves off its
price:

- Indicator values are computed from prices, never from logs, and are the same
  numbers in both modes.
- A trend line is straight on screen in whichever mode is active, between the
  same two anchors. A line that touches a series of lows in log mode will
  therefore not touch them in linear mode, and the reverse.
- Boxes and horizontal lines keep their prices.
- Volume profile rows are equal in price, so in log mode they are thinner towards
  the top.
- The axis labels in log mode are uneven values (32,500 / 14,500 / 7,000). The
  chart library picks them; TradingView's are uneven too.

## Extended hours (stocks)

The **EXT** button on the right of the toolbar, after "Data: …" (stocks only,
remembered), shows or hides pre-market and after-hours trading on intraday charts.
It is off by default:

- Off: bars hold 09:30-16:00 New York trading only, counted from the open. 1h bars
  open at 09:30, 10:30 ... 15:30 (the last is a half hour); 4h bars at 09:30 and
  13:30. Indicators, the live bar and the volume profile use those hours only.
- On: every trade the provider has, on the usual bar edges (1h on the hour, 4h on
  00:00, 04:00 ... UTC).
- Daily, weekly and monthly bars are the same either way. Holidays and early
  closes are not known; such a day simply has fewer bars.

## Live updates

The last candle and the indicator lines move as trades happen, and a new candle
starts at each timeframe boundary. The toolbar shows **● Live** while the stream
runs.

- If the stream fails, the chart refreshes the last bars every 5 seconds instead
  and shows **● Polling**; hover it for the reason. It tries the stream again
  every minute.
- Several browser tabs on the same symbol and timeframe share one upstream
  connection.
- A volume profile is computed when it is drawn and does not follow live trades.
  Drag an edge to refresh it.

## Running in Docker

One container runs the whole app in the background; the backend serves the built
page. The image is `ghcr.io/afirooz/monkcharts`, about 22 MB to download, for
Intel/AMD and ARM processors (Apple silicon included). All it needs is
`compose.yaml`, which can sit in any folder. These commands put it next to your work:

```sh
curl -fsSL --create-dirs -o ~/.config/monkcharts/compose.yaml https://raw.githubusercontent.com/AFirooz/monkcharts/main/compose.yaml
docker compose -f ~/.config/monkcharts/compose.yaml up -d
```

The other commands, as run from that folder (`cd ~/.config/monkcharts`).

| To | Run |
| --- | --- |
| Start it, or apply a changed `compose.yaml` | `docker compose up -d` |
| Update to the newest version | `docker compose pull && docker compose up -d` |
| See what it says | `docker compose logs -f` |
| Stop it until you start it again | `docker compose stop` |
| Stop it and remove the container | `docker compose down` |

- The app is at <http://monkcharts.localhost> or <http://tradingview.localhost>. Names
  that end in `.localhost` always lead to your own machine, so there is nothing to
  set up. The app answers to these two only, not to `127.0.0.1`; the list is
  `MONKCHARTS_HOSTS` in `compose.yaml`.
- It uses port 80, so that the address needs no number. If another program has that
  port, the container does not start: change `80` in `compose.yaml` to, say, `24278`
  and open `http://monkcharts.localhost:24278`. Keep `127.0.0.1:` in front of it:
  without it, anyone on your network could open the app.
- It starts again after a reboot once Docker itself is running. With Docker
  Desktop, turn on **Settings → General → Start Docker Desktop when you sign in**.
- Your work stays in `~/.config/monkcharts` on your machine (`workspace.json`,
  `user.json`), so removing the container or the image loses nothing. To keep it
  somewhere else, change the path in front of `:/app/data` in `compose.yaml`.
- Provider keys are entered in the app and kept in a volume of Docker's own,
  `monkcharts_keys` (see [Provider setup](#provider-setup)). Updating keeps them;
  `docker compose down -v` deletes them. No `.env` is read in Docker.
- Which provider serves each asset class is built into the image (`config.toml` in
  the repo). To change it, save your own `config.toml` next to `compose.yaml`, add
  `- ./config.toml:/app/config.toml:ro` under `volumes`, and run
  `docker compose up -d`.
- On Linux the app runs as user 1000. If `id -u` prints another number, add
  `user: "<that number>"` under `app:` in `compose.yaml`, and hand it the keys
  volume once: `docker compose run --rm --user 0 app chown <that number> /app/keys`.
- The date in an exported file's name is the UTC date.
- With a clone of the repo, `make image` builds the image from your code under the
  same name, so `docker compose up -d` runs your build; `docker compose pull` goes
  back to the published one. `make dev` keeps its own work (`data/`) and keys
  (`.env`) in the clone.

## How it is put together

```
frontend (TypeScript, Lightweight Charts)
    |  /api
backend/api        REST routes
backend/services   paging, cache, timeframe aggregation
backend/core       Instrument, Bar, DataProvider protocol, registry
backend/providers  one file per data source
```

Everything above `backend/providers/` knows only the asset class (`equity`, `fx`,
`crypto`), never the provider. `config.toml` maps each asset class to one
provider, so swapping a data source is a config change:

```toml
[providers]
crypto = "coinbase"
equity = "alpaca"
fx     = "oanda"
```

An asset class whose provider is not built or not set up is greyed out in the UI.
Provider keys are entered in the app and saved by the backend: in Docker's own
storage, or in `.env` when running from source. Neither is ever committed.

The app is reachable from this machine only (`127.0.0.1`, also in Docker). It holds
provider keys and has no login of its own, so do not expose it to a network.

## Provider setup

| Provider | Asset class | Needs | State |
| --- | --- | --- | --- |
| Coinbase | Crypto | Nothing | Working |
| Alpaca | Stocks and ETFs | API key ID and secret (free plan is enough) | Working |
| OANDA | FX | Demo account token | Working |
| Schwab | Stocks and ETFs | OAuth app key and secret | Not planned: Alpaca covers stocks and ETFs |
| FOREX.com | FX | Username, password, AppKey | Not planned: OANDA covers FX |

Keys are entered in the app: open **Workspace → Provider keys…**, fill in the
provider's boxes and press **Save**. The page loads again and the asset class is
there.

- In Docker the keys are saved in a volume that Docker itself keeps
  (`monkcharts_keys`), not among your files, so no backup or sync picks them up.
  They are not encrypted: whoever may run `docker` on your machine can read them.
  Paper and demo account keys keep the stakes low.
- From source they are saved in `.env` in the clone, readable by you only: the
  same file you can fill in by hand (copy `.env.example`). The dialog changes only
  the lines of its own keys. After a change by hand, restart `make dev`.
- A saved key is never shown again. Its box says that one is saved; typing
  replaces it, and **Remove saved keys** deletes it. A wrong key is found out when
  prices are next asked for: the chart says that the provider rejected it.
- A key set in the environment itself (`export ALPACA_API_KEY_ID=…`) wins over
  a saved one, and the dialog shows it locked.

### Coinbase

No setup. `crypto = "coinbase"` is the default.

### Alpaca

1. Sign up at <https://alpaca.markets> (the free plan is enough; no funding needed).
2. In the dashboard, open the paper trading account, find **API Keys** and
   generate a key. The secret is shown once.
3. In the app, open **Workspace → Provider keys…** and paste both under Alpaca
   (in `.env`: `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY`).

Paper and live account keys both work.

### OANDA

1. Open a free demo (fxTrade Practice) account at <https://www.oanda.com>. No
   funding needed.
2. Log in, open **Manage API Access** in your account settings and generate a
   personal access token. Copy it.
3. In the app, open **Workspace → Provider keys…** and paste it under OANDA
   (in `.env`: `OANDA_API_TOKEN`).
   - **Account type** is `practice` unless you choose `live`; use `live` only with
     a live account's token (`OANDA_ENV`).
   - If the token can see several accounts, the first is used for the pair list
     and live prices; **Account ID** picks another (`OANDA_ACCOUNT_ID`).

The app only reads prices: every request to OANDA is a GET, and nothing is sent
to the account.

## Provider notes

Where a provider's real behaviour differs from PLAN.md, or limits what the app shows.

### Coinbase

- **Volume is Coinbase's only**, roughly 5% of global spot trading. A volume
  profile built on it shows where Coinbase traded, not the whole market.
- Native timeframes are 1m, 5m, 15m, 1h and 1d. The app builds 4h from 1h, and
  W and M from 1d. Weekly bars start on Monday 00:00 UTC; monthly bars on the 1st
  of the month, 00:00 UTC.
- 1m is not on the toolbar; the volume profile still uses 1m bars.
- Candles for intervals with no trades are missing, not zero-filled. Thin pairs
  show gaps.
- `start` and `end` must be sent as ISO 8601 strings. Epoch numbers before about
  2001 are rejected with `400 Invalid start`.
- At most 300 candles per request and 10 requests per second, so the first load
  of a long range takes a few seconds (W or M: about 2 s, 17 requests). Closed bars are
  then kept in memory until the backend restarts.
- Live bars are built from the public WebSocket feed's `matches` channel (one
  message per trade), starting from the current REST candle. Trades in the
  moment between the two can be missed or counted twice, so the live candle's
  volume can differ slightly from the candle after a reload.
- A new candle appears with the first trade after the boundary, as in the REST
  data, where intervals with no trades are missing.

### Alpaca

- **History is SIP** (every US exchange), split-adjusted, not dividend-adjusted.
  The free plan only serves SIP data older than 15 minutes, so the newest bar and
  the last 15 minutes come from IEX, a single exchange with a small share of
  volume. That stretch shows too little volume until it is 15 minutes old;
  reload to fill it from SIP.
- **Live updates are IEX trades**, so the live candle's volume is understated in
  the same way, and it moves only every few seconds even on AAPL. The free plan
  allows one live connection, shared by every chart in the app; while another
  app streams with the same keys, the chart falls back to polling.
- Daily bars are shown on their New York date. Today's daily candle is built
  from minute bars, so it includes pre-market and after-hours trades until the
  day is over; Alpaca's own daily bar counts those in volume only.
- With extended hours on, 4h bars are built from 1h bars on fixed UTC hours
  (00:00, 04:00 ...); off (the default), 1h and 4h bars are built from 15m bars
  from the 09:30 open. See "Extended hours". Weekly bars start on Monday.
- The free plan allows 200 requests a minute. History goes back to January 2016.

### OANDA

- **Mid prices**, the middle of bid and ask, as OANDA's own charts default to.
- **Volume is tick volume**: OANDA's count of price changes, not traded size.
  The volume profile says "tick volume".
- **Daily bars follow the FX day**, 17:00 to 17:00 New York, and show on the date
  the day ends on: Sunday evening's trading is part of Monday's bar. Weekly and
  monthly bars are built from those.
- 4h bars are built from 1h bars on fixed UTC hours (00:00, 04:00 ...), not from
  17:00 New York.
- Only currency pairs are listed; OANDA's metals (gold, silver) and CFDs are left
  out.
- **Live bars** move with the price stream's mid prices (at most four updates a
  second). Every 10 seconds the live bar is replaced by OANDA's candle, so its
  range and volume match a reload; between those, its volume runs behind.

### Prices are never changed

Bars reach the chart, the indicators and the volume profile exactly as the
provider sent them. Exchanges occasionally publish an impossible trade, and
those show too:

- Coinbase's BTC/USD bar for 2017-04-15 has a low of 0.06 between an open and
  close near 1,175.
- Alpaca's NVDA daily bar for 2024-06-10, the first day after the 10-for-1
  split, has a high of 195.95 against a close of 121.79.

No rule can reliably tell a bad print from a real spike, so the app does not
try. The one thing it does is in the view: when fitting the price axis, it
ignores a wick more than 10 times beyond both the bar's open and its close, so
one such bar does not flatten a log chart. The wick is still drawn and runs off
the edge of the pane. An indicator on lows or a volume profile across such a
bar uses the price as sent.

### Time display

Clock times show in your browser's time zone. Dates on the time axis are UTC
dates, and daily and weekly bars carry their UTC date, so on a 24-hour market
the day mark sits at 00:00 UTC (19:00 or 20:00 in New York), where the daily
candle starts. The crosshair label on intraday charts shows the local date and
time.
