// The top toolbar: asset class, symbol search, timeframes, data-source
// label, workspace backup and provider keys, theme.

import {
  ASSET_CLASS_LABELS,
  CHART_TIMEFRAMES,
  TIMEFRAME_LABELS,
  type AssetClass,
  type AssetClassInfo,
  type Instrument,
  type ChartTimeframe,
} from '../api/client';
import type { LiveMode } from '../chart/live';
import type { ThemeName } from '../theme';
import { SymbolSearch } from './search';

export interface MenuItem {
  value: string;
  label: string;
  /** Other names the filter also matches; not shown. */
  alsoKnownAs?: string[];
}

export interface ToolbarHandlers {
  onAddIndicator(type: string): void;
  onAssetClass(assetClass: AssetClass): void;
  onInstrument(instrument: Instrument): void;
  onTimeframe(timeframe: ChartTimeframe): void;
  /** Stocks: show pre-market and after-hours bars too. */
  onExtendedHours(on: boolean): void;
  onTheme(name: ThemeName): void;
  onExportWorkspace(): void;
  onImportWorkspace(): void;
  onProviderKeys(): void;
}

export class Toolbar {
  private readonly classSelect = document.createElement('select');
  private readonly search: SymbolSearch;
  private readonly name = document.createElement('span');
  private readonly timeframeButtons = new Map<ChartTimeframe, HTMLButtonElement>();
  private readonly extendedButton = document.createElement('button');
  private readonly source = document.createElement('span');
  private readonly live = document.createElement('span');
  private readonly themeSelect = document.createElement('select');
  private classes: AssetClassInfo[] = [];

  constructor(
    root: HTMLElement,
    handlers: ToolbarHandlers,
    indicators: MenuItem[],
    themes: MenuItem[],
    savedWhere: string,
  ) {
    this.classSelect.title = 'Asset class';
    this.classSelect.addEventListener('change', () => {
      handlers.onAssetClass(this.classSelect.value as AssetClass);
    });

    this.search = new SymbolSearch(
      () => this.classSelect.value as AssetClass,
      handlers.onInstrument,
    );
    this.name.className = 'instrument-name';

    const timeframes = document.createElement('div');
    timeframes.className = 'group';
    for (const timeframe of CHART_TIMEFRAMES) {
      const button = document.createElement('button');
      button.textContent = TIMEFRAME_LABELS[timeframe];
      button.addEventListener('click', () => handlers.onTimeframe(timeframe));
      this.timeframeButtons.set(timeframe, button);
      timeframes.append(button);
    }

    // Stocks only; hidden for other asset classes, where every hour is a trading hour.
    this.extendedButton.textContent = 'EXT';
    this.extendedButton.title =
      'Extended hours: show pre-market and after-hours bars on intraday stock charts. ' +
      'Off: 09:30-16:00 New York only, and indicators use those bars only.';
    this.extendedButton.addEventListener('click', () => {
      handlers.onExtendedHours(!this.extendedButton.classList.contains('active'));
    });

    this.themeSelect.title = 'Theme';
    for (const item of themes) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      this.themeSelect.append(option);
    }
    this.themeSelect.addEventListener('change', () => {
      handlers.onTheme(this.themeSelect.value as ThemeName);
      this.themeSelect.blur(); // arrow keys go back to the chart
    });

    const workspace = menu('Workspace', [], () => {}, [
      {
        label: 'Export…',
        title: 'Download everything (symbol list, drawings, indicators, notes) as one file',
        onPick: handlers.onExportWorkspace,
      },
      {
        label: 'Import…',
        title: 'Replace everything with an exported file',
        onPick: handlers.onImportWorkspace,
      },
      {
        label: 'Provider keys…',
        title: 'The keys of the data providers that need them (stocks, FX)',
        onPick: handlers.onProviderKeys,
      },
    ]);
    workspace.classList.add('right');
    workspace.title = savedWhere;

    const spacer = document.createElement('div');
    spacer.className = 'spacer';
    this.source.className = 'source';
    this.live.className = 'live';

