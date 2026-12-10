import { describe, expect, it } from 'vitest';
import { crosshairKind, formatCrosshair, formatTick } from './time';

const DEC_1_UTC = Date.UTC(2026, 11, 1) / 1000; // Tue 1 Dec 2026 00:00 UTC
const LA = 'America/Los_Angeles'; // 16:00 on Mon 30 Nov there

describe('time-axis labels', () => {
  it('shows clock times in the given (browser) zone', () => {
    expect(formatTick(DEC_1_UTC, 'time', LA)).toBe('16:00');
    expect(formatTick(DEC_1_UTC, 'time', 'Asia/Tokyo')).toBe('09:00');
  });

  it('shows dates in UTC, because the marks sit on UTC boundaries', () => {
    expect(formatTick(DEC_1_UTC, 'day', LA)).toBe('1');
    expect(formatTick(DEC_1_UTC, 'month', LA)).toBe('Dec');
    expect(formatTick(Date.UTC(2027, 0, 1) / 1000, 'year', LA)).toBe('2027');
  });
});

describe('crosshair label', () => {
  it('shows local date and time for intraday bars', () => {
    expect(formatCrosshair(DEC_1_UTC, 'time', LA)).toBe('Mon 30 Nov 2026 16:00');
  });

  it('shows the UTC date for daily and weekly bars', () => {
    expect(formatCrosshair(DEC_1_UTC, 'date', LA)).toBe('Tue 1 Dec 2026');
  });

  it('keeps the date of a stock daily bar stamped at midnight New York time', () => {
    expect(formatCrosshair(DEC_1_UTC + 5 * 3600, 'date')).toBe('Tue 1 Dec 2026');
  });

  it('shows month and year for monthly bars', () => {
    expect(formatCrosshair(DEC_1_UTC, 'month', LA)).toBe('Dec 2026');
  });

  it('picks the label by timeframe', () => {
    expect(['5m', '4h', '1d', '1w', '1mo'].map((t) => crosshairKind(t as never))).toEqual([
      'time',
      'time',
      'date',
      'date',
      'month',
    ]);
  });
});
