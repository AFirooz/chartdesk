// Editing drawings (PLAN.md F2, F8): moving whole, extending, saved fields, transparent fills.

import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { MONTH_STEP, fixedStep } from '../chart/step';
import { indexToTime, timeToIndex, type View } from './geometry';
import { lineTool } from './line';
import { moveDrawing, priceShift } from './move';
import { parseDrawings, shownOnScale, type Drawing } from './store';
import {
  dashFor,
  isFillClear,
  isProfileClear,
  resolveStyle,
  startStyle,
  withFillClear,
  withProfileClear,
  withStyle,
} from './style';
import { textOn } from '../theme';
import { trendPath } from './trend';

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

  it('hit-tests the extension', () => {
    const extended = line([2, 10], [10, 90], { extend: 'right' });
    expect(lineTool.hit(extended, linear, { x: 200, y: 10 })).toBe(true); // price 190 at x 200
    expect(lineTool.hit(line([2, 10], [10, 90]), linear, { x: 200, y: 10 })).toBe(false);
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

  it('a new drawing saves the theme\'s colour and keeps the last width and line style', () => {
    const last = { color: '#ff0000', width: 3 as const, line: 'dashed' as const, fill: '#ff0000' };
    expect(startStyle(plain, last, '#ffffff').style).toEqual({ width: 3, line: 'dashed', color: '#ffffff' });
    expect(startStyle(plain, undefined, '#00bcd4').style).toEqual({ color: '#00bcd4' });
    const frvp: Drawing = { id: '2', kind: 'frvp', start: 0, end: 1, rows: 32, valueArea: 0.7 };
    expect(startStyle(frvp, last, '#ffffff')).toEqual(frvp); // keeps its own colours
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
        showOn: 'log',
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
        showOn: 'both',
      },
      { id: '3', kind: 'hline', price: 5, time: 10, extend: 'right' },
      { id: '4', kind: 'hline', price: 5, extend: 'right' }, // a ray needs a start time
      { id: '5', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 }, extend: 'both' },
    ];
    expect(parseDrawings(saved)).toEqual([
      { ...saved[0], scale: undefined }, // the old scale link is dropped
      { id: '2', kind: 'line', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
      saved[2],
      { id: '4', kind: 'hline', price: 5 },
      { id: '5', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
    ]);
  });
});

describe('show on', () => {
  it('shows a drawing on both scales unless it is set to one', () => {
    const box: Drawing = { id: '1', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } };
    expect([shownOnScale(box, true), shownOnScale(box, false)]).toEqual([true, true]);
    const logOnly: Drawing = { ...box, showOn: 'log' };
    expect([shownOnScale(logOnly, true), shownOnScale(logOnly, false)]).toEqual([true, false]);
    const linearOnly: Drawing = { ...box, showOn: 'linear' };
    expect([shownOnScale(linearOnly, true), shownOnScale(linearOnly, false)]).toEqual([false, true]);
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

describe('transparent fills (F8)', () => {
  const box: Drawing = { id: 'b', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } };
  const profile = { id: 'p', kind: 'frvp', start: 1, end: 9, rows: 24, valueArea: 0.7 } as const;

  it('makes a box fill transparent and brings it back at the default opacity', () => {
    const clear = withFillClear(box, true);
    expect(isFillClear(clear)).toBe(true);
    expect(isFillClear(box)).toBe(false);
    expect(resolveStyle(withFillClear(clear, false)).fillOpacity).toBe(0.12);
  });

  it('sets each profile fill on its own, in a fixed order', () => {
    let next = withProfileClear({ ...profile }, 'valueArea', true);
    next = withProfileClear(next, 'box', true);
    expect(next.clear).toEqual(['box', 'valueArea']);
    expect(isProfileClear(next)).toBe(false);
    expect(isProfileClear(withProfileClear(next, 'outside', true))).toBe(true);
    next = withProfileClear(withProfileClear(next, 'box', false), 'valueArea', false);
    expect(next.clear).toBeUndefined();
  });

  it('keeps known profile fills on load and drops the rest', () => {
    const saved = [{ ...profile, clear: ['outside', 'nope', 'box'] }, { ...profile, id: 'q', clear: [] }];
    expect(parseDrawings(saved)).toEqual([
      { ...profile, clear: ['box', 'outside'] },
      { ...profile, id: 'q' },
    ]);
  });
});
