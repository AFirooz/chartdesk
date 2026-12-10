// Editing drawings (PLAN.md F2): moving whole, extending, the scale link, saved fields.

import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { MONTH_STEP, fixedStep } from '../chart/step';
import { indexToTime, timeToIndex, type View } from './geometry';
import { lineTool } from './line';
import { moveDrawing, priceShift } from './move';
import { parseDrawings, type Drawing } from './store';
import { dashFor, resolveStyle, withStyle } from './style';
import { textOn } from '../theme';
import { interpolate, spaceOf, trendPath } from './trend';

const HOUR = 3600;
const STEP = fixedStep(HOUR);
const bar = (time: number): Bar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 });

/** One hour is 10 px. Linear: price p at y = 200 - p. Log: y = 200 - 50 * log10(p). */
function viewOf(log: boolean): View {
  return {
    x: (time) => (time / HOUR) * 10,
    y: (price) => (log ? (price > 0 ? 200 - 50 * Math.log10(price) : null) : 200 - price),
    width: 300,
    height: 200,
    barWidth: 10,
    log,
  };
}
const linear = viewOf(false);
const logView = viewOf(true);

const line = (a: [number, number], b: [number, number], extra: Partial<Drawing> = {}) =>
  ({
    id: '1',
    kind: 'line',
    a: { time: a[0] * HOUR, price: a[1] },
    b: { time: b[0] * HOUR, price: b[1] },
    ...extra,
  }) as Extract<Drawing, { kind: 'line' }>;

describe('trend line path', () => {
  it('is the segment between the anchors when not extended', () => {
    expect(trendPath(line([2, 10], [10, 90]), linear)).toEqual([
      [
        { x: 20, y: 190 },
        { x: 100, y: 110 },
      ],
    ]);
  });

  it('extends right, left and both ways past the anchors, on the same straight line', () => {
    const right = trendPath(line([2, 10], [10, 90], { extend: 'right' }), linear)[0]!.at(-1);
    expect(right).toEqual({ x: 310, y: 200 - 300 }); // slope 1 price per px
    const left = trendPath(line([2, 10], [10, 90], { extend: 'left' }), linear)[0]![0];
    expect(left).toEqual({ x: -10, y: 200 + 20 });
    const [both] = trendPath(line([10, 90], [2, 10], { extend: 'both' }), linear); // anchors either way round
    expect(both!.map((point) => point.x)).toEqual([-10, 310]);
  });

  it('follows the chart: straight on screen in log mode too', () => {
    const runs = trendPath(line([0, 10], [10, 1000]), logView);
    expect(runs).toEqual([
      [
        { x: 0, y: 150 },
        { x: 100, y: 50 },
      ],
    ]);
  });

  it('linked to log: a curve on a linear chart through the geometric midpoint', () => {
    const runs = trendPath(line([0, 10], [10, 1000], { scale: 'log' }), linear);
    expect(runs).toHaveLength(1);
    const middle = runs[0]!.find((point) => point.x === 52)!; // samples every 4 px
    expect(200 - middle.y).toBeCloseTo(10 * 100 ** 0.52, 6);
    expect(runs[0]!.at(-1)).toEqual({ x: 100, y: -800 }); // ends on the anchor
  });

  it('linked to linear: a curve on a log chart through the arithmetic midpoint', () => {
    const runs = trendPath(line([0, 10], [10, 1000], { scale: 'linear' }), logView);
    const middle = runs[0]!.find((point) => point.x === 52)!;
    expect(middle.y).toBeCloseTo(200 - 50 * Math.log10(10 + 990 * 0.52), 6);
  });

  it('linked to linear on a log chart: the extension stops where the price reaches zero', () => {
    const runs = trendPath(line([10, 100], [20, 50], { scale: 'linear', extend: 'both' }), logView);
    expect(runs).toHaveLength(1);
    // Going right the price falls by 5 per bar and reaches 0 at 30 bars (x = 300).
    expect(runs[0]![0]!.x).toBe(-10);
    const last = runs[0]!.at(-1)!.x;
    expect(last).toBeLessThan(300);
    expect(last).toBeGreaterThan(290);
  });

  it('hit-tests the extension and the curve', () => {
    const extended = line([2, 10], [10, 90], { extend: 'right' });
    expect(lineTool.hit(extended, linear, { x: 200, y: 10 })).toBe(true); // price 190 at x 200
    expect(lineTool.hit(line([2, 10], [10, 90]), linear, { x: 200, y: 10 })).toBe(false);
    const curve = line([0, 10], [10, 1000], { scale: 'log' });
    const y = 200 - 10 * 100 ** 0.5;
    expect(lineTool.hit(curve, linear, { x: 50, y })).toBe(true);
    expect(lineTool.hit(curve, linear, { x: 50, y: 200 - 505 })).toBe(false); // the straight midpoint
  });

  it('picks the space and interpolates in it', () => {
    expect(spaceOf(undefined, true)).toBe('log');
    expect(spaceOf('chart', false)).toBe('linear');
    expect(spaceOf('log', false)).toBe('log');
    expect(interpolate(10, 1000, 0.5, 'log')).toBeCloseTo(100, 9);
    expect(interpolate(10, 1000, 0.5, 'linear')).toBe(505);
    expect(interpolate(-5, 10, 0.5, 'log')).toBe(2.5); // no log of a negative price
  });
});

