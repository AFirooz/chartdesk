// The current symbol's drawings in a list next to the drawing toolbar, with show /
// hide, lock and delete for each, and "Delete all" at the top right. The way back to
// a hidden drawing. (The right panel of PLAN.md F3 will hold this list.)

import type { Drawing } from '../drawings/store';
import { KIND_NAMES } from './drawing-dialog';
import { icon, iconButton } from './icons';

export interface DrawingListSource {
  list(): readonly Drawing[];
  update(next: Drawing): void;
  remove(id: string): void;
  select(id: string): void;
  /** Short detail after the name, e.g. a horizontal line's price. */
  describe(drawing: Drawing): string;
  /** How many drawings "delete all" would remove (the unlocked ones). */
  deletableCount(): number;
  /** Ask, then delete this symbol's unlocked drawings. */
  deleteAll(): void;
}

const KIND_ICONS = { line: 'line', hline: 'hline', box: 'box', frvp: 'frvp' } as const;

export class DrawingList {
  readonly element = document.createElement('div');

  constructor(private readonly source: DrawingListSource) {
    this.element.className = 'drawing-list';
    this.element.hidden = true;
    // Capture phase: the chart stops some mouse events from reaching the document.
    // The left toolbar keeps it open, so "hide all" can be watched in the list, and
    // so does the "delete all" confirmation.
    document.addEventListener(
      'mousedown',
      (event) => {
        const target = event.target as Element;
        if (!this.element.hidden && !target.closest('.drawing-list, #drawbar, dialog')) this.close();
      },
      true,
    );
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.close();
    });
  }

  get open(): boolean {
    return !this.element.hidden;
  }

  toggle(): void {
    if (this.open) this.close();
    else {
      this.element.hidden = false;
      this.render();
    }
  }

  close(): void {
    this.element.hidden = true;
  }

  /** Redraw if open; call whenever the drawings change. */
  render(): void {
    if (!this.open) return;
    const heading = document.createElement('h4');
    heading.textContent = 'Drawings';
    const drawings = this.source.list();
    if (drawings.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No drawings on this symbol.';
      this.element.replaceChildren(heading, empty);
      return;
    }
    const rows = drawings.map((drawing) => {
      const row = document.createElement('div');
      row.className = 'drawing-row';
      row.classList.toggle('off', !!drawing.hidden);
      const name = document.createElement('button');
      name.className = 'name';
      name.title = drawing.hidden ? 'Hidden: show it to select it' : 'Select';
      const detail = [this.source.describe(drawing), drawing.showOn ? `(${drawing.showOn} only)` : '']
        .filter(Boolean)
        .join(' ');
      name.append(icon(KIND_ICONS[drawing.kind]), `${KIND_NAMES[drawing.kind]}${detail ? ` ${detail}` : ''}`);
      name.addEventListener('click', () => {
        if (!drawing.hidden) this.source.select(drawing.id);
      });
      const eye = iconButton(drawing.hidden ? 'eyeOff' : 'eye', drawing.hidden ? 'Show' : 'Hide', () =>
        this.source.update({ ...drawing, hidden: drawing.hidden ? undefined : true }),
      );
      const lock = iconButton(drawing.locked ? 'lock' : 'unlock', drawing.locked ? 'Unlock' : 'Lock', () =>
        this.source.update({ ...drawing, locked: drawing.locked ? undefined : true }),
      );
      lock.classList.toggle('active', !!drawing.locked);
      const remove = iconButton('trash', drawing.locked ? 'Locked: unlock to delete' : 'Delete', () =>
        this.source.remove(drawing.id),
      );
      remove.disabled = !!drawing.locked;
      row.append(name, eye, lock, remove);
      return row;
    });
    const deleteAll = document.createElement('button');
    deleteAll.className = 'danger';
    deleteAll.textContent = 'Delete all';
    const count = this.source.deletableCount();
    deleteAll.disabled = count === 0;
    deleteAll.title =
      count === 0 ? 'Every drawing here is locked' : 'Delete every unlocked drawing on this symbol';
    deleteAll.addEventListener('click', () => this.source.deleteAll());
    const header = document.createElement('header');
    header.append(heading, deleteAll);
    this.element.replaceChildren(header, ...rows);
  }
}