    root.append(
      this.classSelect,
      this.search.element,
      timeframes,
      menu('Indicators', indicators, handlers.onAddIndicator, [], 'Filter indicators'),
      this.name,
      spacer,
      this.live,
      this.source,
      this.extendedButton, // with the data source: which trading hours the data holds
      workspace,
      this.themeSelect,
    );
  }

  setAssetClasses(classes: AssetClassInfo[]): void {
    this.classes = classes;
    this.classSelect.replaceChildren(
      ...classes.map((info) => {
        const option = document.createElement('option');
        option.value = info.asset_class;
        option.textContent = ASSET_CLASS_LABELS[info.asset_class];
        option.disabled = !info.enabled; // greyed out
        if (!info.enabled) option.title = 'No data provider is set up for this asset class. Add its keys under Workspace → Provider keys.';
        return option;
      }),
    );
  }

  setAssetClass(assetClass: AssetClass): void {
    this.classSelect.value = assetClass;
    const source = this.classes.find((info) => info.asset_class === assetClass)?.source;
    this.source.textContent = source ? `Data: ${source}` : '';
  }

  setInstrument(instrument: Instrument): void {
    this.search.setSymbol(instrument.symbol);
    this.name.textContent = instrument.name;
  }

  /** "Live" when the stream runs, "Polling" (with the reason as a tooltip) when it failed. */
  setLive(mode: LiveMode, detail?: string): void {
    this.live.dataset.mode = mode;
    this.live.textContent = { connecting: '', live: '● Live', polling: '● Polling' }[mode];
    this.live.title =
      mode === 'polling'
        ? `Live stream unavailable (${detail ?? 'closed'}). Refreshing every 5 s.`
        : mode === 'live'
          ? 'The last bar updates as trades happen.'
          : '';
  }

  setExtendedHours(on: boolean, shown: boolean): void {
    this.extendedButton.classList.toggle('active', on);
    this.extendedButton.hidden = !shown;
  }

  setTimeframe(timeframe: ChartTimeframe): void {
    for (const [value, button] of this.timeframeButtons) {
      button.classList.toggle('active', value === timeframe);
    }
  }

  setTheme(name: ThemeName): void {
    this.themeSelect.value = name;
  }
}

interface MenuAction {
  label: string;
  title: string;
  onPick(): void;
}

/**
 * How well a menu item matches what was typed, best first; null when it does not.
 * Every word must appear in the name, the type or the other names. 0: the type, the
 * name, its abbreviation in brackets or another name is exactly what was typed;
 * 1: the name or another name starts with it.
 */
export function matchRank(item: MenuItem, typed: string): number | null {
  const query = typed.trim().toLowerCase().replace(/\s+/g, ' ');
  const label = item.label.toLowerCase();
  const others = (item.alsoKnownAs ?? []).map((name) => name.toLowerCase());
  const text = [label, item.value.toLowerCase(), ...others].join(' ');
  if (!query.split(' ').every((word) => text.includes(word))) return null;
  if (query === '') return 2;
  const exact = [item.value.toLowerCase(), label, ...others];
  if (exact.includes(query) || label.includes(`(${query})`)) return 0;
  return [label, ...others].some((name) => name.startsWith(query)) ? 1 : 2;
}

/**
 * A button that opens a list, with actions after a line; picking an entry closes it.
 * `filter`: a box at the top with this placeholder; typing shows the items containing
 * every typed word, best match first (`matchRank`), and Enter picks the first one shown.
 */
function menu(
  label: string,
  items: MenuItem[],
  onPick: (value: string) => void,
  actions: MenuAction[] = [],
  filter?: string,
): HTMLElement {
  const root = document.createElement('div');
  root.className = 'menu';
  const button = document.createElement('button');
  button.textContent = label;
  const list = document.createElement('ul');
  list.hidden = true;
  const entries: [HTMLLIElement, MenuItem][] = [];
  let shown: MenuItem[] = items; // the filter's matches, best first
  const box = document.createElement('input');
  if (filter) {
    box.type = 'search';
    box.placeholder = filter;
    box.spellcheck = false;
    const holder = document.createElement('li');
    holder.className = 'filter';
    holder.append(box);
    list.append(holder);
    box.addEventListener('input', () => {
      // Best matches first, so Enter adds what was meant ("rsi" is RSI, not Connors RSI).
      const ranked = entries.map(([entry, item], index) => ({ entry, item, index, rank: matchRank(item, box.value) }));
      ranked.sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9) || a.index - b.index);
      for (const { entry, rank } of ranked) entry.hidden = rank === null;
      list.append(...ranked.map(({ entry }) => entry), ...list.querySelectorAll('li.action'));
      shown = ranked.filter(({ rank }) => rank !== null).map(({ item }) => item);
    });
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') list.hidden = true;
      if (event.key !== 'Enter') return;
      const first = shown[0];
      if (!first) return;
      list.hidden = true;
      onPick(first.value);
    });
  }
  for (const item of items) {
    const entry = document.createElement('li');
    entry.textContent = item.label;
    entry.addEventListener('click', () => {
      list.hidden = true;
      onPick(item.value);
    });
    entries.push([entry, item]);
    list.append(entry);
  }
  for (const action of actions) {
    const entry = document.createElement('li');
    entry.className = 'action';
    entry.textContent = action.label;
    entry.title = action.title;
    entry.addEventListener('click', () => {
      list.hidden = true;
      action.onPick();
    });
    list.append(entry);
  }
  button.addEventListener('click', () => {
    list.hidden = !list.hidden;
    if (!list.hidden && filter) {
      box.value = '';
      box.dispatchEvent(new Event('input')); // every item, in the menu's own order
      box.focus();
    }
  });
  document.addEventListener('mousedown', (event) => {
    if (!root.contains(event.target as Node)) list.hidden = true;
  });
  root.append(button, list);
  return root;
}
