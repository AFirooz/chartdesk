import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Bar, type VolumeProfile } from '../api/client';
import { MONTH_STEP, fixedStep } from '../chart/step';
import { boxTool } from './box';
import { ProfileCache, createFrvpTool, histogramWidth, pinShift } from './frvp';
import { distanceToSegment, indexToTime, startIndex, timeToIndex, type View } from './geometry';
import { hlineTool } from './hline';
import { lineTool } from './line';
import { parseDrawings } from './store';

const HOUR = 3600;
const STEP = fixedStep(HOUR);
const bar = (time: number): Bar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 });
// Hourly bars 0h..4h, then a gap (closed market), then 10h and 11h.
const bars = [0, 1, 2, 3, 4, 10, 11].map((h) => bar(h * HOUR));

describe('timeToIndex', () => {
  it('finds the bar that contains the time', () => {
    expect(timeToIndex(bars, STEP, 0)).toBe(0);
    expect(timeToIndex(bars, STEP, 2 * HOUR)).toBe(2);
    expect(timeToIndex(bars, STEP, 2 * HOUR + 1800)).toBe(2); // a finer timeframe's anchor
    expect(timeToIndex(bars, STEP, 11 * HOUR)).toBe(6);
  });

  it('puts a time inside a gap on the bar before the gap', () => {
    expect(timeToIndex(bars, STEP, 7 * HOUR)).toBe(4);
  });

  it('steps the timeframe outside the loaded bars', () => {
    expect(timeToIndex(bars, STEP, 13 * HOUR)).toBe(8); // two bars past the last
    expect(timeToIndex(bars, STEP, -3 * HOUR)).toBe(-3);
    expect(timeToIndex(bars, STEP, -1)).toBe(-1);
  });

  it('is 0 with no bars', () => {
    expect(timeToIndex([], STEP, 123)).toBe(0);
  });
});

describe('startIndex', () => {
  it('is the bar that contains the time', () => {
    expect(startIndex(bars, STEP, 2 * HOUR)).toBe(2);
    expect(startIndex(bars, STEP, 2 * HOUR + 1800)).toBe(2);
    expect(startIndex(bars, STEP, 10 * HOUR)).toBe(5);
  });

  it('is the first bar after the gap for a time inside a gap', () => {
    expect(startIndex(bars, STEP, 5 * HOUR)).toBe(5); // right after the 4h bar ends
    expect(startIndex(bars, STEP, 7 * HOUR)).toBe(5);
  });

  it('steps the timeframe outside the loaded bars, as timeToIndex does', () => {
    expect(startIndex(bars, STEP, 13 * HOUR)).toBe(8);
    expect(startIndex(bars, STEP, -3 * HOUR)).toBe(-3);
    expect(startIndex([], STEP, 123)).toBe(0);
  });
});

describe('monthly bars', () => {
  const month = (y: number, m: number): number => Date.UTC(y, m, 1) / 1000;
  // Nov 2023 to Feb 2024: months of 30, 31, 31 and 29 days.
  const months = [month(2023, 10), month(2023, 11), month(2024, 0), month(2024, 1)].map(bar);

  it('steps by calendar month past the last bar and before the first', () => {
    expect(indexToTime(months, MONTH_STEP, 4)).toBe(month(2024, 2));
    expect(indexToTime(months, MONTH_STEP, 15)).toBe(month(2025, 1));
    expect(indexToTime(months, MONTH_STEP, -2)).toBe(month(2023, 8));
    expect(timeToIndex(months, MONTH_STEP, month(2024, 4))).toBe(6);
    expect(timeToIndex(months, MONTH_STEP, month(2024, 4) + 20 * 86400)).toBe(6); // inside May
    expect(timeToIndex(months, MONTH_STEP, month(2023, 8) + 86400)).toBe(-2);
  });

  it('round-trips for any index', () => {
    for (const index of [-30, -1, 0, 3, 4, 13, 40]) {
      expect(timeToIndex(months, MONTH_STEP, indexToTime(months, MONTH_STEP, index))).toBe(index);
    }
  });

  it('counts part of a month as a fraction of that month', () => {
    expect(MONTH_STEP.between(month(2024, 1), month(2024, 1) + 14.5 * 86400)).toBe(0.5); // 29 days
    expect(MONTH_STEP.between(month(2023, 11), month(2024, 11))).toBe(12);
    expect(MONTH_STEP.add(month(2024, 0), -13)).toBe(month(2022, 11));
  });
});

