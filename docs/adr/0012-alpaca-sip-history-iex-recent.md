# Alpaca: SIP for history, IEX for the last 15 minutes

Alpaca's free plan gives all-exchange (SIP) bars only up to 15 minutes ago, and its live stream is one exchange (IEX). History is taken from SIP, because IEX carries under 2% of a day's volume in Alpaca's own example and a volume profile built on it is not usable. The bar that holds the 15-minute cut-off, and everything newer, is built in the provider from SIP minutes before the cut-off and IEX minutes and trades after it.

## Consequences

- Volume in the last 15 minutes is understated. That is accepted; it corrects itself as SIP catches up, which is why those bars are not settled and not cached (ADR 0003).
- This is the one place a provider combines bars (ADR 0001).
- A paid plan would remove the stitch.
