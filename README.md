# chartdesk

A personal charting app that runs on your own machine and your own data accounts:
candlesticks for stocks, FX and crypto, with indicators, drawing tools and a
drag-to-draw fixed range volume profile.

![BTC/USD daily chart in demo mode, with made-up prices](docs/screenshot.png)

**Status: milestone 1 of 10.** The chart, symbol search, seven timeframes, the
log scale and history scrolling work on Coinbase data. Indicators, drawings, the
volume profile, live updates and the other providers are not built yet. The full
plan is in [PLAN.md](PLAN.md).

## Quick start (no keys needed)

Requires [uv](https://docs.astral.sh/uv/), Node 20.19+ or 22.12+, and `make`.

```sh
git clone <this repo>
cd <this repo>
make dev
```

Open <http://127.0.0.1:5173>. BTC/USD loads from Coinbase's public API.

- If port 8000 is already in use, run `make dev BACKEND_PORT=8010` instead.
- `make test` runs the backend and frontend tests. `make lint` runs ruff and the type check.
- To run with no network at all, set `crypto = "fake"` in `config.toml`. The fake
  provider draws made-up prices and also serves `equity` and `fx`.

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
Secrets go in `.env` (copy `.env.example`); `.env` is never committed.

The backend listens on `127.0.0.1` only. It will hold broker credentials and has
no login of its own, so do not expose it to a network.

## Provider setup

| Provider | Asset class | Needs | State |
| --- | --- | --- | --- |
| Coinbase | Crypto | Nothing | Working |
| Alpaca | Stocks and ETFs | API key ID and secret | Not built yet (milestone 6) |
| OANDA | FX | Demo account token | Not built yet (milestone 7) |
| Schwab | Stocks and ETFs | OAuth app key and secret | Not built yet (milestone 8) |
| FOREX.com | FX | Username, password, AppKey | Not built yet (milestone 9) |

### Coinbase

No setup. `crypto = "coinbase"` is the default.

## Provider notes

Where a provider's real behaviour differs from PLAN.md, or limits what the app shows.

### Coinbase

- **Volume is Coinbase's only**, roughly 5% of global spot trading. A volume
  profile built on it shows where Coinbase traded, not the whole market.
- Native timeframes are 1m, 5m, 15m, 1h and 1d. The app builds 4h from 1h and 1w
  from 1d. Weekly bars start on Monday 00:00 UTC.
- Candles for intervals with no trades are missing, not zero-filled. Thin pairs
  show gaps.
- `start` and `end` must be sent as ISO 8601 strings. Epoch numbers before about
  2001 are rejected with `400 Invalid start`.
- At most 300 candles per request and 10 requests per second, so the first load
  of a long range takes a few seconds (1w is about 15 requests). Closed bars are
  then kept in memory until the backend restarts.
- Live updates are not built yet (milestone 5). Reload to refresh the last candle.

### Time display

Clock times show in your browser's time zone. Dates on the time axis are UTC
dates, and daily and weekly bars carry their UTC date, so on a 24-hour market
the day mark sits at 00:00 UTC (19:00 or 20:00 in New York), where the daily
candle starts. The crosshair label on intraday charts shows the local date and
time.

## Not affiliated, not advice

This project is not affiliated with, endorsed by or supported by Coinbase,
Alpaca, OANDA, Charles Schwab, FOREX.com, TradingView or any other company. You
bring your own accounts and keys, and you are responsible for following each
provider's terms, including their limits on redistributing market data. Nothing
here is financial advice. The app does not place orders and never will.

## Licence

MIT; see [LICENSE](LICENSE). Charts are drawn with TradingView
[Lightweight Charts™](https://github.com/tradingview/lightweight-charts)
(Apache 2.0); see [NOTICE](NOTICE).
