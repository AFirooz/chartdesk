# No real market data in the repo; tests run offline on made-up bars

Exchanges and brokers restrict redistribution and this repo is public, so no real price is committed: no cached bars, no recorded API responses, no screenshot of real prices. Tests use each provider's real response shape with made-up numbers through a mock HTTP transport, and a fake provider that generates the same bars every run. No test touches the network.

## Consequences

- The fake provider lives with the tests but is registered as `"fake"` in `backend/core/registry.py`, so `crypto = "fake"` in `config.toml` runs the whole app offline. The README's screenshots are taken that way.
- TradingView cannot be an automated reference, because comparing against it needs real prices. The owner checks the look by hand.
- The indicator snapshot (ADR 0006) is over made-up bars for the same reason.
