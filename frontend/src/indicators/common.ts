// Shared by every indicator: the price sources, the output point, and the
// definition shape the settings dialog and the chart layer are built on.

import type { Bar } from '../api/client';
import type { Step } from '../chart/step';

export const SOURCES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'] as const;
export type Source = (typeof SOURCES)[number];

export interface Point {
  time: number; // UTC epoch seconds
  value: number; // NaN: a gap in the line (never first or last)
}

/** A line's value at `time`; undefined when the line has none there (before it starts, a gap, past its end). */
export function valueAt(points: readonly Point[], time: number): number | undefined {
  for (let i = points.length - 1; i >= 0; i--) {
    const point = points[i]!;
    if (point.time === time) return Number.isNaN(point.value) ? undefined : point.value;
    if (point.time < time) return undefined;
  }
  return undefined;
}

export function sourceValue(bar: Bar, source: Source): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'close':
      return bar.close;
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
  }
}

// --- settings ---------------------------------------------------------------

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyleName = (typeof LINE_STYLES)[number];

/** In pixels; for indicator lines and drawings alike. */
export const LINE_WIDTHS = [1, 2, 3, 4] as const;
export type LineWidth = (typeof LINE_WIDTHS)[number];

export interface LineSettings {
  color: string; // #rrggbb
  width: LineWidth;
  style: LineStyleName;
}

/** A line's saved settings: only what the owner chose; the rest is the line's default. */
export type LineChoice = Partial<LineSettings>;

export type InputValue = number | Source;
export type Inputs = Record<string, InputValue>;

export type InputDef =
  | { key: string; label: string; kind: 'int'; default: number; min: number; max: number }
  | {
      key: string;
      label: string;
      kind: 'float';
      default: number;
      min: number;
      max: number;
      step: number;
    }
  | { key: string; label: string; kind: 'source'; default: Source };

export interface LineDef {
  key: string;
  label: string;
  default: LineSettings;
  /** Drawn as columns from zero (MACD's histogram); width and style do not apply. */
  kind?: 'histogram';
}

/**
 * How a pane's values read on its scale and in the legend: like the symbol's prices,
 * with K / M / B for large numbers (volume), or with a fixed number of decimals.
 */
export type ValueFormat = 'price' | 'compact' | number;

/** An indicator in its own pane under the price chart. */
export interface PaneDef {
  format: ValueFormat;
}

export interface IndicatorDef {
  type: string;
  name: string;
  /** Other names the Indicators menu filter also matches, e.g. "SMMA" for WSMA. */
  alsoKnownAs?: string[];
  inputs: InputDef[];
  lines: LineDef[];
  /** Two line keys to shade between (first above second = green). */
  cloud?: [string, string];
  /** In its own pane under the price chart; on the price chart when absent. */
  pane?: PaneDef;
  /** Fixed horizontal guides in the pane (RSI 30 and 70). */
  levels?(inputs: Inputs): number[];
  /**
   * Bars of history a recursive indicator needs before its values settle.
   * Omit for indicators that only look at a fixed window.
   */
  warmup?(inputs: Inputs): number;
  /** Short text for the legend, e.g. "LSMA 25 close". */
  title(inputs: Inputs): string;
  /** One series of points per line key. `step` moves by the chart's bars. */
  compute(bars: Bar[], inputs: Inputs, step: Step): Record<string, Point[]>;
}

export function line(color: string, width: LineWidth = 1): LineSettings {
  return { color, width, style: 'solid' };
}
