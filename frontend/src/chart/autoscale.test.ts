import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { fitWithoutSpikes } from './autoscale';

const bar = (open: number, high: number, low: number, close: number): Bar => ({
  time: 0,
  open,
  high,
  low,
  close,
  volume: 1,
});

describe('fitWithoutSpikes', () => {
  // Coinbase BTC/USD 2017-04-15, as served: low 0.06 between 1173.13 and 1178.85.
  const spike = bar(1173.13, 1190.99, 0.06, 1178.85);
  const normal = [bar(1200, 1234, 1190, 1210), bar(1210, 1220, 1148.98, 1177)];

  it('leaves the fit to the chart when no wick is a spike', () => {
    expect(fitWithoutSpikes(normal, 0, 1)).toBeNull();
    // An 89% wick that recovered, and a crash where the close fell too, are real moves.
    expect(fitWithoutSpikes([bar(100, 101, 11, 95), bar(100, 100, 5, 6)], 0, 1)).toBeNull();
  });

  it('fits to the candle body where a wick is a spike', () => {
    expect(fitWithoutSpikes([...normal, spike], 0, 2)).toEqual({ min: 1148.98, max: 1234 });
    expect(fitWithoutSpikes([bar(10, 500, 9, 11)], 0, 0)).toEqual({ min: 9, max: 11 });
  });

  it('looks only at the given range, clamped to the bars', () => {
    expect(fitWithoutSpikes([...normal, spike], 0, 1)).toBeNull();
    expect(fitWithoutSpikes([...normal, spike], -5, 99)).toEqual({ min: 1148.98, max: 1234 });
    expect(fitWithoutSpikes([], 0, 10)).toBeNull();
  });

  it('never changes the bars', () => {
    const bars = [spike];
    fitWithoutSpikes(bars, 0, 0);
    expect(bars[0]).toEqual(bar(1173.13, 1190.99, 0.06, 1178.85));
  });
});
