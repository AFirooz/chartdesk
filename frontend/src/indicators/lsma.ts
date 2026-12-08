// Least Squares Moving Average: the end point of a regression line fitted to the
// last `length` values. Same as TradingView's ta.linreg(source, length, offset).

import type { Bar } from '../api/client';
import { line, sourceValue, type IndicatorDef, type Point, type Source } from './common';

export function lsma(bars: Bar[], length: number, source: Source = 'close', offset = 0): Point[] {
  const out: Point[] = [];
  if (length < 2) return out;
  const n = length;
  // x runs 0..n-1 over the window, oldest first, so its sums are constants.
  const sumX = (n * (n - 1)) / 2;
  const sumXX = ((n - 1) * n * (2 * n - 1)) / 6;
  const denominator = n * sumXX - sumX * sumX;
  for (let i = n - 1; i < bars.length; i++) {
    let sumY = 0;
    let sumXY = 0;
    for (let x = 0; x < n; x++) {
      const y = sourceValue(bars[i - n + 1 + x]!, source);
      sumY += y;
      sumXY += x * y;
    }
    const slope = (n * sumXY - sumX * sumY) / denominator;
    const intercept = (sumY - slope * sumX) / n;
    out.push({ time: bars[i]!.time, value: intercept + slope * (n - 1 - offset) });
  }
  return out;
}

export const LSMA: IndicatorDef = {
  type: 'lsma',
  name: 'Least Squares Moving Average (LSMA)',
  inputs: [
    { key: 'length', label: 'Length', kind: 'int', default: 25, min: 2, max: 2000 },
    { key: 'offset', label: 'Offset', kind: 'int', default: 0, min: -500, max: 500 },
    { key: 'source', label: 'Source', kind: 'source', default: 'close' },
  ],
  lines: [{ key: 'lsma', label: 'LSMA', default: line('#ab47bc', 2) }],
  title: (inputs) =>
    `LSMA ${inputs.length} ${inputs.source}${inputs.offset ? ` offset ${inputs.offset}` : ''}`,
  compute: (bars, inputs) => ({
    lsma: lsma(bars, inputs.length as number, inputs.source as Source, inputs.offset as number),
  }),
};
