// Every kind of drawing, once. Adding a kind: its type in types.ts, its look in
// style.ts, its own file with a Kind, a line here, and its controls in
// ui/drawing-kinds.ts; the compiler asks for each.

import { boxKind } from './box';
import { frvpKind } from './frvp';
import { hlineKind } from './hline';
import type { Kind } from './kind';
import { lineKind } from './line';
import type { Drawing, DrawingKind } from './types';

export const KINDS: { [K in DrawingKind]: Kind<Extract<Drawing, { kind: K }>> } = {
  line: lineKind,
  hline: hlineKind,
  box: boxKind,
  frvp: frvpKind,
};

export const DRAWING_KINDS = Object.keys(KINDS) as DrawingKind[];

/** The kind of a drawing known only at run time. Give it drawings of that kind only. */
export function kindOf(kind: DrawingKind): Kind<Drawing> {
  return KINDS[kind] as unknown as Kind<Drawing>;
}
