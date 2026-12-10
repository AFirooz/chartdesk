// A drawing's look: the owner's choices over the defaults, and canvas helpers.
// The defaults are the same in every theme. Choices made in Dark (the base theme)
// show in every theme; another theme's own choices win in that theme only.

import type { LineStyleName } from '../indicators/common';
import { BASE_THEME, theme, type ThemeName } from '../theme';
import type { Drawing, DrawingKind, DrawingStyle, LineWidth } from './store';

export const DEFAULT_COLOR = '#00bcd4';
const DEFAULT_WIDTH: Record<DrawingKind, LineWidth> = { line: 2, hline: 1, box: 1, frvp: 1 };
const DEFAULT_FILL_OPACITY = 0.12;

export interface ResolvedStyle {
  color: string;
  width: LineWidth;
  line: LineStyleName;
  fill: string;
  fillOpacity: number;
}

export function resolveStyle(drawing: Drawing, name: ThemeName = theme().name): ResolvedStyle {
  const style: DrawingStyle = {
    ...drawing.style,
    ...(name === BASE_THEME ? undefined : drawing.themeStyles?.[name]),
  };
  const color = style.color ?? DEFAULT_COLOR;
  return {
    color,
    width: style.width ?? DEFAULT_WIDTH[drawing.kind],
    line: style.line ?? 'solid',
    fill: style.fill ?? color,
    fillOpacity: style.fillOpacity ?? DEFAULT_FILL_OPACITY,
  };
}

/** Dash pattern in pixels for a line style at a width. */
export function dashFor(line: LineStyleName, width: number): number[] {
  if (line === 'dashed') return [4 + 2 * width, 3 + width];
  if (line === 'dotted') return [width, 1 + 2 * width];
  return [];
}

/** Set the context up to stroke in this style. */
export function applyStroke(context: CanvasRenderingContext2D, style: ResolvedStyle): void {
  context.strokeStyle = style.color;
  context.lineWidth = style.width;
  context.setLineDash(dashFor(style.line, style.width));
  context.lineCap = style.line === 'dotted' ? 'round' : 'butt';
}

export function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Crisp 1 px lines sit on half pixels; wider ones on whole pixels. */
export function crisp(value: number, width: number): number {
  return width % 2 === 1 ? Math.round(value) + 0.5 : Math.round(value);
}

/** What was chosen in this theme itself: the base style in Dark, the theme's own otherwise. */
export function themeChoices(drawing: Drawing, name: ThemeName): DrawingStyle | undefined {
  return name === BASE_THEME ? drawing.style : drawing.themeStyles?.[name];
}

/** The drawing with some style fields chosen in a theme (the current one by default). */
export function withStyle<D extends Drawing>(
  drawing: D,
  patch: DrawingStyle,
  name: ThemeName = theme().name,
): D {
  if (name === BASE_THEME) return { ...drawing, style: { ...drawing.style, ...patch } };
  const own = { ...drawing.themeStyles?.[name], ...patch };
  return { ...drawing, themeStyles: { ...drawing.themeStyles, [name]: own } };
}

export const LINE_STYLE_LABELS: Record<LineStyleName, string> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
};
