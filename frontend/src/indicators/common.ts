// Shared by every indicator: the price sources, the output point, and the
// definition shape the settings dialog and the chart layer are built on.

import type { Bar } from '../api/client';
import type { Step } from '../chart/step';
import type { ThemeName } from '../theme';

export const SOURCES = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'] as const;
export type Source = (typeof SOURCES)[number];

export interface Point {
  time: number; // UTC epoch seconds
  value: number;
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

export interface LineSettings {
  color: string; // #rrggbb
  width: 1 | 2 | 3 | 4;
  style: LineStyleName;
  visible: boolean;
}

export type LineFormat = Pick<LineSettings, 'color' | 'width' | 'style'>;

/**
 * A line's saved settings: only what the owner chose; `visible` is always saved.
 * The format fields are the choices made in Dark (the base theme) and show in
 * every theme; `themes` holds another theme's own choices, which win there only.
 */
export type LineChoice = Partial<LineFormat> & {
  visible: boolean;
  themes?: Partial<Record<ThemeName, Partial<LineFormat>>>;
};

export type InputValue = number | Source;
export type Inputs = Record<string, InputValue>;

export type InputDef =
  | { key: string; label: string; kind: 'int'; default: number; min: number; max: number }
  | { key: string; label: string; kind: 'source'; default: Source };

export interface LineDef {
  key: string;
  label: string;
  default: LineSettings;
}

export interface IndicatorDef {
  type: string;
  name: string;
  inputs: InputDef[];
  lines: LineDef[];
  /** Two line keys to shade between (first above second = green). */
  cloud?: [string, string];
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

export function line(color: string, width: LineSettings['width'] = 1): LineSettings {
  return { color, width, style: 'solid', visible: true };
}
