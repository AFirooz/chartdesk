# Read-only market data, on this machine only

The app reads market data and does nothing else. It never places an order and never calls an account or trading endpoint, even though the owner's provider keys may be able to trade. The app is reachable on `127.0.0.1` only, because it holds broker credentials and has no login of its own.

Amended 2026-12-15: Docker was out of scope; the owner asked for it. It is a second way to run the app on this machine, not a way to host it.

Amended 2026-12-17: the image is published (`ghcr.io/afirooz/monkcharts`), so that the app runs without a clone, and keys can be entered in the app (ADR 0015). Both at the owner's request.

## Consequences

- User accounts, cloud hosting and a mobile layout are out of scope. Exposing the backend to a network is unsafe by design.
- In Docker the backend listens on `0.0.0.0` inside the container, so `compose.yaml` is what keeps it on this machine: it publishes the port on `127.0.0.1` only, and a test checks it. Neither `.env` nor the owner's work and saved keys ever go into the image.
- A provider that can trade is held to GETs on known market-data paths, and a test checks it (OANDA).
- Credentials are not stored or sent anywhere new without the owner's approval.
- No workarounds for regional blocks.
