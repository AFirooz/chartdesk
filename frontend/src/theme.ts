// The look of the app: one named set of colours and default line formats for the
// chart, the price bars, the canvas layers and the defaults of indicator lines,
// drawings and the volume profile. The page's own colours are CSS variables in
// style.css, chosen by the same name (`<html data-theme="...">`).
//
// Only defaults live here. A colour or format the owner chose is stored with the
// line or drawing and wins in every theme.

import type { LineSettings, LineStyleName } from './indicators/common';

export const THEME_NAMES = ['dark', 'mono'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

export type LineFormat = Pick<LineSettings, 'color' | 'width' | 'style'>;

export interface Theme {
  name: ThemeName;
  label: string;
  chart: {
    background: string;
    text: string;
    border: string;
    crosshair: string;
    crosshairLabel: string;
  };
  /** Candles, or OHLC bars (a stick with the open ticked left, the close right). */
  priceBars: 'candles' | 'bars';
  up: string;
  down: string;
  /** The last-price label and line, by the last bar's direction. */
  lastUp: string;
  lastDown: string;
  /** Drawings the owner gave no colour. */
  drawing: string;
  /** Selection handles' outline. */
  handle: string;
  /** Labels drawn over the chart: their backdrop and text. */
  overlay: { background: string; text: string };
  cloud: { above: string; below: string };
  profile: {
    valueAreaUp: string;
    valueAreaDown: string;
    up: string;
    down: string;
    box: string;
    edge: string;
    levels: string;
    levelStyle: LineStyleName;
    poc: string;
  };
  /**
   * Default format of an indicator line. `index` counts every line of every
   * indicator on the chart in the order they were added; `own` is the indicator's
   * own default for the line.
   */
  indicatorLine(index: number, own: LineFormat): LineFormat;
}

export const DARK: Theme = {
  name: 'dark',
  label: 'Dark',
  chart: {
    background: '#14171f',
    text: '#d1d4dc',
    border: '#2a2e39',
    crosshair: '#2b2e37',
    crosshairLabel: '#363a45',
  },
  priceBars: 'candles',
  up: '#26a69a',
  down: '#ef5350',
  lastUp: '#26a69a',
  lastDown: '#ef5350',
  drawing: '#00bcd4',
  handle: '#00bcd4',
  overlay: { background: 'rgba(20, 23, 31, 0.85)', text: '#d1d4dc' },
  cloud: { above: 'rgba(76, 175, 80, 0.14)', below: 'rgba(244, 67, 54, 0.14)' },
  profile: {
    valueAreaUp: 'rgba(41, 98, 255, 0.7)',
    valueAreaDown: 'rgba(251, 192, 45, 0.7)',
    up: 'rgba(41, 98, 255, 0.16)',
    down: 'rgba(120, 123, 134, 0.16)',
    box: 'rgba(120, 123, 134, 0.04)',
    edge: '#3a3e4a',
    levels: '#787b86',
    levelStyle: 'dotted',
    poc: '#f23645',
  },
  indicatorLine: (_index, own) => own,
};

const WHITE = '#ffffff';
const GREY = '#8c8c8c';

/** Mono tells lines apart by format: thick white, dashed, dotted, then thin grey. */
const MONO_LINES: LineFormat[] = [
  { color: WHITE, width: 2, style: 'solid' },
  { color: WHITE, width: 2, style: 'dashed' },
  { color: WHITE, width: 2, style: 'dotted' },
  { color: GREY, width: 1, style: 'solid' },
  { color: GREY, width: 1, style: 'dashed' },
  { color: GREY, width: 1, style: 'dotted' },
];

export const MONO: Theme = {
  name: 'mono',
  label: 'Mono',
  chart: {
    background: '#000000',
    text: '#c8c8c8',
    border: '#262626',
    crosshair: '#4a4a4a',
    crosshairLabel: '#3a3a3a',
  },
  priceBars: 'bars',
  up: WHITE,
  down: WHITE,
  lastUp: '#26a69a',
  lastDown: '#ef5350',
  drawing: WHITE,
  handle: WHITE,
  overlay: { background: 'rgba(0, 0, 0, 0.85)', text: '#c8c8c8' },
  cloud: { above: 'rgba(255, 255, 255, 0.10)', below: 'rgba(140, 140, 140, 0.10)' },
  profile: {
    valueAreaUp: 'rgba(255, 255, 255, 0.55)',
    valueAreaDown: 'rgba(255, 255, 255, 0.32)',
    up: 'rgba(140, 140, 140, 0.24)',
    down: 'rgba(140, 140, 140, 0.14)',
    box: 'rgba(255, 255, 255, 0.03)',
    edge: '#404040',
    levels: GREY,
    levelStyle: 'dotted',
    poc: WHITE,
  },
  indicatorLine: (index) => MONO_LINES[index % MONO_LINES.length]!,
};

export const THEMES: Record<ThemeName, Theme> = { dark: DARK, mono: MONO };
const STORAGE_KEY = 'chartdesk.theme';

let current: Theme = loadTheme();

function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return THEMES[saved as ThemeName] ?? DARK;
  } catch {
    return DARK;
  }
}

/** The theme in use. The canvas layers read it each time they draw. */
export function theme(): Theme {
  return current;
}

/** Switch theme and remember it. The caller restyles the chart and the layers. */
export function setTheme(name: ThemeName): Theme {
  current = THEMES[name];
  localStorage.setItem(STORAGE_KEY, name);
  applyPageTheme();
  return current;
}

/** Point the page's CSS variables at the current theme. */
export function applyPageTheme(): void {
  document.documentElement.dataset.theme = current.name;
}

/** Black or white, whichever reads better on this #rrggbb background. */
export function textOn(background: string): string {
  const value = Number.parseInt(background.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#000000' : '#ffffff';
}
