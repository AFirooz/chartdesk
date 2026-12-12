// The current symbol's notes, under the symbol list: saved as you type, written in
// Markdown with a preview, and expandable to fill the page.

import type { SymbolRef } from '../api/client';
import {
  editedLabel,
  loadNotes,
  loadNotesMode,
  noteFor,
  saveNotes,
  saveNotesMode,
  setNote,
  type NotesMode,
} from '../notes';
import { iconButton, setIcon } from './icons';
import { renderMarkdown } from './markdown';

export class NotesEditor {
  /** The section to place in the page; it moves into a dialog and back for the full page. */
  readonly element = document.createElement('section');
  private notes = loadNotes();
  private current?: SymbolRef;
  private mode: NotesMode = loadNotesMode();
  private readonly title = document.createElement('span');
  private readonly text = document.createElement('textarea');
  private readonly edited = document.createElement('p');
  private readonly preview = document.createElement('div');
  private readonly dialog = document.createElement('dialog');
  private readonly expandButton: HTMLButtonElement;
  private readonly modeButton: HTMLButtonElement;
  /** Where the section sits in the page while it is shown full. */
  private home?: { parent: Node; next: Node | null };

  /** `onMarkChange`: a symbol gained or lost its note (the list marks symbols that have one). */
  constructor(private readonly onMarkChange: () => void) {
    this.expandButton = iconButton('expand', 'Expand the notes', () => this.setFull(!this.full));
    this.modeButton = iconButton('eye', '', () =>
      this.setMode(this.mode === 'edit' ? 'preview' : 'edit'),
    );
    const heading = document.createElement('h4');
    heading.textContent = 'Notes';
    this.title.className = 'notes-symbol';
    const header = document.createElement('header');
    header.append(heading, this.title, this.modeButton, this.expandButton);
    this.text.spellcheck = false;
    this.text.disabled = true;
    this.text.addEventListener('input', () => this.edit());
    this.edited.className = 'notes-edited';
    this.element.className = 'panel-notes';
    this.preview.className = 'notes-preview';
    this.preview.title = 'Double-click to edit';
    this.preview.addEventListener('dblclick', () => this.setMode('edit'));
    this.element.append(header, this.text, this.preview, this.edited);
    this.setMode(this.mode, false);

    // Full page: the same section moves into a dialog and back, so the text,
    // cursor and scroll position carry over. Escape closes it too.
    this.dialog.className = 'notes-full';
    this.dialog.addEventListener('close', () => this.setFull(false));
    document.body.append(this.dialog);
  }

  has(item: SymbolRef): boolean {
    return !!noteFor(this.notes, item);
  }

  /** Put this symbol's note into the text box. */
  show(item: SymbolRef): void {
    this.current = item;
    const note = noteFor(this.notes, item);
    this.title.textContent = item.symbol;
    this.text.disabled = false;
    this.text.placeholder = `Notes for ${item.symbol}`;
    this.text.value = note?.text ?? '';
    this.edited.textContent = note ? editedLabel(note.edited) : '';
    this.preview.scrollTop = 0;
    if (this.mode === 'preview') this.renderPreview();
  }

  private get full(): boolean {
    return this.dialog.open;
  }

  private setFull(full: boolean): void {
    if (full && !this.full) {
      const parent = this.element.parentNode;
      if (parent) this.home = { parent, next: this.element.nextSibling };
      this.dialog.append(this.element);
      this.dialog.showModal();
    } else if (!full) {
      if (this.full) this.dialog.close(); // fires 'close' again; harmless
      if (this.element.parentElement === this.dialog && this.home) {
        this.home.parent.insertBefore(this.element, this.home.next);
      }
    }
    setIcon(this.expandButton, full ? 'collapse' : 'expand');
    this.expandButton.title = full ? 'Back to the panel (Esc)' : 'Expand the notes';
    if (this.mode === 'edit' && !this.text.disabled) this.text.focus();
  }

  private setMode(mode: NotesMode, focus = true): void {
    // The preview takes the text box's height in the panel (it may have been
    // resized); in the full page both fill the dialog.
    if (mode === 'preview' && !this.text.hidden && this.text.offsetHeight > 0) {
      this.preview.style.height = `${this.text.offsetHeight}px`;
    }
    this.mode = mode;
    saveNotesMode(mode);
    this.text.hidden = mode !== 'edit';
    this.preview.hidden = mode !== 'preview';
    setIcon(this.modeButton, mode === 'edit' ? 'eye' : 'pencil');
    this.modeButton.title = mode === 'edit' ? 'Preview the Markdown' : 'Edit the notes';
    if (mode === 'preview') this.renderPreview();
    else if (focus && !this.text.disabled) this.text.focus();
  }

  private renderPreview(): void {
    const text = this.text.value;
    if (text.trim() === '') {
      const empty = document.createElement('p');
      empty.className = 'notes-empty';
      empty.textContent = 'No notes. Double-click to write.';
      this.preview.replaceChildren(empty);
    } else {
      this.preview.innerHTML = renderMarkdown(text); // sanitised
    }
  }

  private edit(): void {
    const current = this.current;
    if (!current) return;
    const had = this.has(current);
    this.notes = setNote(this.notes, current, this.text.value, Date.now());
    saveNotes(this.notes);
    const note = noteFor(this.notes, current);
    this.edited.textContent = note ? editedLabel(note.edited) : '';
    if (had !== !!note) this.onMarkChange();
  }
}
