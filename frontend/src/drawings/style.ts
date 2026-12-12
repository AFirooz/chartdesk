// A drawing's look: the owner's choices over the defaults, and canvas helpers.
// A new drawing saves the theme's colour (theme.ts), so a theme switch never
// recolours it; DEFAULT_COLOR is only for drawings saved without one.

import type { LineStyleName } from '../indicators/common';
import {
  PROFILE_FILLS,
  type Drawing,
  type DrawingKind,
  type DrawingStyle,
  type LineWidth,
  type ProfileFill,
} from './types';

export const DEFAULT_COLOR = '#00bcd4';
/**
 * How each kind is styled. `look`: 'line' has a colour, width and line style of the
 * owner's choosing; 'filled' a fill as well; 'own' keeps its own fixed colours.
 * `width`: the line width it starts with.
 */
export const LOOKS: Record<DrawingKind, { look: 'line' | 'filled' | 'own'; width: LineWidth }> = {
  line: { look: 'line', width: 2 },
  hline: { look: 'line', width: 1 },
  box: { look: 'filled', width: 1 },
  frvp: { look: 'own', width: 1 },
};
export const DEFAULT_FILL_OPACITY = 0.12;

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
    width: style.width ?? LOOKS[drawing.kind].width,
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

/**
 * A new drawing's style: the theme's colour, saved so a theme switch never
 * changes it, plus the width and line style last chosen for the tool. The
 * volume profile keeps its own colours.
 */
export function startStyle(drawing: Drawing, last: DrawingStyle | undefined, color: string): Drawing {
  if (LOOKS[drawing.kind].look === 'own') return drawing;
  const { color: _color, fill: _fill, ...kept } = last ?? {};
  return { ...drawing, style: { ...kept, color } };
}

/** A box's fill is transparent at opacity 0 (PLAN.md F8). */
export function isFillClear(drawing: Drawing): boolean {
  return resolveStyle(drawing).fillOpacity === 0;
}

/** Make a box's fill transparent, or bring it back at the default opacity. */
export function withFillClear<D extends Drawing>(drawing: D, clear: boolean): D {
  return withStyle(drawing, { fillOpacity: clear ? 0 : DEFAULT_FILL_OPACITY });
}

type Profile = Extract<Drawing, { kind: 'frvp' }>;

/** The profile with one fill made transparent or not. */
export function withProfileClear(drawing: Profile, fill: ProfileFill, clear: boolean): Profile {
  const rest = (drawing.clear ?? []).filter((each) => each !== fill);
  const next = clear ? PROFILE_FILLS.filter((each) => each === fill || rest.includes(each)) : rest;
  return { ...drawing, clear: next.length > 0 ? next : undefined };
}

/** Every fill of the profile transparent? */
export const isProfileClear = (drawing: Profile): boolean =>
  PROFILE_FILLS.every((fill) => drawing.clear?.includes(fill));

/** The drawing with some style fields chosen. */
export function withStyle<D extends Drawing>(drawing: D, patch: DrawingStyle): D {
  return { ...drawing, style: { ...drawing.style, ...patch } };
}

export const LINE_STYLE_LABELS: Record<LineStyleName, string> = {
  solid: 'Solid',
  dashed: 'Dashed',
  dotted: 'Dotted',
};
