// The right panel: the owner's symbol list. Add the current symbol with "+",
// remove, drag to reorder, click to load. Below it, the current symbol's notes,
// saved as you type, written in Markdown with a preview, which expand to fill the
// page. Collapses to the handle on its
// left edge; open or closed is remembered.

import { ASSET_CLASS_LABELS, type AssetClass, type AssetClassInfo } from '../api/client';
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
import {
  addSymbol,
  loadList,
  loadPanelOpen,
  moveSymbol,
  removeSymbol,
  sameSymbol,
  saveList,
  savePanelOpen,
  type ListedSymbol,
} from '../watchlist';
import { iconButton, setIcon } from './icons';
import { renderMarkdown } from './markdown';

export class SymbolPanel {
  private list = loadList();
  private current?: ListedSymbol;
  private classes: AssetClassInfo[] = [];
  private readonly handle: HTMLButtonElement;
  private readonly addButton: HTMLButtonElement;
  private readonly rows = document.createElement('ul');
  private dragFrom = -1;
  private notes = loadNotes();
  private readonly notesTitle = document.createElement('span');
  private readonly notesText = document.createElement('textarea');
  private readonly notesEdited = document.createElement('p');
  private readonly notesSection = document.createElement('section');
  private readonly notesExpand: HTMLButtonElement;
  private readonly notesDialog = document.createElement('dialog');
  private readonly notesPreview = document.createElement('div');
  private readonly notesModeButton: HTMLButtonElement;
  private notesMode: NotesMode = loadNotesMode();

  constructor(
    private readonly root: HTMLElement,
    private readonly onPick: (item: ListedSymbol) => void,
  ) {
    this.handle = iconButton('chevronRight', '', () => this.setOpen(!this.isOpen));
    this.handle.classList.add('panel-handle');

    const heading = document.createElement('h4');
    heading.textContent = 'Symbols';
    this.addButton = iconButton('plus', '', () => {
      if (this.current) this.add(this.current);
    });
    const header = document.createElement('header');
    header.append(heading, this.addButton);

    this.rows.className = 'symbol-list';
    const body = document.createElement('div');
    body.className = 'panel-body';
    this.notesExpand = iconButton('expand', 'Expand the notes', () => this.setNotesFull(!this.notesFull));
    this.notesModeButton = iconButton('eye', '', () =>
      this.setNotesMode(this.notesMode === 'edit' ? 'preview' : 'edit'),
    );
    this.buildNotes();
    body.append(header, this.rows, this.notesSection);
    root.append(this.handle, body);
    this.setOpen(loadPanelOpen());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('closed');
  }

  setAssetClasses(classes: AssetClassInfo[]): void {
    this.classes = classes;
    this.render();
  }

  /** The symbol on the chart: outlined in the list, and what "+" adds. */
  setCurrent(item: ListedSymbol): void {
    const changed = !this.current || !sameSymbol(this.current, item);
    this.current = item;
    if (changed) this.showNote();
    this.render();
  }

  private setOpen(open: boolean): void {
    this.root.classList.toggle('closed', !open);
    setIcon(this.handle, open ? 'chevronRight' : 'chevronLeft');
    this.handle.title = open ? 'Hide the symbol list' : 'Show the symbol list';
    savePanelOpen(open);
  }

  private buildNotes(): void {
    const heading = document.createElement('h4');
    heading.textContent = 'Notes';
    this.notesTitle.className = 'notes-symbol';
    const header = document.createElement('header');
    header.append(heading, this.notesTitle, this.notesModeButton, this.notesExpand);
    this.notesText.spellcheck = false;
    this.notesText.disabled = true;
    this.notesText.addEventListener('input', () => this.editNote());
    this.notesEdited.className = 'notes-edited';
    this.notesSection.className = 'panel-notes';
    this.notesPreview.className = 'notes-preview';
    this.notesPreview.title = 'Double-click to edit';
    this.notesPreview.addEventListener('dblclick', () => this.setNotesMode('edit'));
    this.notesSection.append(header, this.notesText, this.notesPreview, this.notesEdited);
    this.setNotesMode(this.notesMode, false);

    // Full page: the same section moves into a dialog and back, so the text,
    // cursor and scroll position carry over. Escape closes it too.
    this.notesDialog.className = 'notes-full';
    this.notesDialog.addEventListener('close', () => this.setNotesFull(false));
    document.body.append(this.notesDialog);
  }

  private get notesFull(): boolean {
    return this.notesDialog.open;
  }

  private setNotesFull(full: boolean): void {
    if (full && !this.notesFull) {
      this.notesDialog.append(this.notesSection);
      this.notesDialog.showModal();
    } else if (!full) {
      if (this.notesFull) this.notesDialog.close(); // fires 'close' again; harmless
      if (this.notesSection.parentElement === this.notesDialog) this.rows.after(this.notesSection);
    }
    setIcon(this.notesExpand, full ? 'collapse' : 'expand');
    this.notesExpand.title = full ? 'Back to the panel (Esc)' : 'Expand the notes';
    if (this.notesMode === 'edit' && !this.notesText.disabled) this.notesText.focus();
  }

