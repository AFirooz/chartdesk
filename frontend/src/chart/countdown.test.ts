import { describe, expect, it } from 'vitest';
import { closeTime, formatCountdown, newYorkTime } from './countdown';

const utc = (year: number, month: number, day: number, hour = 0): number =>
  Date.UTC(year, month - 1, day, hour) / 1000;

describe('closeTime', () => {
  it('is the next bar for crypto and intraday bars', () => {
    expect(closeTime('crypto', '1h', utc(2026, 7, 15, 10))).toBe(utc(2026, 7, 15, 11));
    expect(closeTime('crypto', '1d', utc(2026, 7, 15))).toBe(utc(2026, 7, 16));
    expect(closeTime('crypto', '1mo', utc(2026, 2, 1))).toBe(utc(2026, 3, 1));
    expect(closeTime('equity', '5m', utc(2026, 7, 15, 14))).toBe(utc(2026, 7, 15, 14) + 300);
    expect(closeTime('fx', '4h', utc(2026, 7, 15, 8))).toBe(utc(2026, 7, 15, 12));
  });

  it('ends a stock day at 20:00 New York, summer and winter', () => {
    expect(closeTime('equity', '1d', utc(2026, 7, 15))).toBe(utc(2026, 7, 16, 0));
    expect(closeTime('equity', '1d', utc(2026, 1, 15))).toBe(utc(2026, 1, 16, 1));
  });

  it('ends an FX day at 17:00 New York, also on the day the clocks change', () => {
    expect(closeTime('fx', '1d', utc(2026, 7, 15))).toBe(utc(2026, 7, 15, 21));
    expect(closeTime('fx', '1d', utc(2026, 3, 8))).toBe(utc(2026, 3, 8, 21));
    expect(closeTime('fx', '1d', utc(2026, 1, 15))).toBe(utc(2026, 1, 15, 22));
  });

  it('ends a week on Friday and a month on its last weekday', () => {
    expect(closeTime('fx', '1w', utc(2026, 7, 13))).toBe(utc(2026, 7, 17, 21)); // Monday's bar
    expect(closeTime('equity', '1mo', utc(2026, 5, 1))).toBe(utc(2026, 5, 30, 0)); // May 31 is a Sunday
  });

  it('ends an intraday stock bar at the regular close when extended hours are hidden', () => {
    expect(closeTime('equity', '1h', utc(2026, 7, 15, 19) + 1800, 'regular')).toBe(utc(2026, 7, 15, 20));
    expect(closeTime('equity', '4h', utc(2026, 1, 15, 18) + 1800, 'regular')).toBe(utc(2026, 1, 15, 21));
    expect(closeTime('equity', '1h', utc(2026, 7, 15, 14) + 1800, 'regular')).toBe(utc(2026, 7, 15, 15) + 1800);
    expect(closeTime('equity', '1h', utc(2026, 7, 15, 19) + 1800)).toBe(utc(2026, 7, 15, 20) + 1800);
    expect(closeTime('crypto', '1h', utc(2026, 7, 15, 19), 'regular')).toBe(utc(2026, 7, 15, 20));
  });

  it('converts New York wall-clock times', () => {
    expect(newYorkTime(utc(2026, 11, 1), 1)).toBe(utc(2026, 11, 1, 5)); // after the clocks go back
  });
});

describe('formatCountdown', () => {
  it('shows minutes, hours or days', () => {
    expect(formatCountdown(45 * 60 + 7)).toBe('45:07');
    expect(formatCountdown(3 * 3600 + 45 * 60 + 7.9)).toBe('03:45:07');
    expect(formatCountdown(2 * 86400 + 3 * 3600 + 5)).toBe('2d 03h');
    expect(formatCountdown(-5)).toBe('00:00');
  });
});
