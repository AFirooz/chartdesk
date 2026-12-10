// Ichimoku Cloud, matching TradingView's built-in.
//
// Each line is a range midpoint: (highest high + lowest low) / 2 over a window.
// Span A and Span B are drawn `displacement - 1` bars ahead of the bar they are
// computed on, and Chikou `displacement - 1` bars back.

import type { Bar } from '../api/client';
import type { Step } from '../chart/step';
import { line, type IndicatorDef, type Point } from './common';

export interface IchimokuParams {
  conversion: number; // Tenkan window
  base: number; // Kijun window
  spanB: number; // Senkou Span B window
  displacement: number;
}

export interface IchimokuResult {
  tenkan: Point[];
  kijun: Point[];
  spanA: Point[];
  spanB: Point[];
  chikou: Point[];
}

/** Midpoint of the high-low range over the `length` bars ending at each bar; NaN before that. */
function midpoints(bars: Bar[], length: number): number[] {
  return bars.map((_, i) => {
    if (i < length - 1) return NaN;
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - length + 1; j <= i; j++) {
      high = Math.max(high, bars[j]!.high);
      low = Math.min(low, bars[j]!.low);
    }
    return (high + low) / 2;
  });
}

/**
 * `step` moves by the chart's bars. Times past the last bar are made by stepping
 * from it, which ignores market closures; acceptable for a projected cloud.
 */
export function ichimoku(bars: Bar[], params: IchimokuParams, step: Step): IchimokuResult {
  const result: IchimokuResult = { tenkan: [], kijun: [], spanA: [], spanB: [], chikou: [] };
  const shift = params.displacement - 1;
  const count = bars.length;
  if (count === 0) return result;
  const timeAt = (index: number): number =>
    index < count ? bars[index]!.time : step.add(bars[count - 1]!.time, index - count + 1);

  const tenkanValues = midpoints(bars, params.conversion);
  const kijunValues = midpoints(bars, params.base);
  const spanBValues = midpoints(bars, params.spanB);

  for (let i = 0; i < count; i++) {
    const time = bars[i]!.time;
    const tenkan = tenkanValues[i]!;
    const kijun = kijunValues[i]!;
    const spanB = spanBValues[i]!;
    if (!Number.isNaN(tenkan)) result.tenkan.push({ time, value: tenkan });
    if (!Number.isNaN(kijun)) result.kijun.push({ time, value: kijun });
    const ahead = timeAt(i + shift);
    if (!Number.isNaN(tenkan) && !Number.isNaN(kijun)) {
      result.spanA.push({ time: ahead, value: (tenkan + kijun) / 2 });
    }
    if (!Number.isNaN(spanB)) result.spanB.push({ time: ahead, value: spanB });
    if (i >= shift) result.chikou.push({ time: bars[i - shift]!.time, value: bars[i]!.close });
  }
  return result;
}

export const ICHIMOKU: IndicatorDef = {
  type: 'ichimoku',
  name: 'Ichimoku Cloud',
  inputs: [
    { key: 'conversion', label: 'Conversion line (Tenkan)', kind: 'int', default: 9, min: 1, max: 1000 },
    { key: 'base', label: 'Base line (Kijun)', kind: 'int', default: 26, min: 1, max: 1000 },
    { key: 'spanB', label: 'Leading span B', kind: 'int', default: 52, min: 1, max: 1000 },
    { key: 'displacement', label: 'Displacement', kind: 'int', default: 26, min: 1, max: 500 },
  ],
  lines: [
    { key: 'tenkan', label: 'Conversion (Tenkan)', default: line('#2962ff') },
    { key: 'kijun', label: 'Base (Kijun)', default: line('#b71c1c') },
    { key: 'chikou', label: 'Lagging (Chikou)', default: line('#43a047') },
    { key: 'spanA', label: 'Leading span A', default: line('#a5d6a7') },
    { key: 'spanB', label: 'Leading span B', default: line('#ef9a9a') },
  ],
  cloud: ['spanA', 'spanB'],
  title: (inputs) =>
    `Ichimoku ${inputs.conversion} ${inputs.base} ${inputs.spanB} ${inputs.displacement}`,
  compute: (bars, inputs, step) => ({
    ...ichimoku(
      bars,
      {
        conversion: inputs.conversion as number,
        base: inputs.base as number,
        spanB: inputs.spanB as number,
        displacement: inputs.displacement as number,
      },
      step,
    ),
  }),
};
