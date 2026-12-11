// Plain-text notes per symbol (not per timeframe or drawing), with the time of the
// last edit. One saved object for every symbol, so the list can mark the symbols
// that have notes.

import { load, save } from './storage';
import type { ListedSymbol } from './watchlist';

const NOTES_KEY = 'chartdesk.notes';
const MODE_KEY = 'chartdesk.notesMode';

/** Writing in the text box, or reading the Markdown rendered. */
export type NotesMode = 'edit' | 'preview';

export interface Note {
  text: string;
  /** Last edit, epoch milliseconds. */
  edited: number;
}

export type Notes = Readonly<Record<string, Note>>;

const keyOf = (item: ListedSymbol): string => `${item.assetClass}:${item.symbol}`;

export function noteFor(notes: Notes, item: ListedSymbol): Note | undefined {
  return notes[keyOf(item)];
}

/** The new set of notes. Blank text removes the symbol's note, and its mark. */
export function setNote(notes: Notes, item: ListedSymbol, text: string, now: number): Notes {
  const out = { ...notes };
  if (text.trim() === '') delete out[keyOf(item)];
  else out[keyOf(item)] = { text, edited: now };
  return out;
}

/** Keep the well-formed, non-blank notes. */
export function parseNotes(raw: unknown): Notes {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, Note> = {};
  for (const [key, value] of Object.entries(raw as Record<string, Partial<Note>>)) {
    const ok =
      typeof value?.text === 'string' &&
      value.text.trim() !== '' &&
      typeof value.edited === 'number' &&
      Number.isFinite(value.edited);
    if (ok) out[key] = { text: value.text!, edited: value.edited! };
  }
  return out;
}

export function loadNotes(): Notes {
  return parseNotes(load(NOTES_KEY));
}

export function saveNotes(notes: Notes): void {
  save(NOTES_KEY, notes);
}

export function loadNotesMode(): NotesMode {
  return load(MODE_KEY) === 'preview' ? 'preview' : 'edit';
}

export function saveNotesMode(mode: NotesMode): void {
  save(MODE_KEY, mode);
}

/** "Edited 10 Dec 2026, 19:05", in local time. */
export function editedLabel(edited: number): string {
  const when = new Date(edited).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `Edited ${when}`;
}
