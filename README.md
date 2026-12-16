# chartdesk

A personal charting app for crypto, stocks and FX, running on your own machine
with your own data accounts.

![BTC/USD daily chart with two moving averages, a volume pane, a volume profile and the symbol list, in demo mode](docs/screenshot.png)

## Features

- Candlestick charts on 5m, 15m, 1h, 4h, daily, weekly and monthly bars, with live updates
- 121 indicators, on the chart or in panes below it
- Drawings: trend lines, horizontal lines, boxes and a fixed range volume profile
- A symbol list with prices and per-symbol notes
- Dark and Mono themes, log scale, and pre- and after-market hours shown or hidden for stocks
- Your work is saved in one file you can back up

Data comes from Coinbase (crypto, no keys needed), Alpaca (stocks) and OANDA (FX).

Stocks with indicator panes and notes, drawings on an FX chart, and the indicator
list, in the Dark and Mono themes:

| Dark | Mono |
| --- | --- |
| ![NVDA daily chart with Bollinger Bands, RSI and MACD panes, and a note](docs/screenshot-stocks.png) | ![The same NVDA chart in the Mono theme](docs/screenshot-stocks-mono.png) |
| ![EUR/USD 4h chart with a trend line, a box and a horizontal line](docs/screenshot-drawings.png) | ![The same EUR/USD chart in the Mono theme](docs/screenshot-drawings-mono.png) |
| ![ETH/USD daily chart with an Ichimoku cloud and the indicator list open](docs/screenshot-indicators.png) | ![The BTC/USD chart from the top of this page in the Mono theme](docs/screenshot-mono.png) |

The screenshots are in demo mode: the prices are made up, because the providers do
not allow publishing theirs.

## Quick start

Needs [uv](https://docs.astral.sh/uv/), Node 20.19+ or 22.12+, and `make`.

```sh
git clone https://github.com/AFirooz/chartdesk.git
cd chartdesk
make dev
```

Open <http://127.0.0.1:5173>. BTC/USD loads from Coinbase; no keys needed.

- Port 8000 in use? Run `make dev BACKEND_PORT=8010`.
- No network? Set `crypto = "fake"` in `config.toml` for made-up prices (`equity` and `fx` too).
- `make test` runs the tests; `make lint` runs the linters.

## Run it in the background

With [Docker](https://docs.docker.com/get-docker/) instead of uv and Node, from the
`chartdesk` folder:

```sh
mkdir -p data
docker compose up -d
```

Open <http://chartdesk.localhost>. It keeps running after you close the terminal and
starts again with Docker. It uses the same `.env`, `config.toml` and saved work
as `make dev`. Stopping, updating and the rest are in the
[guide](docs/guide.md#running-in-docker).

## Stocks and FX

Copy `.env.example` to `.env` and add the keys for the providers you use:

| Provider | Asset class | Needs |
| --- | --- | --- |
| Coinbase | Crypto | Nothing |
| Alpaca | Stocks and ETFs | Free account: API key ID and secret |
| OANDA | FX | Free demo account: API token |

Step-by-step setup and each provider's limits are in the
[guide](docs/guide.md#provider-setup). `.env` is never committed.

The app is reachable from this machine only (`127.0.0.1`) and has no login, so do
not expose it to a network.

## How it works

The frontend runs in the browser and talks only to the backend on your machine.
The backend gets the prices from the providers and keeps your saved work. Arrows
point from the part that asks or sends to the part that answers or receives;
green boxes are the parts the rest rely on. Only the main paths are drawn.

**The frontend.** Everything on screen: the chart, indicators, drawings and panels.

![The frontend files: main.ts wires the toolbar, indicators, chart and drawings; they save through storage.ts and reach the backend through api/client.ts](docs/architecture-frontend.svg)

**The backend.** Below the dashed line, each provider has its own file; nothing
above the line knows which one it is talking to.

![The backend files: routes.py calls the streams, volume profile, quotes and workspace services; bars.py reaches the providers through one protocol](docs/architecture-backend.svg)

## Documentation

The [guide](docs/guide.md) explains every feature: the symbol list, indicators,
drawings, the volume profile, themes, the price axis, extended hours, live
updates, where your work is saved, and provider notes. The design and build plan
is in [PLAN.md](PLAN.md), and the reasons behind the main design decisions are
in [docs/adr](docs/adr/).

## Not affiliated, not advice

This project is not affiliated with, endorsed by or supported by Coinbase,
Alpaca, OANDA, Charles Schwab, FOREX.com, TradingView or any other company. You
bring your own accounts and keys, and you are responsible for following each
provider's terms, including their limits on redistributing market data. Nothing
here is financial advice. The app does not place orders and never will.

## Licence

[GNU AGPL 3.0 only](LICENSE). Every copy and every work based on it must keep
[NOTICE](NOTICE) and credit the original author, AFirooz. The author may release
later versions under a different licence. Use it at your own risk: it comes with
no warranty.

Charts are drawn with TradingView
[Lightweight Charts™](https://github.com/tradingview/lightweight-charts)
(Apache 2.0); see [NOTICE](NOTICE).
