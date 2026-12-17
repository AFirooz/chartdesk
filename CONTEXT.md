# monkcharts

A personal charting app: one owner looks at stocks, FX and crypto on their own machine, with market data from their own accounts. This file is the project's vocabulary and nothing else; decisions are in `docs/adr/`.

## Language

### Market data

**Owner**:
The one person who runs the app, with their own data accounts and their own saved work.
_Avoid_: Customer, account holder

**Asset class**:
Stocks, FX or crypto. It is the only difference between markets that the product acts on.
_Avoid_: Market, instrument type

**Provider**:
An outside service that supplies market data for an asset class.
_Avoid_: Broker, exchange, feed, vendor ("data source" is only the label shown on screen)

**Instrument**:
One tradable thing in an asset class, with the facts that describe it: name, price precision, kind of volume and trading hours.
_Avoid_: Asset, product, security

**Symbol**:
The name of an instrument, the same whichever provider serves it: `AAPL`, `EUR/USD`, `BTC/USD`. A provider's own spelling is a **native symbol**.
_Avoid_: Ticker, pair

**Bar**:
The open, high, low, close and volume of one instrument over one period, identified by its time.
_Avoid_: Candle (a candle is one way to draw a bar), OHLC, tick

**Timeframe**:
The length of the period one bar covers, from 1 minute to a month.
_Avoid_: Interval, resolution, period

**Native timeframe**:
A timeframe a provider supplies bars for directly.

**Built timeframe**:
A timeframe whose bars are folded from finer bars: first open, highest high, lowest low, last close, summed volume.
_Avoid_: Aggregated, resampled, synthetic

**Trading date**:
The calendar date a daily bar belongs to, whatever instant that day's trading opened.
_Avoid_: Session date, bar date

**Current bar**:
The bar whose period holds the present moment. It keeps changing until that period ends.
_Avoid_: Live bar, last candle, open bar

**Settled bar**:
A bar its provider will no longer change. A bar whose period has ended is not always settled yet.
_Avoid_: Closed bar, final bar, complete bar

**Bad print**:
A price inside a provider's bar that no believable trade explains.
_Avoid_: Outlier, glitch, spike (a spike may be real)

**Real volume**:
The number of units traded, on one exchange or across exchanges.

**Tick volume**:
The number of price updates at one broker, used for FX because spot FX has no central record of trades.
_Avoid_: Volume (unqualified, for FX)

**Trading hours**:
When an instrument trades: exchange hours with nights and weekends closed (stocks), around the clock on weekdays (FX), or always (crypto).
_Avoid_: Session (it also means a login and a browser visit)

**Regular hours**:
For stocks, 09:30 to 16:00 New York.
_Avoid_: RTH, market hours, core session

**Extended hours**:
For stocks, pre-market and after-hours trading: everything outside regular hours.
_Avoid_: ETH, EXT (the button's label only)

**Demo prices**:
Made-up bars the app generates itself, for running offline, for tests and for screenshots.
_Avoid_: Fake data, mock data, sample data

### The chart

**Indicator**:
A calculation over bars, shown as lines or histograms. Each one on a chart has its own inputs and line styles.
_Avoid_: Study, overlay, signal

**Indicator script**:
The definition of one kind of indicator: its inputs, its lines and where it is drawn.
_Avoid_: Plugin, formula, strategy (a strategy would also trade)

**Warm-up**:
The bars an indicator needs before its values can be trusted.
_Avoid_: Lookback, burn-in

**Price pane**:
The main part of the chart, where bars, drawings and price-scale indicators are shown.
_Avoid_: Main chart, main pane

**Pane**:
A strip under the price pane with its own scale, holding one indicator that is not measured in price.
_Avoid_: Subchart, panel (the panel is the symbol list's)

**Drawing**:
Something the owner places on the price pane by hand: a trend line, horizontal line, box or volume profile.
_Avoid_: Annotation, object, shape, tool (a tool makes a drawing)

**Anchor**:
A time and a price that fix one point of a drawing to the chart.
_Avoid_: Point, handle (a handle is what is dragged on screen), coordinate

**Volume profile**:
A drawing that shows how much volume traded at each price over a time range the owner picks. Its full name is fixed range volume profile.
_Avoid_: FRVP (in prose), VPVR, histogram

**Row**:
One price band of a volume profile, with its up and down volume.
_Avoid_: Bin, bucket, level

**Point of control (POC)**:
The row of a volume profile with the most volume.

**Value area**:
The rows around the point of control that together hold a set share of the profile's volume, 70% unless changed. Its top is the VAH and its bottom the VAL.

**Theme**:
A named look for the whole app: Dark or Mono.
_Avoid_: Skin, mode, colour scheme

### Saved work

**Symbol list**:
The owner's ordered list of instruments, shown in the panel on the right.
_Avoid_: Watchlist, favourites

**Note**:
The owner's free text about one instrument.
_Avoid_: Comment, annotation

**View**:
How the chart is shown: the instrument on screen, the scale and the toggles, and what each asset class and instrument last opened on.
_Avoid_: Layout, state

**Workspace**:
All of the owner's analyses: the symbol list and, for each instrument, its drawings, indicators, note and view.
_Avoid_: Layout, project, profile

**Default**:
Settings the owner saved for one kind of indicator or drawing, used for every new one. Defaults belong to the owner, not to the workspace.
_Avoid_: Preset, template

**Layout**:
A saved, named chart setup the owner could apply to any instrument. Planned, not built; what it holds is not decided.
_Avoid_: Template, workspace
