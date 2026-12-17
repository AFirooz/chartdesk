// The owner's symbol list for the right panel: asset class and symbol, in the
// owner's order, no duplicates, each one flagged or not.

import type { AssetClass } from './api/client';
import { load, save } from './storage';

const LIST_KEY = 'monkcharts.symbols';
const PANEL_KEY = 'monkcharts.panelOpen';
const ASSET_CLASSES: readonly AssetClass[] = ['crypto', 'equity', 'fx'];

export interface ListedSymbol {
  assetClass: AssetClass;
  symbol: string;
  flagged?: true; // the owner's mark, toggled from the list
}

export const sameSymbol = (a: ListedSymbol, b: ListedSymbol): boolean =>
  a.assetClass === b.assetClass && a.symbol === b.symbol;

/** Appended at the end; a symbol already listed stays where it is. */
export function addSymbol(list: readonly ListedSymbol[], item: ListedSymbol): ListedSymbol[] {
  if (list.some((entry) => sameSymbol(entry, item))) return [...list];
  const entry: ListedSymbol = { assetClass: item.assetClass, symbol: item.symbol };
  if (item.flagged === true) entry.flagged = true;
  return [...list, entry];
}

/** Flag the entry, or unflag it if flagged. */
export function toggleFlag(list: readonly ListedSymbol[], item: ListedSymbol): ListedSymbol[] {
  return list.map((entry) => {
    if (!sameSymbol(entry, item)) return entry;
    const { flagged, ...rest } = entry;
    return flagged ? rest : { ...rest, flagged: true };
  });
}

export function removeSymbol(list: readonly ListedSymbol[], item: ListedSymbol): ListedSymbol[] {
  return list.filter((entry) => !sameSymbol(entry, item));
}

/** Move the entry at `from` so it ends up at index `to`. */
export function moveSymbol(list: readonly ListedSymbol[], from: number, to: number): ListedSymbol[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item!);
  return out;
}

/** Keep the well-formed entries, first of each symbol only. */
export function parseList(raw: unknown): ListedSymbol[] {
  if (!Array.isArray(raw)) return [];
  let list: ListedSymbol[] = [];
  for (const entry of raw as Partial<ListedSymbol>[]) {
    const ok =
      ASSET_CLASSES.includes(entry?.assetClass as AssetClass) &&
      typeof entry?.symbol === 'string' &&
      entry.symbol.length > 0;
    if (ok) list = addSymbol(list, entry as ListedSymbol);
  }
  return list;
}

export function loadList(): ListedSymbol[] {
  return parseList(load(LIST_KEY));
}

export function saveList(list: readonly ListedSymbol[]): void {
  save(LIST_KEY, list);
}

/** The panel starts open. */
export function loadPanelOpen(): boolean {
  return load(PANEL_KEY) !== false;
}

export function savePanelOpen(open: boolean): void {
  save(PANEL_KEY, open);
}