describe('indexToTime', () => {
  it('returns bar open times, and steps outside the bars', () => {
    expect(indexToTime(bars, STEP, 5)).toBe(10 * HOUR);
    expect(indexToTime(bars, STEP, 4.6)).toBe(10 * HOUR); // rounds to the nearest bar
    expect(indexToTime(bars, STEP, 8)).toBe(13 * HOUR);
    expect(indexToTime(bars, STEP, -3)).toBe(-3 * HOUR);
  });

  it('round-trips with timeToIndex for any index', () => {
    for (const index of [-5, -1, 0, 3, 6, 7, 30]) {
      expect(timeToIndex(bars, STEP, indexToTime(bars, STEP, index))).toBe(index);
    }
  });
});

describe('distanceToSegment', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 10, y: 0 };
  it('measures to the segment, not the infinite line', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(distanceToSegment({ x: 14, y: 3 }, a, b)).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, a, a)).toBe(5); // zero-length segment
  });
});

// A view where one hour is 10 px and price p sits at y = 100 - p.
const view: View = {
  x: (time) => (time / HOUR) * 10,
  y: (price) => 100 - price,
  width: 200,
  height: 100,
  barWidth: 10,
};

describe('tools', () => {
  const a = { time: 0, price: 10 };
  const b = { time: 10 * HOUR, price: 60 };

  it('trend line: hit near the segment, handles at both ends', () => {
    const line = lineTool.create('1', [a, b], STEP);
    expect(lineTool.handles(line, view)).toEqual([
      { x: 0, y: 90 },
      { x: 100, y: 40 },
    ]);
    expect(lineTool.hit(line, view, { x: 50, y: 66 })).toBe(true); // 1 px off the midpoint
    expect(lineTool.hit(line, view, { x: 50, y: 20 })).toBe(false);
    expect(lineTool.moveHandle(line, 1, { time: HOUR, price: 5 }, STEP).b).toEqual({
      time: HOUR,
      price: 5,
    });
  });

  it('horizontal line: one price, hit anywhere along it', () => {
    const line = hlineTool.create('1', [{ time: 123, price: 30 }], STEP);
    expect(line).toEqual({ id: '1', kind: 'hline', price: 30, time: 123 });
    expect(hlineTool.hit(line, view, { x: 7, y: 72 })).toBe(true);
    expect(hlineTool.hit(line, view, { x: 7, y: 80 })).toBe(false);
    expect(hlineTool.moveHandle(line, 0, { time: 0, price: 44 }, STEP).price).toBe(44);
  });

  it('horizontal ray: starts at its time, handle at the start', () => {
    const ray = { ...hlineTool.create('1', [{ time: 5 * HOUR, price: 30 }], STEP), extend: 'right' as const };
    expect(hlineTool.handles(ray, view)).toEqual([{ x: 50, y: 70 }]);
    expect(hlineTool.hit(ray, view, { x: 120, y: 70 })).toBe(true);
    expect(hlineTool.hit(ray, view, { x: 20, y: 70 })).toBe(false); // left of the start
    expect(hlineTool.moveHandle(ray, 0, { time: HOUR, price: 44 }, STEP)).toMatchObject({
      time: HOUR,
      price: 44,
    });
  });

  it('box: four corner handles, each moving its own time and price', () => {
    const box = boxTool.create('1', [a, b], STEP);
    expect(boxTool.handles(box, view)).toEqual([
      { x: 0, y: 90 },
      { x: 100, y: 40 },
      { x: 0, y: 40 },
      { x: 100, y: 90 },
    ]);
    expect(boxTool.hit(box, view, { x: 50, y: 60 })).toBe(true); // inside
    expect(boxTool.hit(box, view, { x: 120, y: 60 })).toBe(false);
    // Transparent: only the edge is clickable, not the inside.
    const clear = { ...box, style: { fillOpacity: 0 } };
    expect(boxTool.hit(clear, view, { x: 50, y: 60 })).toBe(false);
    expect(boxTool.hit(clear, view, { x: 2, y: 60 })).toBe(true); // left edge
    expect(boxTool.hit(clear, view, { x: 50, y: 41 })).toBe(true); // top edge
    expect(boxTool.hit(clear, view, { x: 120, y: 60 })).toBe(false);
    const to = { time: 2 * HOUR, price: 70 };
    // Handle 2 is a's time with b's price.
    expect(boxTool.moveHandle(box, 2, to, STEP)).toMatchObject({
      a: { time: 2 * HOUR, price: 10 },
      b: { time: 10 * HOUR, price: 70 },
    });
    // Handle 3 is b's time with a's price.
    expect(boxTool.moveHandle(box, 3, to, STEP)).toMatchObject({
      a: { time: 0, price: 70 },
      b: { time: 2 * HOUR, price: 60 },
    });
  });
});

