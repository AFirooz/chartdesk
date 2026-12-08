import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { mergeBar } from './live';

const bar = (time: number, close = 1): Bar => ({
  time,
  open: 1,
  high: Math.max(1, close),
  low: Math.min(1, close),
  close,
  volume: 1,
});

describe('mergeBar', () => {
  it('replaces the last bar when the time matches', () => {
    const bars = [bar(0), bar(60)];
    expect(mergeBar(bars, bar(60, 5))).toBe('update');
    expect(bars).toEqual([bar(0), bar(60, 5)]);
  });

  it('appends a newer bar, gaps allowed', () => {
    const bars = [bar(0), bar(60)];
    expect(mergeBar(bars, bar(240))).toBe('append');
    expect(bars.map((b) => b.time)).toEqual([0, 60, 240]);
  });

  it('replaces an older bar that exists (a poll returning the previous bar\'s close)', () => {
    const bars = [bar(0), bar(60), bar(120)];
    expect(mergeBar(bars, bar(60, 7))).toBe('history');
    expect(bars[1]).toEqual(bar(60, 7));
  });

  it('ignores a bar older than the chart or missing from it', () => {
    const bars = [bar(60), bar(180)];
    expect(mergeBar(bars, bar(0))).toBe('ignore');
    expect(mergeBar(bars, bar(120))).toBe('ignore');
    expect(bars.map((b) => b.time)).toEqual([60, 180]);
  });

  it('starts an empty chart', () => {
    const bars: Bar[] = [];
    expect(mergeBar(bars, bar(60))).toBe('append');
    expect(bars).toHaveLength(1);
  });
});