describe('moving a whole drawing', () => {
  const bars = [0, 1, 2, 3, 4, 10, 11].map((h) => bar(h * HOUR)); // a gap after 4h
  const byBars = (count: number) => (time: number) =>
    indexToTime(bars, STEP, timeToIndex(bars, STEP, time) + count);

  it('shifts every anchor by the same bars and price change', () => {
    const moved = moveDrawing(line([0, 10], [2, 30]), byBars(3), priceShift('linear', 50, 55), STEP);
    expect(moved).toMatchObject({
      a: { time: 3 * HOUR, price: 15 },
      b: { time: 10 * HOUR, price: 35 }, // three bars on, across the gap
    });
  });

  it('keeps proportions in log space', () => {
    const moved = moveDrawing(line([0, 10], [2, 30]), null, priceShift('log', 50, 100), STEP);
    expect(moved).toMatchObject({ a: { time: 0, price: 20 }, b: { time: 2 * HOUR, price: 60 } });
  });

  it('leaves times exactly as they were when moved in price only', () => {
    const fine = line([0.25, 10], [2, 30]); // an anchor made on a finer timeframe
    expect(moveDrawing(fine, null, (p) => p + 1, STEP)).toMatchObject({ a: { time: 900 } });
  });

  it('moves a horizontal line and its ray start', () => {
    const ray: Drawing = { id: '1', kind: 'hline', price: 40, time: HOUR, extend: 'right' };
    expect(moveDrawing(ray, byBars(1), (p) => p - 4, STEP)).toMatchObject({
      price: 36,
      time: 2 * HOUR,
    });
    const plain: Drawing = { id: '2', kind: 'hline', price: 40 };
    expect(moveDrawing(plain, byBars(1), (p) => p - 4, STEP)).toEqual({ ...plain, price: 36 });
  });

  it('moves a volume profile in time only, keeping its last bar in range', () => {
    const frvp: Drawing = { id: '1', kind: 'frvp', start: 0, end: 3 * HOUR, rows: 24, valueArea: 0.7 };
    // Bars 0h to 2h, moved two bars: 2h to 4h, so the end is after the 4h bar,
    // not the open of the next bar (10h, across the gap).
    expect(moveDrawing(frvp, byBars(2), (p) => p * 2, STEP)).toMatchObject({
      start: 2 * HOUR,
      end: 5 * HOUR,
    });
    expect(moveDrawing(frvp, null, (p) => p * 2, STEP)).toBe(frvp);
  });

  it('moves by calendar months on monthly bars', () => {
    const month = (y: number, m: number): number => Date.UTC(y, m, 1) / 1000;
    const months = [0, 1, 2, 3].map((m) => bar(month(2024, m)));
    const shift = (time: number) =>
      indexToTime(months, MONTH_STEP, timeToIndex(months, MONTH_STEP, time) + 2);
    const box: Drawing = {
      id: '1',
      kind: 'box',
      a: { time: month(2024, 1), price: 1 },
      b: { time: month(2024, 3), price: 2 },
    };
    expect(moveDrawing(box, shift, (p) => p, MONTH_STEP)).toMatchObject({
      a: { time: month(2024, 3) },
      b: { time: month(2024, 5) }, // past the last bar
    });
  });
});

