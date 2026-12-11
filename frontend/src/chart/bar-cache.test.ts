import { describe, expect, it } from 'vitest';
import type { Bar, BarsResponse, Instrument } from '../api/client';
import { BarCache, withFresh, type BarsKey } from './bar-cache';

const bar = (time: number, close = 1): Bar => ({ time, open: 1, high: 2, low: 0, close, volume: 1 });
const key = (symbol: string): BarsKey => ({ assetClass: 'crypto', symbol, timeframe: '1h', session: 'regular' });
const response = (symbol: string, bars: Bar[]): BarsResponse => ({
  instrument: { symbol } as Instrument,
  timeframe: '1h',
  bars,
  has_more: false,
});

describe('withFresh', () => {
  it('replaces the same times, keeps older bars and newer live bars', () => {
    const old = [bar(1), bar(2), bar(3), bar(4), bar(5)];
    expect(withFresh(old, [bar(3, 9), bar(4, 9)]).map((b) => [b.time, b.close])).toEqual([
      [1, 1], [2, 1], [3, 9], [4, 9], [5, 1],
    ]);
  });

  it('drops the old bars when they stop before the fresh ones (a gap)', () => {
    expect(withFresh([bar(1), bar(2)], [bar(5), bar(6)]).map((b) => b.time)).toEqual([5, 6]);
  });

  it('keeps the old bars when nothing came back', () => {
    expect(withFresh([bar(1)], [])).toEqual([bar(1)]);
  });
});

describe('BarCache', () => {
  it('fetches the listed symbols one at a time and drops the unlisted', async () => {
    const asked: string[] = [];
    let inFlight = 0;
    const cache = new BarCache(async (_class, symbol) => {
      asked.push(symbol);
      expect(++inFlight).toBe(1);
      await Promise.resolve();
      inFlight--;
      return response(symbol, [bar(1)]);
    });
    cache.want([key('A'), key('B')]);
    await cache.fill();
    expect(asked).toEqual(['A', 'B']);
    expect(cache.get(key('A'))?.bars).toEqual([bar(1)]);

    cache.want([key('B')]);
    await cache.fill();
    expect(cache.get(key('A'))).toBeUndefined();
    expect(asked).toEqual(['A', 'B']); // B already kept
  });

  it('keeps only listed keys, the newest 5000 bars, and skips failures', async () => {
    const cache = new BarCache(async (_class, symbol) => {
      if (symbol === 'BAD') throw new Error('no');
      return response(symbol, []);
    });
    cache.want([key('A'), key('BAD')]);
    await cache.fill();
    expect(cache.get(key('BAD'))).toBeUndefined();

    cache.put(key('Z'), response('Z', [bar(1)]));
    expect(cache.get(key('Z'))).toBeUndefined();

    const many = Array.from({ length: 6000 }, (_, i) => bar(i));
    cache.put(key('A'), response('A', many));
    const kept = cache.get(key('A'))!;
    expect(kept.bars).toHaveLength(5000);
    expect(kept.bars[0]!.time).toBe(1000);
    expect(kept.has_more).toBe(true);
  });
});
