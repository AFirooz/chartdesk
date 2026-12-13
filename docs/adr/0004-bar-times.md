# Times are UTC epoch seconds, and a day bar sits at 00:00 UTC of its trading date

Every time that crosses a layer is UTC epoch seconds, and a bar's time is its open. A daily bar is the exception to "its open": it sits at 00:00 UTC of the trading date it belongs to, whenever it really opened. Alpaca's daily bar opens at midnight New York and is moved to 00:00 UTC of that New York date. OANDA's FX day runs from 17:00 New York to 17:00 and is put on the date it ends, as TradingView shows FX days.

One date per day bar, the same for every provider, means that weekly and monthly bars can be built by UTC calendar, a drawing anchored on a day stays on that day, and the time axis shows the right date in any time zone.

## Consequences

- Each provider converts between this label and the real instant. Nothing outside the provider does.
- The bar that holds "now" can carry a time ahead of the clock (an FX day after 17:00 New York), so the bars service asks for bars up to one base bar past now.
- Dates on the time axis are UTC dates; clock times are shown in the browser's zone. Lightweight Charts puts its day, month and year marks on UTC boundaries, so local dates there read wrong.
- A month is not a fixed number of seconds. `frontend/src/chart/step.ts` and the backend's bucket functions step by calendar month.
- There is no holiday or early-close calendar. The bar countdown and regular hours (ADR 0013) use fixed New York times.