describe('volume profile tool', () => {
  // No symbol, so nothing is fetched: the tool falls back to the full pane height.
  const tool = createFrvpTool(new ProfileCache(() => undefined, () => {}), () => ({ bars: hourly, step: STEP }));
  const hourly = Array.from({ length: 10 }, (_, h) => bar(h * HOUR)); // 0h..9h, no gaps
  const a = { time: 6 * HOUR, price: 50 };
  const b = { time: 2 * HOUR, price: 10 };
  const at = (hours: number) => ({ time: hours * HOUR, price: 0 });

  it('stores the range in time order, with an exclusive end that includes the last bar', () => {
    expect(tool.create('1', [a, b], STEP)).toEqual({
      id: '1',
      kind: 'frvp',
      start: 2 * HOUR,
      end: 7 * HOUR,
      rows: 32,
      valueArea: 0.7,
    });
  });

  it('runs from the first bar\'s left edge to the last bar\'s right edge', () => {
    const frvp = tool.create('1', [a, b], STEP);
    // Bar centres are at 10 px per hour; edges are half a bar to the left.
    expect(tool.handles(frvp, view)).toEqual([
      { x: 15, y: 50 },
      { x: 65, y: 50 },
    ]);
    expect(tool.hit(frvp, view, { x: 16, y: 20 })).toBe(true); // left edge
    expect(tool.hit(frvp, view, { x: 64, y: 80 })).toBe(true); // right edge
    expect(tool.hit(frvp, view, { x: 25, y: 50 })).toBe(true); // histogram area
    // A 50 px range gets the 60 px minimum histogram, which reaches past its right edge.
    expect(tool.hit(frvp, view, { x: 74, y: 50 })).toBe(true);
    expect(tool.hit(frvp, view, { x: 80, y: 50 })).toBe(false);
    // All rows transparent: only the edges are clickable.
    const clear = { ...frvp, clear: ['outside' as const, 'valueArea' as const] };
    expect(tool.hit(clear, view, { x: 25, y: 50 })).toBe(false);
    expect(tool.hit(clear, view, { x: 16, y: 20 })).toBe(true);
    expect(tool.hit({ ...frvp, clear: ['valueArea' as const] }, view, { x: 25, y: 50 })).toBe(true);
  });

  it('puts both edges on loaded bars', () => {
    expect(tool.create('1', [at(-3), at(14)], STEP)).toMatchObject({ start: 0, end: 10 * HOUR });
    expect(tool.create('1', [at(4.5), at(2.2)], STEP)).toMatchObject({ start: 2 * HOUR, end: 5 * HOUR });
  });

  it('covers at least two bars', () => {
    expect(tool.create('1', [at(3), at(3)], STEP)).toMatchObject({ start: 3 * HOUR, end: 5 * HOUR });
    // On the last bar, or past it: the bar before is added.
    expect(tool.create('1', [at(9), at(12)], STEP)).toMatchObject({ start: 8 * HOUR, end: 10 * HOUR });
  });

  it('dragging an edge keeps it on the loaded bars, two bars from the other edge', () => {
    const frvp = tool.create('1', [a, b], STEP); // 2h..6h
    expect(tool.moveHandle(frvp, 0, at(4), STEP).start).toBe(4 * HOUR);
    expect(tool.moveHandle(frvp, 0, at(9), STEP).start).toBe(5 * HOUR);
    expect(tool.moveHandle(frvp, 0, at(-5), STEP).start).toBe(0);
    expect(tool.moveHandle(frvp, 1, at(8), STEP).end).toBe(9 * HOUR);
    expect(tool.moveHandle(frvp, 1, at(0), STEP).end).toBe(4 * HOUR);
    expect(tool.moveHandle(frvp, 1, at(20), STEP).end).toBe(10 * HOUR);
    // The other edge stays exactly as it was, even off the loaded bars.
    const old = { ...frvp, start: -5 * HOUR };
    expect(tool.moveHandle(old, 1, at(3), STEP)).toMatchObject({ start: -5 * HOUR, end: 4 * HOUR });
  });

  it('moving a whole profile stops at the loaded bars', () => {
    const frvp = tool.create('1', [a, b], STEP); // bars 2..6 of 0..9
    expect(pinShift(frvp, hourly, STEP, 2)).toBe(2);
    expect(pinShift(frvp, hourly, STEP, 7)).toBe(3);
    expect(pinShift(frvp, hourly, STEP, -7)).toBe(-2);
    // Already past the last bar: it may come back, not go further.
    const ahead = { ...frvp, end: 12 * HOUR };
    expect(pinShift(ahead, hourly, STEP, 1)).toBe(0);
    expect(pinShift(ahead, hourly, STEP, -1)).toBe(-1);
  });

  it('makes the histogram 30% of the range, but at least 60 px', () => {
    expect(histogramWidth(1000)).toBe(300);
    expect(histogramWidth(200)).toBe(60);
    expect(histogramWidth(6)).toBe(60); // a one-bar range
  });

  it('is at least one bar wide when both ends land on the same bar', () => {
    // A range made on a finer timeframe, seen on this one.
    const narrow = { ...tool.create('1', [a, a], STEP), end: 6 * HOUR + 60 };
    const [left, right] = tool.handles(narrow, view);
    expect(right!.x - left!.x).toBe(10);
  });

  describe('across a closed market', () => {
    const DAY = 24 * HOUR;
    const DAILY = fixedStep(DAY);
    // Two weeks of weekday bars: days 0..4, the weekend, days 7..11.
    const weekdays = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map((day) => bar(day * DAY));
    const daily = createFrvpTool(new ProfileCache(() => undefined, () => {}), () => ({ bars: weekdays, step: DAILY }));
    // As the chart places times: by bar index, 10 px a bar, no room for the weekend.
    const gapped: View = { ...view, x: (time) => timeToIndex(weekdays, DAILY, time) * 10 };
    const day = (n: number) => ({ time: n * DAY, price: 0 });
    const edges = (start: number, end: number): number[] =>
      daily.handles({ id: '1', kind: 'frvp', start: start * DAY, end: end * DAY, rows: 32, valueArea: 0.7 }, gapped).map((handle) => handle.x);

    it('ends at the right edge of a last bar that is followed by the closure', () => {
      const frvp = daily.create('1', [day(0), day(4)], DAILY); // Monday to Friday
      expect(frvp).toMatchObject({ start: 0, end: 5 * DAY }); // the exclusive end is Saturday
      expect(daily.handles(frvp, gapped).map((handle) => handle.x)).toEqual([-5, 45]);
      expect(edges(0, 4)).toEqual([-5, 35]); // Monday to Thursday is one bar shorter
    });

    it('starts at the first bar after the closure when its start falls in it', () => {
      // Made on a finer timeframe from Saturday on: the first bar in it here is Monday's.
      expect(edges(5, 9)).toEqual([45, 65]); // Monday and Tuesday of the second week
      expect(edges(7, 9)).toEqual([45, 65]);
    });

    it('measures a dragged edge from the same first bar', () => {
      const fromSaturday = { id: '1', kind: 'frvp' as const, start: 5 * DAY, end: 10 * DAY, rows: 32, valueArea: 0.7 };
      // The right edge cannot come closer than two bars to the first bar, Monday (day 7).
      expect(daily.moveHandle(fromSaturday, 1, day(2), DAILY).end).toBe(9 * DAY);
    });
  });
});

