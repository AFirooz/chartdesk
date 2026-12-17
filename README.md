# monkcharts

A charting app for crypto, stocks and FX that runs on your own computer. It is
free and open source, and your charts stay in a file on your own disk.

![BTC/USD daily chart with two moving averages, a volume pane, a volume profile and the symbol list, in demo mode](docs/screenshot.png)

## Why

I chart as a hobby. As TradingView tightened the limits on its free plan, I lost access to analysis I had already done unless I paid. So I built the parts I use myself, on top of an open-source charting library.

It is not a trading platform. It shows charts, and it will never place an order.

If a tool you need is missing, or you find a bug, please [open an issue](https://github.com/AFirooz/monkcharts/issues).

## What it does

- Candlestick charts from 5-minute to monthly bars, updating live
- 121 indicators, drawn over the price or in their own panes
- Drawings: trend lines, horizontal lines, boxes and a fixed range volume profile
- A symbol list with live prices, and notes for each symbol
- Two themes (Dark and Mono), a log scale, and pre- and after-market hours for stocks
- Everything you do is saved to one file that you can back up or move

Prices come from Coinbase for crypto, Alpaca for stocks and OANDA for FX. Crypto
needs no account at all; the other two need a free one.

A few more views, each in the Dark and Mono themes:

| Dark | Mono |
| --- | --- |
| ![NVDA daily chart with Bollinger Bands, RSI and MACD panes, and a note](docs/screenshot-stocks.png) | ![The same NVDA chart in the Mono theme](docs/screenshot-stocks-mono.png) |
| ![EUR/USD 4h chart with a trend line, a box and a horizontal line](docs/screenshot-drawings.png) | ![The same EUR/USD chart in the Mono theme](docs/screenshot-drawings-mono.png) |
| ![ETH/USD daily chart with an Ichimoku cloud and the indicator list open](docs/screenshot-indicators.png) | ![The BTC/USD chart from the top of this page in the Mono theme](docs/screenshot-mono.png) |

> The prices in these screenshots are made up, because the providers don't allow publishing theirs.

## Quick start

### Run it with Docker

You need [Docker](https://docs.docker.com/get-docker/) and nothing else: there is nothing to clone or build.

```sh
curl -fsSL --create-dirs -o ~/.config/monkcharts/compose.yaml https://raw.githubusercontent.com/AFirooz/monkcharts/main/compose.yaml
docker compose -f ~/.config/monkcharts/compose.yaml up -d
```

Then open <http://monkcharts.localhost>. A BTC/USD chart loads straight from Coinbase, with no keys to set up.

The app keeps running in the background, so it is there whenever you need it, and your work is saved in `~/.config/monkcharts`. The [guide](docs/guide.md#running-in-docker) covers stopping, updating and the rest.

### Run it from source

You need [uv](https://docs.astral.sh/uv/), Node 20.19+ or 22.12+, and `make`.

```sh
git clone https://github.com/AFirooz/monkcharts.git
cd monkcharts
make dev
```

Then open <http://127.0.0.1:5173>. Your work is saved in `data/` in the clone.

- If port 8000 is taken, run `make dev BACKEND_PORT=8010`.
- To try the app without a network, set `crypto = "fake"` in `config.toml` for made-up prices. The same works for `equity` and `fx`.

## Adding stocks and FX

Crypto works out of the box. For stocks and FX, open **Workspace → Provider keys…** in the app and enter the keys of the providers you want:

| Provider | Asset class | Needs |
| --- | --- | --- |
| Coinbase | Crypto | Nothing |
| Alpaca | Stocks and ETFs | Free account: API key ID and secret |
| OANDA | FX | Free demo account: API token |

The keys stay on your own machine and are sent to their provider and nowhere else. The [guide](docs/guide.md#provider-setup) walks through each setup and lists each provider's limits.

The app has no login, so it is only reachable from your own machine (`127.0.0.1`) and is never exposed to a network.

## How it works

The frontend runs in your browser and only ever talks to the backend on your
machine. The backend fetches prices from the providers and keeps your saved
work.

In the two diagrams below, an arrow points from the part that asks to the part
that answers, and the green boxes are the parts everything else relies on. Only
the main paths are drawn.

**The frontend** is everything on screen: the chart, indicators, drawings and
panels.

![The frontend files: main.ts wires the toolbar, indicators, chart and drawings; they save through storage.ts and reach the backend through api/client.ts](docs/architecture-frontend.svg)

**The backend** fetches the prices. Each provider has its own file.

![The backend files: routes.py calls the streams, volume profile, quotes and workspace services; bars.py reaches the providers through one protocol](docs/architecture-backend.svg)

## Documentation

- The [guide](docs/guide.md) explains every feature and has notes on each provider.
- [PLAN.md](PLAN.md) is the design and build plan.
- [docs/adr](docs/adr/) records why the main design decisions were made.

## Not affiliated, not advice

This project is not affiliated with, endorsed by or supported by Coinbase,
Alpaca, OANDA, Charles Schwab, FOREX.com, TradingView or any other company. You
bring your own accounts and keys, and following each provider's terms is up to
you, including their limits on redistributing market data. Nothing here is
financial advice.

## Licence

[GNU AGPL 3.0 only](LICENSE). Every copy and every work based on it must keep [NOTICE](NOTICE) and credit the original author, AFirooz. The author may release later versions under a different licence. Use it at your own risk: it comes with no warranty.

Charts are drawn with TradingView [Lightweight Charts™](https://github.com/tradingview/lightweight-charts) (Apache 2.0); see [NOTICE](NOTICE).
