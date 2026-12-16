# No real market data in the repo; tests run offline on made-up bars

Exchanges and brokers restrict redistribution and this repo is public, so no real price is committed: no cached bars, no recorded API responses, no screenshot of real prices. Tests use each provider's real response shape with made-up numbers through a mock HTTP transport, and a fake provider that generates the same bars every run. No test touches the network.

Checked 2026-12-15, when the owner wanted real prices in the README screenshots: each provider's own terms rule out publishing them without its written consent, with no exception for screenshots, personal use or old data. The rule stays.

- **Alpaca** (Terms and Conditions): no Content, which includes market data, may be "republished, uploaded, posted, publicly displayed... without Alpaca's express prior written consent."
- **OANDA** (API License Agreement, August 2026): you will "not transmit, publish, disseminate, duplicate, display, disclose, offer, or otherwise provide, in any form whatsoever, the OANDA Trading System Rates to any third party."
- **Coinbase** (Market Data Terms of Use; the page refused automated reading, so this wording is from search results and is not verified): no display of the market data, or of charts derived from it, to a third party without prior written consent. Its developer docs say the terms apply to anyone using the public market data API, with or without a key.

Using the app for yourself is within all three; publishing what it shows is not.

## Consequences

- The fake provider lives with the tests but is registered as `"fake"` in `backend/core/registry.py`, so setting an asset class to `"fake"` in `config.toml` runs it offline. Every screenshot in `docs/` is taken that way, with all three asset classes on it.
- So that the screenshots look like a market, the fake provider starts each symbol from a round price near its real one and moves it as a made-up random walk. A round price level is public knowledge; no bar or path is copied from a provider.
- TradingView cannot be an automated reference, because comparing against it needs real prices. The owner checks the look by hand.
- The indicator snapshot (ADR 0006) is over made-up bars for the same reason.
