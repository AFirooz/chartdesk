// The price range the axis fits to, ignoring wicks that are bad prints.
//
// Prices are never changed: bars, indicators and volume profiles use exactly what the
// provider sent. But one impossible wick (Coinbase BTC/USD 2017-04-15: a low of 0.06
// between an open and a close near 1,175) would flatten a log chart, so a wick more
// than SPIKE times beyond both the open and the close is left out of the axis fit.
// It is still drawn, and runs off the edge of the pane.

import type { Bar } from '../api/client';

export const SPIKE = 10;

/**
 * The low-to-high range of bars[from..to] with spike wicks cut back to the candle
 * body, or null when no bar in that range has one (the chart's own fit is then right).
 */
export function fitWithoutSpikes(
  bars: Bar[],
  from: number,
  to: number,
): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  let cut = false;
  const last = Math.min(to, bars.length - 1);
  for (let i = Math.max(from, 0); i <= last; i++) {
    const bar = bars[i]!;
    const bodyLow = Math.min(bar.open, bar.close);
    const bodyHigh = Math.max(bar.open, bar.close);
    let low = bar.low;
    let high = bar.high;
    if (low * SPIKE < bodyLow) {
      low = bodyLow;
      cut = true;
    }
    if (high > bodyHigh * SPIKE) {
      high = bodyHigh;
      cut = true;
    }
    if (low < min) min = low;
    if (high > max) max = high;
  }
  return cut ? { min, max } : null;
}