  private setNotesMode(mode: NotesMode, focus = true): void {
    // The preview takes the text box's height in the panel (it may have been
    // resized); in the full page both fill the dialog.
    if (mode === 'preview' && !this.notesText.hidden && this.notesText.offsetHeight > 0) {
      this.notesPreview.style.height = `${this.notesText.offsetHeight}px`;
    }
    this.notesMode = mode;
    saveNotesMode(mode);
    this.notesText.hidden = mode !== 'edit';
    this.notesPreview.hidden = mode !== 'preview';
    setIcon(this.notesModeButton, mode === 'edit' ? 'eye' : 'pencil');
    this.notesModeButton.title = mode === 'edit' ? 'Preview the Markdown' : 'Edit the notes';
    if (mode === 'preview') this.renderPreview();
    else if (focus && !this.notesText.disabled) this.notesText.focus();
  }

  private renderPreview(): void {
    const text = this.notesText.value;
    if (text.trim() === '') {
      const empty = document.createElement('p');
      empty.className = 'notes-empty';
      empty.textContent = 'No notes. Double-click to write.';
      this.notesPreview.replaceChildren(empty);
    } else {
      this.notesPreview.innerHTML = renderMarkdown(text); // sanitised
    }
  }

  /** The current symbol's note into the text box. */
  private showNote(): void {
    const current = this.current;
    if (!current) return;
    const note = noteFor(this.notes, current);
    this.notesTitle.textContent = current.symbol;
    this.notesText.disabled = false;
    this.notesText.placeholder = `Notes for ${current.symbol}`;
    this.notesText.value = note?.text ?? '';
    this.notesEdited.textContent = note ? editedLabel(note.edited) : '';
    this.notesPreview.scrollTop = 0;
    if (this.notesMode === 'preview') this.renderPreview();
  }

  private editNote(): void {
    const current = this.current;
    if (!current) return;
    const had = !!noteFor(this.notes, current);
    this.notes = setNote(this.notes, current, this.notesText.value, Date.now());
    saveNotes(this.notes);
    const note = noteFor(this.notes, current);
    this.notesEdited.textContent = note ? editedLabel(note.edited) : '';
    if (had !== !!note) this.render(); // the list's mark
  }

  private enabled(assetClass: AssetClass): boolean {
    return this.classes.find((info) => info.asset_class === assetClass)?.enabled ?? true;
  }

  private add(item: ListedSymbol): void {
    this.setList(addSymbol(this.list, item));
  }

  private setList(list: ListedSymbol[]): void {
    this.list = list;
    saveList(list);
    this.render();
  }

  private render(): void {
    const current = this.current;
    const listed = !!current && this.list.some((entry) => sameSymbol(entry, current));
    this.addButton.disabled = !current || listed;
    this.addButton.title = !current
      ? 'Add the current symbol'
      : listed
        ? `${current.symbol} is in the list`
        : `Add ${current.symbol}`;

    if (this.list.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No symbols yet. Add this one with +.';
      this.rows.replaceChildren(empty);
      return;
    }
    this.rows.replaceChildren(...this.list.map((item, index) => this.row(item, index)));
  }

  private row(item: ListedSymbol, index: number): HTMLLIElement {
    const row = document.createElement('li');
    row.className = 'symbol-row';
    row.draggable = true;
    const enabled = this.enabled(item.assetClass);
    row.classList.toggle('current', !!this.current && sameSymbol(item, this.current));
    row.classList.toggle('disabled', !enabled);
    row.title = enabled
      ? `Show ${item.symbol}. Drag to reorder.`
      : 'No data provider is set up for this asset class.';

    const symbol = document.createElement('span');
    symbol.className = 'symbol';
    symbol.textContent = item.symbol;
    const kind = document.createElement('span');
    kind.className = 'kind';
    kind.textContent = ASSET_CLASS_LABELS[item.assetClass];
    const remove = iconButton('close', 'Remove from the list', () =>
      this.setList(removeSymbol(this.list, item)),
    );
    remove.addEventListener('click', (event) => event.stopPropagation());
    row.append(symbol);
    if (noteFor(this.notes, item)) {
      const mark = document.createElement('span');
      mark.className = 'note-mark';
      mark.title = 'Has notes';
      row.append(mark);
    }
    row.append(kind, remove);

    row.addEventListener('click', () => {
      if (enabled) this.onPick(item);
    });
    row.addEventListener('dragstart', (event) => {
      this.dragFrom = index;
      event.dataTransfer?.setData('text/plain', item.symbol);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      row.classList.add('dragging');
    });
    row.addEventListener('dragover', (event) => {
      if (this.dragFrom < 0) return;
      event.preventDefault();
      const after = this.isLowerHalf(row, event);
      this.clearDropMarks();
      row.classList.add(after ? 'drop-after' : 'drop-before');
    });
    row.addEventListener('drop', (event) => {
      if (this.dragFrom < 0) return;
      event.preventDefault();
      let to = index + (this.isLowerHalf(row, event) ? 1 : 0);
      if (this.dragFrom < to) to -= 1;
      const from = this.dragFrom;
      this.dragFrom = -1;
      this.setList(moveSymbol(this.list, from, to));
    });
    row.addEventListener('dragend', () => {
      this.dragFrom = -1;
      this.clearDropMarks();
      row.classList.remove('dragging');
    });
    return row;
  }

  private isLowerHalf(row: HTMLElement, event: DragEvent): boolean {
    const box = row.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2;
  }

  private clearDropMarks(): void {
    for (const row of this.rows.children) row.classList.remove('drop-before', 'drop-after');
  }
}
