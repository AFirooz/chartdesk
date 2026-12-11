// The top toolbar: asset class, symbol search, timeframes, log toggle, data-source
// label, workspace backup, theme.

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
}

export interface ToolbarHandlers {
  onAddIndicator(type: string): void;
  /** "Save as default": this symbol's indicators for symbols without their own. */
  onSaveDefaultIndicators(): void;
  onAssetClass(assetClass: AssetClass): void;
  onInstrument(instrument: Instrument): void;
  onTimeframe(timeframe: ChartTimeframe): void;
  onLogScale(on: boolean): void;
  onTheme(name: ThemeName): void;
  onExportWorkspace(): void;
  onImportWorkspace(): void;
}

export class Toolbar {
  private readonly classSelect = document.createElement('select');
  private readonly search: SymbolSearch;
  private readonly name = document.createElement('span');
  private readonly timeframeButtons = new Map<ChartTimeframe, HTMLButtonElement>();
  private readonly logButton = document.createElement('button');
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

    this.logButton.textContent = 'log';
    this.logButton.title = 'Logarithmic price scale';
    this.logButton.addEventListener('click', () => {
      handlers.onLogScale(!this.logButton.classList.contains('active'));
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
      this.logButton,
      menu(
        'Indicators',
        indicators,
        handlers.onAddIndicator,
        [
          {
            label: 'Save as default',
            title: "Show this chart's indicators on every symbol that has none of its own",
            onPick: handlers.onSaveDefaultIndicators,
          },
        ],
        'Filter indicators',
      ),
      this.name,
      spacer,
      this.live,
      this.source,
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
        if (!info.enabled) option.title = 'No data provider is set up for this asset class.';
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

  setTimeframe(timeframe: ChartTimeframe): void {
    for (const [value, button] of this.timeframeButtons) {
      button.classList.toggle('active', value === timeframe);
    }
  }

  setLogScale(on: boolean): void {
    this.logButton.classList.toggle('active', on);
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

/** A button that opens a list, with actions after a line; picking an entry closes it. */
/** `filter`: a box at the top with this placeholder; typing shows the items
 * containing every typed word, Enter picks the first one shown. */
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
      const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
      for (const [entry, item] of entries) {
        const text = item.label.toLowerCase();
        entry.hidden = !words.every((word) => text.includes(word));
      }
    });
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') list.hidden = true;
      if (event.key !== 'Enter') return;
      const first = entries.find(([entry]) => !entry.hidden);
      if (!first) return;
      list.hidden = true;
      onPick(first[1].value);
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
      for (const [entry] of entries) entry.hidden = false;
      box.focus();
    }
  });
  document.addEventListener('mousedown', (event) => {
    if (!root.contains(event.target as Node)) list.hidden = true;
  });
  root.append(button, list);
  return root;
}
