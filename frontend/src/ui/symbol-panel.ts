// The right panel: the owner's symbol list. Add the current symbol or search for
// one, remove, drag to reorder, click to load. Collapses to the handle on its left
// edge; open or closed is remembered.

import {
  ASSET_CLASS_LABELS,
  type AssetClass,
  type AssetClassInfo,
  type Instrument,
} from '../api/client';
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
import { SymbolSearch } from './search';

export class SymbolPanel {
  private list = loadList();
  private current?: ListedSymbol;
  private classes: AssetClassInfo[] = [];
  private readonly handle: HTMLButtonElement;
  private readonly addButton: HTMLButtonElement;
  private readonly classSelect = document.createElement('select');
  private readonly rows = document.createElement('ul');
  private dragFrom = -1;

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

    this.classSelect.title = 'Asset class to search';
    const search = new SymbolSearch(
      () => this.classSelect.value as AssetClass,
      (instrument: Instrument) => this.add({ assetClass: instrument.asset_class, symbol: instrument.symbol }),
      'Add symbol',
    );
    const adder = document.createElement('div');
    adder.className = 'panel-add';
    adder.append(this.classSelect, search.element);

    this.rows.className = 'symbol-list';
    const body = document.createElement('div');
    body.className = 'panel-body';
    body.append(header, adder, this.rows);
    root.append(this.handle, body);
    this.setOpen(loadPanelOpen());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('closed');
  }

  setAssetClasses(classes: AssetClassInfo[]): void {
    this.classes = classes;
    this.classSelect.replaceChildren(
      ...classes.map((info) => {
        const option = document.createElement('option');
        option.value = info.asset_class;
        option.textContent = ASSET_CLASS_LABELS[info.asset_class];
        option.disabled = !info.enabled;
        return option;
      }),
    );
    this.render();
  }

  /** The symbol on the chart: outlined in the list, and what "+" adds. */
  setCurrent(item: ListedSymbol): void {
    this.current = item;
    this.classSelect.value = item.assetClass;
    this.render();
  }

  private setOpen(open: boolean): void {
    this.root.classList.toggle('closed', !open);
    setIcon(this.handle, open ? 'chevronRight' : 'chevronLeft');
    this.handle.title = open ? 'Hide the symbol list' : 'Show the symbol list';
    savePanelOpen(open);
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
      empty.textContent = 'No symbols yet. Add this one with +, or search above.';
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
    row.append(symbol, kind, remove);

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
