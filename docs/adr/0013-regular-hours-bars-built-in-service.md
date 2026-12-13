# Regular-hours stock bars are built in the bars service, from the 09:30 open

With extended hours off (the default), intraday stock bars are built in the bars service from the provider's native bars: only 09:30 to 16:00 New York, bucketed from the open (1h: 09:30 to 15:30, the last a half hour; 4h: 09:30 and 13:30). The first bar of the day is then a full bar that starts at the open. Indicators and the volume profile are computed on the same bars the chart shows.

It is done in the service, not by asking the provider for regular-hours bars, so it works for any stock provider (ADR 0001) and both modes share one cache of native bars (ADR 0003).

## Consequences

- Daily and longer bars are the same in both modes.
- Regular or extended is a setting of the view (`session=regular|extended` on the API), not something stored with the data.
- There is no holiday or early-close calendar: such a day simply has fewer bars.
