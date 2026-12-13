# Lightweight Charts v5, and no UI framework

The chart is drawn with TradingView's Lightweight Charts v5 (Apache 2.0). The rest of the page is plain TypeScript and DOM with no UI framework. Lightweight Charts has no indicators and no drawing tools, so everything on top of the candles is ours, built on its series primitives and panes. TradingView's Advanced Charts has both built in, but it is proprietary and not offered for personal projects.

A UI framework was left out because the page is one chart, two toolbars and a panel. Adding one needs the owner's approval.

## Consequences

- The licence asks for the attribution text in `NOTICE` and a link to TradingView on a page users see. The chart's attribution logo is that link; if it is ever turned off, a visible link goes in the app in the same change.
- Some behaviour belongs to the library and has no option: where the log scale puts its tick labels, and day marks on UTC boundaries (ADR 0004).