describe('volume profile fetch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const drawing = { id: '1', kind: 'frvp', start: 0, end: 10 * HOUR, rows: 32, valueArea: 0.7 } as const;
  const target = () => ({ assetClass: 'crypto' as const, symbol: 'BTC/USD', session: 'regular' as const });
  const profile = { rows: [], poc_row: null, settled: true } as unknown as VolumeProfile;
  /** Fails with each of `errors` in turn, then answers. */
  const failing = (...errors: ApiError[]) =>
    vi.fn(async () => {
      const error = errors.shift();
      if (error) throw error;
      return profile;
    });

  it('tries again after a pause when a fetch failed, for as long as the profile is drawn', async () => {
    const fetch = failing(new ApiError('upstream_error', 'The provider is down.'));
    // Every redraw asks for the profile, as the layer does for a drawing on the chart.
    const cache: ProfileCache = new ProfileCache(target, () => cache.get(drawing), fetch);
    cache.get(drawing);
    await vi.advanceTimersByTimeAsync(0);
    expect(cache.get(drawing)).toMatchObject({ error: 'The provider is down.' });

    await vi.advanceTimersByTimeAsync(14_000);
    cache.get(drawing); // a redraw before the pause is over fetches nothing
    expect(fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000); // past the 15 s pause
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(cache.get(drawing)).toMatchObject({ profile });
    expect(cache.get(drawing)?.error).toBeUndefined();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(2); // loaded: nothing more to fetch
  });

  it('stops trying once the profile is no longer drawn', async () => {
    const down = (): ApiError => new ApiError('offline', 'The backend is not reachable.');
    const fetch = failing(down(), down(), down());
    const cache = new ProfileCache(target, () => {}, fetch); // deleted or hidden: no redraw asks for it
    cache.get(drawing);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('fetches a profile again every minute while its bars are not settled', async () => {
    const live = { ...profile, settled: false };
    const answers = [live, live, profile];
    const fetch = vi.fn(async () => answers.shift() ?? profile);
    const cache: ProfileCache = new ProfileCache(target, () => cache.get(drawing), fetch);
    cache.get(drawing);
    await vi.advanceTimersByTimeAsync(0);
    expect(cache.get(drawing)).toMatchObject({ profile: live });

    await vi.advanceTimersByTimeAsync(59_000);
    cache.get(drawing); // a redraw within the minute fetches nothing
    expect(fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(cache.get(drawing)).toMatchObject({ profile }); // settled now

    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('stops fetching an unsettled profile once it is no longer drawn', async () => {
    const fetch = vi.fn(async () => ({ ...profile, settled: false }));
    const cache = new ProfileCache(target, () => {}, fetch);
    cache.get(drawing);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry an error that a retry cannot cure', async () => {
    const fetch = failing(new ApiError('unknown_symbol', 'No such symbol.'));
    const cache: ProfileCache = new ProfileCache(target, () => cache.get(drawing), fetch);
    cache.get(drawing);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(cache.get(drawing)).toMatchObject({ error: 'No such symbol.' });
  });
});

describe('parseDrawings', () => {
  it('keeps well-formed drawings and drops the rest', () => {
    const good = [
      { id: '1', kind: 'line', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
      { id: '2', kind: 'hline', price: 5 },
      { id: '3', kind: 'box', a: { time: 1, price: 2 }, b: { time: 3, price: 4 } },
      { id: '7', kind: 'frvp', start: 100, end: 200, rows: 24, valueArea: 0.7 },
    ];
    const bad = [
      { id: '4', kind: 'line', a: { time: 1, price: 2 } },
      { id: '5', kind: 'hline', price: 'x' },
      { kind: 'hline', price: 5 },
      { id: '6', kind: 'circle' },
      { id: '8', kind: 'frvp', start: 200, end: 100, rows: 24, valueArea: 0.7 },
      { id: '9', kind: 'frvp', start: 100, end: 200, rows: 0, valueArea: 7 },
      null,
    ];
    expect(parseDrawings([...good, ...bad])).toEqual(good);
    expect(parseDrawings('nope')).toEqual([]);
  });

  it('keeps a volume profile\'s date labels only when turned on', () => {
    const profile = { id: '1', kind: 'frvp', start: 100, end: 200, rows: 32, valueArea: 0.7 };
    expect(parseDrawings([{ ...profile, dates: true }])).toEqual([{ ...profile, dates: true }]);
    expect(parseDrawings([{ ...profile, dates: 'yes' }])).toEqual([profile]);
    expect(parseDrawings([{ ...profile, dates: false }])).toEqual([profile]);
  });
});
