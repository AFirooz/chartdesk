import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { MONTH_STEP, fixedStep } from '../chart/step';
import { valueAt } from './common';
import { ichimoku } from './ichimoku';
import { lsma } from './lsma';
import { smma } from './smma';

/** Bars one minute apart. A bare number is a flat bar at that price. */
function bars(...rows: (number | [high: number, low: number, close: number])[]): Bar[] {
  return rows.map((row, i) => {
    const [high, low, close] = typeof row === 'number' ? [row, row, row] : row;
    return { time: i * 60, open: close, high, low, close, volume: 1 };
  });
}

const values = (points: { value: number }[]) => points.map((p) => p.value);
const times = (points: { time: number }[]) => points.map((p) => p.time);

describe('lsma', () => {
  it('has no value for the first length - 1 bars', () => {
    const out = lsma(bars(1, 3, 2, 5), 3);
    expect(times(out)).toEqual([120, 180]);
    expect(lsma(bars(1, 3), 3)).toEqual([]);
  });

  it('matches a hand-computed regression', () => {
    // closes 1,3,2 with x = 0,1,2: slope = (3*7 - 3*6) / (3*5 - 9) = 0.5,
    // intercept = (6 - 0.5*3) / 3 = 1.5, end point = 1.5 + 0.5*2 = 2.5
    // closes 3,2,5: slope = (3*12 - 3*10) / 6 = 1, intercept = (10 - 3) / 3, end = 13/3
    const out = lsma(bars(1, 3, 2, 5), 3);
    expect(out[0]!.value).toBeCloseTo(2.5, 12);
    expect(out[1]!.value).toBeCloseTo(13 / 3, 12);
  });

  it('equals 3*WMA - 2*SMA', () => {
    const closes = [10, 11, 9, 14, 13, 17, 12];
    const n = 5;
    const window = closes.slice(-n);
    const sma = window.reduce((a, b) => a + b, 0) / n;
    const wma = window.reduce((a, b, i) => a + b * (i + 1), 0) / ((n * (n + 1)) / 2);
    expect(lsma(bars(...closes), n).at(-1)!.value).toBeCloseTo(3 * wma - 2 * sma, 12);
  });

  it('follows a straight line exactly and stays flat on a flat series', () => {
    expect(values(lsma(bars(1, 2, 3, 4, 5), 3)).map((v) => +v.toFixed(9))).toEqual([3, 4, 5]);
    expect(values(lsma(bars(7, 7, 7, 7), 3)).map((v) => +v.toFixed(9))).toEqual([7, 7]);
  });

  it('offset reads the line that many bars back', () => {
    expect(lsma(bars(1, 3, 2), 3, 'close', 1)[0]!.value).toBeCloseTo(2.0, 12);
  });

  it('uses the chosen source', () => {
    const data = bars([4, 1, 2], [8, 3, 4], [6, 2, 5]);
    expect(lsma(data, 3, 'low')[0]!.value).toBeCloseTo(2.5, 12); // lows 1,3,2
    expect(lsma(data, 3, 'hl2')[0]!.value).toBeCloseTo(4.75, 12); // 2.5, 5.5, 4
  });
});

describe('smma', () => {
  it('seeds with the simple average, then smooths', () => {
    // length 2: seed (2+4)/2 = 3, then (3*1 + 6)/2 = 4.5, then (4.5*1 + 8)/2 = 6.25
    const out = smma(bars(2, 4, 6, 8), 2);
    expect(times(out)).toEqual([60, 120, 180]); // nothing for the first length - 1 bars
    expect(values(out)).toEqual([3, 4.5, 6.25]);
  });

  it('has no value until there are `length` bars', () => {
    expect(smma(bars(1, 2), 3)).toEqual([]);
  });

  it('stays flat on a flat series', () => {
    expect(values(smma(bars(5, 5, 5, 5, 5), 3))).toEqual([5, 5, 5]);
  });

  it('uses the chosen source', () => {
    const data = bars([4, 2, 3], [8, 4, 5], [9, 6, 7]);
    expect(values(smma(data, 2, 'low'))).toEqual([3, 4.5]); // lows 2,4,6
  });

  it('length 1 is the source itself', () => {
    expect(values(smma(bars(3, 9, 4), 1))).toEqual([3, 9, 4]);
  });
});

