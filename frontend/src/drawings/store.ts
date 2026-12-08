// Drawing data and its persistence. Anchors are data coordinates (time, price),
// never pixels, so drawings survive zoom, scroll, timeframe changes and the log toggle.

import type { AssetClass } from '../api/client';

export interface Anchor {
  time: number; // UTC epoch seconds
  price: number;
}

export type Drawing =
  | { id: string; kind: 'line'; a: Anchor; b: Anchor }
  | { id: string; kind: 'hline'; price: number }
  | { id: string; kind: 'box'; a: Anchor; b: Anchor }
  // Fixed range volume profile: start <= time < end; valueArea is a share (0.7 = 70%).
  // Only the range and options are saved; the profile is recomputed on load.
  | { id: string; kind: 'frvp'; start: number; end: number; rows: number; valueArea: number };

export type DrawingKind = Drawing['kind'];

function key(assetClass: AssetClass, symbol: string): string {
  return `chartdesk.drawings.${assetClass}.${symbol}`;
}

const isAnchor = (value: unknown): value is Anchor =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Anchor).time) &&
  Number.isFinite((value as Anchor).price);

/** Keep only well-formed drawings; saved data may be from an older version. */
export function parseDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item: Drawing): boolean => {
    if (typeof item?.id !== 'string') return false;
    if (item.kind === 'hline') return Number.isFinite(item.price);
    if (item.kind === 'line' || item.kind === 'box') return isAnchor(item.a) && isAnchor(item.b);
    if (item.kind === 'frvp') {
      return (
        Number.isFinite(item.start) &&
        Number.isFinite(item.end) &&
        item.end > item.start &&
        Number.isInteger(item.rows) &&
        item.rows >= 1 &&
        item.valueArea > 0 &&
        item.valueArea <= 1
      );
    }
    return false;
  });
}

export function loadDrawings(assetClass: AssetClass, symbol: string): Drawing[] {
  try {
    return parseDrawings(JSON.parse(localStorage.getItem(key(assetClass, symbol)) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveDrawings(assetClass: AssetClass, symbol: string, drawings: Drawing[]): void {
  if (drawings.length === 0) localStorage.removeItem(key(assetClass, symbol));
  else localStorage.setItem(key(assetClass, symbol), JSON.stringify(drawings));
}