describe('style', () => {
  const plain: Drawing = { id: '1', kind: 'box', a: { time: 0, price: 1 }, b: { time: 1, price: 2 } };

  it('uses the defaults for anything not chosen; the fill follows the line colour', () => {
    expect(resolveStyle(plain)).toEqual({
      color: '#00bcd4',
      width: 1,
      line: 'solid',
      fill: '#00bcd4',
      fillOpacity: 0.12,
    });
    const red = withStyle(plain, { color: '#ff0000', line: 'dotted' });
    expect(red.style).toEqual({ color: '#ff0000', line: 'dotted' }); // only the choices are stored
    expect(resolveStyle(red)).toMatchObject({ fill: '#ff0000', line: 'dotted' });
  });

  it('a choice made in Dark shows in every theme; one made in Mono shows in Mono only', () => {
    expect(resolveStyle(plain, 'mono')).toEqual(resolveStyle(plain, 'dark')); // same defaults
    const red = withStyle(plain, { color: '#ff0000', width: 3 }, 'dark');
    const both = withStyle(red, { color: '#ffffff' }, 'mono');
    expect(both.style).toEqual({ color: '#ff0000', width: 3 });
    expect(both.themeStyles).toEqual({ mono: { color: '#ffffff' } });
    expect(resolveStyle(both, 'dark')).toMatchObject({ color: '#ff0000', width: 3 });
    expect(resolveStyle(both, 'mono')).toMatchObject({ color: '#ffffff', width: 3, fill: '#ffffff' });
    expect(parseDrawings([both])).toEqual([both]); // survives a save
  });

  it('dashes scale with the width', () => {
    expect(dashFor('solid', 2)).toEqual([]);
    expect(dashFor('dashed', 1)).toEqual([6, 4]);
    expect(dashFor('dotted', 2)).toEqual([2, 5]);
  });
});

describe('saved drawings', () => {
  it('keeps the edit fields and drops bad values, falling back to the defaults', () => {
    const saved = [
      {
        id: '1',
        kind: 'line',
        a: { time: 1, price: 2 },
        b: { time: 3, price: 4 },
        style: { color: '#ff0000', width: 3, line: 'dashed' },
        hidden: true,
        locked: true,
        extend: 'right',
        scale: 'log',
      },
      {
        id: '2',
        kind: 'line',
        a: { time: 1, price: 2 },
        b: { time: 3, price: 4 },
        style: { color: 'red', width: 9, line: 'wavy', extra: 1 },
        hidden: 'yes',
        extend: 'sideways',
        scale: 'chart',
      },
      { id: '3', kind: 'hline', price: 5, time: 10, extend: 'right' },
      { id: '4', kind: 'hline', price: 5, extend: 'right' }, // a ray needs a start time
      { id: '5', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 }, extend: 'both' },
    ];
    expect(parseDrawings(saved)).toEqual([
      saved[0],
      { id: '2', kind: 'line', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
      saved[2],
      { id: '4', kind: 'hline', price: 5 },
      { id: '5', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
    ]);
  });
});

describe('label text', () => {
  it('is black on light colours and white on dark ones', () => {
    expect(textOn('#ffffff')).toBe('#000000');
    expect(textOn('#ffeb3b')).toBe('#000000');
    expect(textOn('#00bcd4')).toBe('#ffffff'); // the Dark default keeps its white text
    expect(textOn('#2962ff')).toBe('#ffffff');
    expect(textOn('#000000')).toBe('#ffffff');
  });
});
