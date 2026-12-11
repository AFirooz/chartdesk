// Symbol search box with a dropdown of matches.

import { searchInstruments, type AssetClass, type Instrument } from '../api/client';

const DEBOUNCE_MS = 200;

export class SymbolSearch {
  readonly element = document.createElement('div');
  private readonly input = document.createElement('input');
  private readonly list = document.createElement('ul');
  private results: Instrument[] = [];
  private selected = 0;
  private timer = 0;
  private request?: AbortController;
  private symbol = '';

  constructor(
    private readonly assetClass: () => AssetClass,
    private readonly onPick: (instrument: Instrument) => void,
    placeholder = 'Symbol',
  ) {
    this.element.className = 'search';
    this.input.placeholder = placeholder;
    this.input.spellcheck = false;
    this.list.hidden = true;
    this.element.append(this.input, this.list);

    this.input.addEventListener('focus', () => this.input.select());
    this.input.addEventListener('input', () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => void this.search(), DEBOUNCE_MS);
    });
    this.input.addEventListener('keydown', (event) => this.onKey(event));
    this.input.addEventListener('blur', () => this.close());
    // mousedown, not click: it fires before the input's blur closes the list.
    this.list.addEventListener('mousedown', (event) => {
      const item = (event.target as HTMLElement).closest('li');
      if (item) this.pick(Number(item.dataset.index));
    });
  }

  /** Show the symbol that is on the chart. */
  setSymbol(symbol: string): void {
    this.symbol = symbol;
    this.input.value = symbol;
  }

  focus(): void {
    this.input.focus();
  }

  private async search(): Promise<void> {
    this.request?.abort();
    const query = this.input.value.trim();
    if (!query) return this.render([]);
    this.request = new AbortController();
    try {
      this.render(await searchInstruments(this.assetClass(), query, this.request.signal));
    } catch {
      if (!this.request.signal.aborted) this.render([]);
    }
  }

  private render(results: Instrument[]): void {
    this.results = results;
    this.selected = 0;
    this.list.replaceChildren(
      ...results.map((instrument, index) => {
        const item = document.createElement('li');
        item.dataset.index = String(index);
        const symbol = document.createElement('b');
        symbol.textContent = instrument.symbol;
        const name = document.createElement('span');
        name.textContent = instrument.name;
        item.append(symbol, name);
        return item;
      }),
    );
    this.list.hidden = results.length === 0;
    this.highlight();
  }

  private highlight(): void {
    [...this.list.children].forEach((item, index) => {
      item.classList.toggle('selected', index === this.selected);
    });
    this.list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const count = this.results.length;
      if (count) this.selected = (this.selected + step + count) % count;
      this.highlight();
    } else if (event.key === 'Enter') {
      window.clearTimeout(this.timer);
      // Enter before the debounce fires: search now, then take the best match.
      if (this.list.hidden) void this.search().then(() => this.pick(0));
      else this.pick(this.selected);
    } else if (event.key === 'Escape') {
      this.input.blur();
    }
  }

  private pick(index: number): void {
    const instrument = this.results[index];
    if (!instrument) return;
    this.onPick(instrument);
    this.input.blur();
  }

  private close(): void {
    window.clearTimeout(this.timer);
    this.request?.abort();
    this.list.hidden = true;
    this.input.value = this.symbol;
  }
}
