// Smoothed Moving Average: Wilder's smoothing, TradingView's ta.rma.
// Seeded with the simple average of the first `length` values, then
// smma = (prev * (length - 1) + value) / length.
//
// It is recursive, so the result depends on where the bars start. Compute it over
// every loaded bar; values near the start of history differ from a longer history.

import type { Bar } from '../api/client';
import { line, sourceValue, type IndicatorDef, type Point, type Source } from './common';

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

export const SMMA: IndicatorDef = {
  type: 'smma',
  name: 'Smoothed Moving Average (SMMA)',
  inputs: [
    { key: 'length', label: 'Length', kind: 'int', default: 7, min: 1, max: 2000 },
    { key: 'source', label: 'Source', kind: 'source', default: 'close' },
  ],
  lines: [{ key: 'smma', label: 'SMMA', default: line('#4caf50', 2) }],
  // After 7 lengths the seed's weight is (1 - 1/n)^(7n), under 0.1%.
  warmup: (inputs) => (inputs.length as number) * 7,
  title: (inputs) => `SMMA ${inputs.length} ${inputs.source}`,
  compute: (bars, inputs) => ({
    smma: smma(bars, inputs.length as number, inputs.source as Source),
  }),
};