describe('ichimoku', () => {
  // [high, low, close] per one-minute bar
  const data = bars([10, 8, 9], [12, 9, 11], [11, 7, 8], [14, 10, 13], [13, 11, 12]);
  const out = ichimoku(data, { conversion: 2, base: 3, spanB: 4, displacement: 3 }, fixedStep(60));

  it('tenkan and kijun are range midpoints on their own bars', () => {
    expect(out.tenkan).toEqual([
      { time: 60, value: 10 }, // (12 + 8) / 2
      { time: 120, value: 9.5 }, // (12 + 7) / 2
      { time: 180, value: 10.5 }, // (14 + 7) / 2
      { time: 240, value: 12 }, // (14 + 10) / 2
    ]);
    expect(out.kijun).toEqual([
      { time: 120, value: 9.5 },
      { time: 180, value: 10.5 },
      { time: 240, value: 10.5 },
    ]);
  });

  it('spans are drawn displacement - 1 bars ahead, past the last bar', () => {
    expect(out.spanA).toEqual([
      { time: 240, value: 9.5 }, // from bar 2: (9.5 + 9.5) / 2
      { time: 300, value: 10.5 }, // from bar 3; 300 and 360 are future times
      { time: 360, value: 11.25 }, // from bar 4: (12 + 10.5) / 2
    ]);
    expect(out.spanB).toEqual([
      { time: 300, value: 10.5 },
      { time: 360, value: 10.5 },
    ]);
  });

  it('chikou is the close drawn displacement - 1 bars back', () => {
    expect(out.chikou).toEqual([
      { time: 0, value: 8 },
      { time: 60, value: 13 },
      { time: 120, value: 12 },
    ]);
  });

  it('is flat on a flat series and empty on no bars', () => {
    const flat = ichimoku(bars(5, 5, 5, 5, 5, 5), { conversion: 2, base: 3, spanB: 4, displacement: 2 }, fixedStep(60));
    for (const points of Object.values(flat)) expect(new Set(values(points))).toEqual(new Set([5]));
    expect(flat.spanB.at(-1)!.time).toBe(360); // one bar past the last (300)
    expect(ichimoku([], { conversion: 9, base: 26, spanB: 52, displacement: 26 }, fixedStep(60)).spanA).toEqual([]);
  });

  it('steps future times by the timeframe', () => {
    const day = ichimoku(data, { conversion: 2, base: 3, spanB: 4, displacement: 3 }, fixedStep(86400));
    expect(times(day.spanB)).toEqual([240 + 86400, 240 + 2 * 86400]);
  });

  it('steps future times by calendar month on monthly bars', () => {
    const jan = Date.UTC(2024, 0, 1) / 1000;
    const monthly = data.map((bar, i) => ({ ...bar, time: MONTH_STEP.add(jan, i) }));
    const out = ichimoku(monthly, { conversion: 2, base: 3, spanB: 4, displacement: 3 }, MONTH_STEP);
    const last = monthly.at(-1)!.time;
    expect(times(out.spanB).slice(-2)).toEqual([MONTH_STEP.add(last, 1), MONTH_STEP.add(last, 2)]);
  });
});

describe('valueAt', () => {
  const points = [
    { time: 60, value: 1 },
    { time: 120, value: NaN },
    { time: 180, value: 3 },
  ];

  it('gives the value at that time, none for a gap, before the start or past the end', () => {
    expect(valueAt(points, 180)).toBe(3);
    expect(valueAt(points, 60)).toBe(1);
    expect(valueAt(points, 120)).toBeUndefined();
    expect(valueAt(points, 0)).toBeUndefined();
    expect(valueAt(points, 240)).toBeUndefined();
    expect(valueAt([], 60)).toBeUndefined();
  });
});
