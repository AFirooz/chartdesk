// The look of the app around the analysis: the chart (background, text, axes,
// crosshair), the price bars and the last-price label. The page's own colours are
// CSS variables in style.css, chosen by the same name (`<html data-theme="...">`).
//
// Drawings, indicator lines, the cloud and the volume profile have no theme
// colours: they start the same in every theme. Their look is set by hand, per
// theme: what is chosen in Dark (the base theme) shows in every theme unless that
// theme has its own choice (`themeStyles` on a drawing, `themes` on a line).

export const THEME_NAMES = ['dark', 'mono'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

/** Choices made in this theme are saved as the drawing's or line's own style. */
export const BASE_THEME: ThemeName = 'dark';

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
  /** The last-price label, by the last bar's direction. */
  lastUp: string;
  lastDown: string;
  /** Selection handles' outline. */
  handle: string;
  /** Labels drawn over the chart: their backdrop and text. */
  overlay: { background: string; text: string };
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
  handle: '#00bcd4',
  overlay: { background: 'rgba(20, 23, 31, 0.85)', text: '#d1d4dc' },
};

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
  up: '#ffffff',
  down: '#ffffff',
  lastUp: '#26a69a',
  lastDown: '#ef5350',
  handle: '#ffffff',
  overlay: { background: 'rgba(0, 0, 0, 0.85)', text: '#c8c8c8' },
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
