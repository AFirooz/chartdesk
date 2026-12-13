# Indicator maths comes from the trading-signals library, recomputed from scratch

The owner wanted a collection of indicators that nobody here has to define or maintain one by one (2026-12-10). The maths comes from `trading-signals` (MIT, no runtime dependencies, pinned to an exact version). Each of the 121 indicators is a short TypeScript script that declares its inputs, lines and placement. One adapter (`s.run` in `frontend/src/indicators/script.ts`) sits between the bars and the library and holds no maths.

Indicators are recomputed from scratch over the loaded bars on every change. No state is kept between updates, so a live value cannot drift from a full recompute.

## Considered options

- **Our own maths per indicator.** It existed for LSMA, SMMA and Ichimoku and was removed on 2026-12-11. The library's definitions and names win, even where they differ from before (LSMA has no offset, Ichimoku no displacement and no Chikou).
- **`indicatorts`.** Fewer indicators (90 against 127).
- **Pine Script, or a scripting language in the app.** Skipped. Scripts are files in the repo, built with the app; nothing is evaluated at run time.
- **A second source (TA-Lib) to cross-check values.** Offered and skipped.

## Consequences

- Trust rests on one committed snapshot of every script's values over made-up bars. The library cannot change between upgrades, so a changed number means our layer changed. Upgrades are accepted as they come; the snapshot diff shows which indicators moved.
- Indicators that would change as more history loads, or that are not lines or histograms, are skipped (VWAP, ZigZag, TD Sequential). Cumulative ones (OBV, A/D) count from the first loaded bar.
- Where the library seeds an average differently from TradingView, the first bars differ. The chart loads extra history as warm-up so the visible part is settled.
