// A drawing's look: the owner's choices over the defaults, and canvas helpers.
// The defaults move into the theme in PLAN.md F6.

import type { LineStyleName } from '../indicators/common';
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

export function resolveStyle(drawing: Drawing): ResolvedStyle {
  const style = drawing.style ?? {};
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

/** The drawing with some style fields chosen. */
export function withStyle<D extends Drawing>(drawing: D, patch: DrawingStyle): D {
  return { ...drawing, style: { ...drawing.style, ...patch } };
}

export const LINE_STYLE_LABELS: Record<LineStyleName, string> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
};
