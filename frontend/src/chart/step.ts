// Moving through time by whole bars of one timeframe. Used to place times past the
// loaded bars: drawing anchors in the future, the Ichimoku projection. Most bars have
// a fixed length; a month does not, so monthly bars step by calendar month in UTC.

import type { Timeframe } from '../api/client';

export interface Step {
  /** The open time `bars` bars after the bar that opens at `time`; negative goes back. */
  add(time: number, bars: number): number;
  /** Bars from `from` to `to`, with a fraction for part of a bar. */
  between(from: number, to: number): number;
}

export function fixedStep(seconds: number): Step {
  return {
    add: (time, bars) => time + bars * seconds,
    between: (from, to) => (to - from) / seconds,
  };
}

const monthIndex = (time: number): number => {
  const date = new Date(time * 1000);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};
const monthStart = (index: number): number =>
  Date.UTC(Math.floor(index / 12), ((index % 12) + 12) % 12, 1) / 1000;
/** Months since year 0, with the fraction of the month `time` is into. */
const monthPosition = (time: number): number => {
  const index = monthIndex(time);
  const start = monthStart(index);
  return index + (time - start) / (monthStart(index + 1) - start);
};

export const MONTH_STEP: Step = {
  add: (time, bars) => monthStart(monthIndex(time) + bars),
  between: (from, to) => monthPosition(to) - monthPosition(from),
};

const SECONDS: Record<Exclude<Timeframe, '1mo'>, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
};

export function stepOf(timeframe: Timeframe): Step {
  return timeframe === '1mo' ? MONTH_STEP : fixedStep(SECONDS[timeframe]);
}
