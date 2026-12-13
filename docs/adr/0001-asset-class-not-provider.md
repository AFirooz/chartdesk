# Product code knows the asset class, never the provider

The owner's data sources change over time (Schwab and FOREX.com were planned; Alpaca and OANDA are in use), so the frontend, the API routes and the services see only `Instrument`, `Bar` and `AssetClass`. Only `backend/providers/` and `backend/core/registry.py` may import a provider or branch on its name. `config.toml` maps each asset class to one provider, so swapping a provider is a config change, never a code change.

What really differs between stocks, FX and crypto (trading hours, real or tick volume, price precision) is stated on the `Instrument`. Product code branches on that, not on where the data came from.

## Consequences

- Each provider owns its symbol format, paging, rate limits, retries and login. None of it appears in the `DataProvider` protocol.
- A timeframe a provider lacks (4h, weekly, monthly) is built in the bars service from a finer native one. Providers do not aggregate; the one exception is in ADR 0012.
- The symbol list's prices come from the two newest daily bars through the bars service, not from a quote method on the protocol, so "change" means the same thing in the list and on the chart.
- Changing the protocol needs the owner's approval. Adding Alpaca was the test of it: nothing changed outside `providers/`, `registry.py` and the config.
- Known exception: the symbol list polls stock prices every 15 s (`frontend/src/ui/quote-poller.ts`), a number that follows Alpaca's quota but is set per asset class. Look at it again when another stock provider is configured.
