// Smoothed Moving Average: Wilder's smoothing, TradingView's ta.rma. Our own maths,
// kept as the test reference for the `smma` script in scripts/moving-averages.ts (PLAN.md F10).
// Seeded with the simple average of the first `length` values, then
// smma = (prev * (length - 1) + value) / length.
//
// It is recursive, so the result depends on where the bars start. Compute it over
// every loaded bar; values near the start of history differ from a longer history.

import type { Bar } from '../api/client';
import { sourceValue, type Point, type Source } from './common';

export function smma(bars: Bar[], length: number, source: Source = 'close'): Point[] {
  const out: Point[] = [];
  if (length < 1 || bars.length < length) return out;
  let value = 0;
  for (let i = 0; i < length; i++) value += sourceValue(bars[i]!, source);
  value /= length;
  out.push({ time: bars[length - 1]!.time, value });
  for (let i = length; i < bars.length; i++) {
    value = (value * (length - 1) + sourceValue(bars[i]!, source)) / length;
    out.push({ time: bars[i]!.time, value });
  }
  return out;
}
