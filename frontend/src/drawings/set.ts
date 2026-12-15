// The drawings of the symbol on screen: which there are, which one is selected, and
// "hide all". Every change that is to be kept is saved here. No DOM and no chart: the
// layer (layer.ts) turns the mouse and the keys into calls and paints what this holds.

import type { SymbolRef } from '../api/client';
import { kindOf } from './kinds';
import {
  loadAllHidden,
  loadDrawings,
  saveAllHidden,
  saveDrawings,
  saveLastStyle,
  shownOnScale,
  type Drawing,
} from './store';

export class DrawingSet {
  /** Called when the drawings, the selection or "hide all" change. */
  onChange?: () => void;

  private drawings: Drawing[] = [];
  private selected?: string;
  private hiddenAll = false;
  private symbol?: SymbolRef; // none before the first chart: nothing is saved then

  /** `isLog`: whether the chart is on the log scale now; a drawing can be set to show on one scale only. */
  constructor(private readonly isLog: () => boolean) {}

  /** Another symbol is on screen: its drawings and its "hide all", with nothing selected. */
  open({ assetClass, symbol }: SymbolRef): void {
    this.symbol = { assetClass, symbol };
    this.drawings = loadDrawings(assetClass, symbol);
    this.hiddenAll = loadAllHidden(assetClass, symbol);
    this.selected = undefined;
    this.changed(false);
  }

  list(): readonly Drawing[] {
    return this.drawings;
  }

  /** On screen: not under "hide all", not hidden itself, and shown on the chart's scale. */
  isVisible(drawing: Drawing): boolean {
    return !this.hiddenAll && !drawing.hidden && shownOnScale(drawing, this.isLog());
  }

  /** The selected drawing, when it is on screen. */
  current(): Drawing | undefined {
    const drawing = this.drawings.find((item) => item.id === this.selected);
    return drawing && this.isVisible(drawing) ? drawing : undefined;
  }

  get allHidden(): boolean {
    return this.hiddenAll;
  }

  /**
   * "Hide all" on this symbol: hides its drawings without touching each one's own hidden
   * setting. Nothing stays selected.
   */
  setAllHidden(on: boolean): void {
    this.hiddenAll = on;
    if (this.symbol) saveAllHidden(this.symbol.assetClass, this.symbol.symbol, on);
    this.changed(false);
  }

  /** Select a drawing that is on screen, or nothing. */
  select(id: string | undefined): void {
    if (id !== undefined) {
      const drawing = this.drawings.find((item) => item.id === id);
      if (!drawing || !this.isVisible(drawing)) return;
    }
    this.selected = id;
    this.changed(false);
  }

  /** A drawing just placed: kept, and selected. */
  add(drawing: Drawing): void {
    this.drawings = [...this.drawings, drawing];
    this.selected = drawing.id;
    this.changed();
  }

  /**
   * Replace a drawing (same id) after its settings were edited. Its style is remembered
   * for the next drawing of its kind. `middle`: the time at mid-screen, for a kind that
   * has to fill something in.
   */
  update(next: Drawing, middle: () => number): void {
    const previous = this.drawings.find((drawing) => drawing.id === next.id);
    if (!previous) return;
    next = kindOf(next.kind).edited?.(next, middle) ?? next;
    if (JSON.stringify(previous.style) !== JSON.stringify(next.style)) {
      saveLastStyle(next.kind, next.style);
    }
    this.drawings = this.drawings.map((drawing) => (drawing.id === next.id ? next : drawing));
    this.changed();
  }

  /** A drawing during a drag: changed on screen, not saved until `save`. A locked one does not move. */
  move(id: string, change: (drawing: Drawing) => Drawing): void {
    const moving = this.drawings.find((drawing) => drawing.id === id);
    if (!moving || moving.locked) return;
    this.drawings = this.drawings.map((drawing) => (drawing === moving ? change(drawing) : drawing));
    this.onChange?.();
  }

  /** The drag ended: keep the drawings as they are now. */
  save(): void {
    this.changed();
  }

  /** Delete one drawing, unless it is locked. */
  remove(id: string): void {
    const drawing = this.drawings.find((item) => item.id === id);
    if (!drawing || drawing.locked) return;
    this.drawings = this.drawings.filter((item) => item.id !== id);
    this.changed();
  }

  /** How many drawings "delete all" would remove: every one that is not locked. */
  deletableCount(): number {
    return this.drawings.filter((drawing) => !drawing.locked).length;
  }

  /** Delete every drawing on this symbol except the locked ones. */
  removeAll(): void {
    this.drawings = this.drawings.filter((drawing) => drawing.locked);
    this.changed();
  }

  /** What is on screen may have changed (the scale, the theme): a drawing no longer on it is deselected. */
  refresh(): void {
    this.changed(false);
  }

  /** After any change: save (unless nothing to keep changed), drop a selection that is gone, tell the listener. */
  private changed(save = true): void {
    if (save && this.symbol) saveDrawings(this.symbol.assetClass, this.symbol.symbol, this.drawings);
    if (this.selected && !this.current()) this.selected = undefined;
    this.onChange?.();
  }
}
