# Read-only market data, on this machine only

The app reads market data and does nothing else. It never places an order and never calls an account or trading endpoint, even though the keys in `.env` may be able to trade. The backend listens on `127.0.0.1` only and has no login of its own, because it holds broker credentials.

## Consequences

- User accounts, cloud hosting, Docker and a mobile layout are out of scope. Exposing the backend to a network is unsafe by design.
- A provider that can trade is held to GETs on known market-data paths, and a test checks it (OANDA).
- Credentials are not stored or sent anywhere new without the owner's approval.
- No workarounds for regional blocks.
