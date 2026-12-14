// Wires the toolbar, the symbol list and the layers to the chart, and remembers
// the last view.

import {
  ApiError,
  CHART_TIMEFRAMES,
  TIMEFRAME_LABELS,
  fetchAssetClasses,
  symbolKey,
  type AssetClass,
  type AssetClassInfo,
  type ChartTimeframe,
  type SymbolRef,
} from './api/client';
import { stepOf } from './chart/step';
import { Chart } from './chart/chart';
import { DrawingLayer } from './drawings/layer';
import type { Drawing } from './drawings/store';
import { IndicatorLayer } from './indicators/layer';
import { SCRIPTS } from './indicators/scripts';
import { defOf } from './indicators/store';
import {
  checkWorkspaceFile,
  exportWorkspace,
  importWorkspace,
  load,
  save as store,
  storageMode,
  storageProblem,
} from './storage';
import { THEMES, THEME_NAMES, applyPageTheme, setTheme, theme, type ThemeName } from './theme';
import { Drawbar } from './ui/drawbar';
import { confirmDialog, noticeDialog } from './ui/controls';
import { DrawingBar } from './ui/drawing-bar';
import { openDrawingSettings } from './ui/drawing-dialog';
import { DrawingList } from './ui/drawing-list';
import { openIndicatorSettings } from './ui/indicator-dialog';
import { Legend } from './ui/legend';
import { ScaleCorner } from './ui/scale-corner';
import { SymbolPanel } from './ui/symbol-panel';
import { Toolbar } from './ui/toolbar';

const STORAGE_KEY = 'chartdesk.view';
const FIRST_SYMBOL: Record<AssetClass, string> = {
  crypto: 'BTC/USD',
  equity: 'AAPL',
  fx: 'EUR/USD',
};

interface View {
  assetClass: AssetClass;
  symbols: Partial<Record<AssetClass, string>>; // last symbol per asset class
  timeframe: ChartTimeframe;
  timeframes: Record<string, ChartTimeframe>; // last timeframe per symbol, by symbolKey
  logScale: boolean;
  countdown: boolean; // the time left in the current bar, under the last price
  extendedHours: boolean; // stocks: pre-market and after-hours bars too, not only 09:30-16:00
}

function validTimeframe(value: unknown): ChartTimeframe | undefined {
  if (value === '1m') return '5m'; // 1m left the toolbar
  return CHART_TIMEFRAMES.includes(value as ChartTimeframe) ? (value as ChartTimeframe) : undefined;
}

function loadView(): View {
  const fallback: View = {
    assetClass: 'crypto',
    symbols: {},
    timeframe: '1d',
    timeframes: {},
    logScale: false,
    countdown: false,
    extendedHours: false,
  };
  const saved = load(STORAGE_KEY);
  const view: View = { ...fallback, ...(typeof saved === 'object' ? saved : {}) };
  if (!(view.assetClass in FIRST_SYMBOL)) view.assetClass = fallback.assetClass;
  view.timeframe = validTimeframe(view.timeframe) ?? fallback.timeframe;
  view.logScale = view.logScale === true;
  view.countdown = view.countdown === true;
  view.extendedHours = view.extendedHours === true;
  const timeframes: Record<string, ChartTimeframe> = {};
  for (const [key, value] of Object.entries(view.timeframes ?? {})) {
    const timeframe = validTimeframe(value);
    if (timeframe) timeframes[key] = timeframe;
  }
  view.timeframes = timeframes;
  return view;
}

const view = loadView();
const statusBox = document.getElementById('status')!;
const chartElement = document.getElementById('chart')!;
applyPageTheme();
// Before the chart: the chart measures its place when it is made, and the list beside it
// takes its width from the same row. Made after, the chart would open at the wrong zoom.
const panel = new SymbolPanel(document.getElementById('panel')!, (item) =>
  goTo(item.assetClass, item.symbol),
);
panel.onListChange = keepListedBars;
const chart = new Chart(chartElement, theme());

const indicators = new IndicatorLayer(chart.api, chart.series);
const legend = new Legend(chartElement, indicators, (id) => {
  const instance = indicators.list().find((item) => item.id === id);
  if (instance) {
    openIndicatorSettings(
      instance,
      defOf(instance.type)!,
      () => indicators.lineSettings(id),
      (next) => indicators.update(next),
    );
  }
});
const syncNeeds = (): void => {
  chart.setNeeds({ minBars: 1000 + indicators.warmup(), ...indicators.extent() });
};
indicators.onChange = () => {
  legend.render();
  syncNeeds();
};
syncNeeds();
const drawings = new DrawingLayer(chartElement, chart.api, chart.series);
chart.onSeriesChange = (series) => {
  indicators.moveTo(series);
  drawings.moveTo(series);
};
const editDrawing = (drawing: Drawing): void =>
  openDrawingSettings(drawing, (next) => drawings.update(next));
const drawingBar = new DrawingBar({
  update: (next) => drawings.update(next),
  remove: (id) => drawings.remove(id),
  settings: editDrawing,
});
chartElement.append(drawingBar.element);
const drawingList = new DrawingList({
  list: () => drawings.list(),
  update: (next) => drawings.update(next),
  remove: (id) => drawings.remove(id),
  select: (id) => drawings.select(id),
  describe: (drawing) => drawings.describe(drawing),
  deletableCount: () => drawings.deletableCount(),
  deleteAll: () => void deleteAllDrawings(),
});
const drawbarElement = document.getElementById('drawbar')!;
const drawbar = new Drawbar(drawbarElement, {
  onPick: (tool) => drawings.setTool(tool),
  onToggleHidden: () => drawings.setAllHidden(!drawings.allHidden),
  onList: () => drawingList.toggle(),
});
drawbarElement.after(drawingList.element);
drawings.onToolChange = (tool) => drawbar.setTool(tool);
drawings.onChange = () => {
  drawingBar.show(drawings.current());
  drawingList.render();
  drawbar.setAllHidden(drawings.allHidden);
};
drawings.onChange();

async function deleteAllDrawings(): Promise<void> {
  const count = drawings.deletableCount();
  if (count === 0) return;
  const locked = drawings.list().length - count;
  const symbol = currentSymbol();
  const message =
    `Delete ${count} drawing${count === 1 ? '' : 's'} on ${symbol}?` +
    (locked > 0 ? ` ${locked} locked drawing${locked === 1 ? ' is' : 's are'} kept.` : '');
  if (await confirmDialog(message, 'Delete')) drawings.removeAll();
}

chart.onData = ({ assetClass, bars, timeframe, session, instrument }) => {
  const step = stepOf(timeframe);
  const precision = instrument.price_precision;
  indicators.setData(bars, step, precision);
  drawings.setContext({ assetClass, symbol: instrument.symbol, bars, step, timeframe, session, precision });
};
chart.onLive = (mode, detail) => toolbar.setLive(mode, detail);
/** The message that recent bars may be missing, while it is up. */
let staleNote: string | undefined;
chart.onStale = (error) => {
  if (error === undefined) {
    // Only this message is taken down: another one may have replaced it meanwhile.
    if (staleNote !== undefined && statusBox.textContent === staleNote) status(null);
    staleNote = undefined;
    return;
  }
  const reason = error instanceof ApiError ? error.message : String(error);
  staleNote = `The newest bars could not be loaded (${reason}). Recent bars may be missing. Trying again every 5 s.`;
  status(staleNote, true);
};
chart.api.subscribeCrosshairMove((param) => {
  // Off the chart: wait a frame, so a mouse that moved onto the legend counts as over it.
  if (param.time === undefined) requestAnimationFrame(() => legend.setValues(indicators.valuesAt()));
  else legend.setValues(indicators.valuesAt(param));
});
legend.render();

const scaleCorner = new ScaleCorner(chart.api, {
  onAuto: (on) => {
    chart.setAutoScale(on);
    refreshScale();
  },
  onLog: (on) => {
    view.logScale = on;
    applyScale(); // turning log on or off also turns auto on
    drawings.refresh();
  },
  onCountdown: (on) => {
    view.countdown = on;
    applyScale();
  },
});
chartElement.append(scaleCorner.element);
// A drag on the price axis turns auto off; a double-click on it turns it back on.
chartElement.addEventListener('dblclick', () => requestAnimationFrame(refreshScale));

// Dragging a pane separator: the pane rows follow it, and the heights are kept after.
let dragging = false;
chartElement.addEventListener('pointerdown', () => {
  dragging = true;
  const follow = (): void => {
    legend.place();
    if (dragging) requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
});
window.addEventListener('pointerup', () => {
  refreshScale();
  if (!dragging) return;
  dragging = false;
  indicators.saveHeights();
  legend.place();
});

/** Download everything as one JSON file. */
async function exportToFile(): Promise<void> {
  const file = await exportWorkspace();
  const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `chartdesk-workspace-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Pick an exported file, confirm, replace everything, reload. */
function importFromFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const chosen = input.files?.[0];
    if (!chosen) return;
    let file: unknown;
    try {
      file = JSON.parse(await chosen.text()) as unknown;
      checkWorkspaceFile(file);
    } catch (error) {
      const message = error instanceof SyntaxError ? 'Not a JSON file.' : (error as Error).message;
      flash(`${chosen.name}: ${message}`);
      return;
    }
    const kept =
      storageMode() === 'file' ? ' The current workspace file is kept as workspace.json.bak.' : '';
    const message = `Replace your symbol list, drawings, indicators and notes with ${chosen.name}?${kept}`;
    if (!(await confirmDialog(message, 'Import'))) return;
    try {
      await importWorkspace(file);
      location.reload();
    } catch (error) {
      flash((error as Error).message);
    }
  });
  input.click();
}

/** The Workspace menu's tooltip: where saves go. */
function savedWhere(): string {
  const problem = storageProblem();
  if (problem) return `Saved in this browser only, not in the backend's file: ${problem}`;
  return storageMode() === 'file'
    ? 'Saved in the workspace file on the backend (data/workspace.json by default)'
    : 'Saved in this browser only: the backend has no workspace file';
}

const toolbar = new Toolbar(document.getElementById('toolbar')!, {
  onAddIndicator: (type) => indicators.add(type),
  onAssetClass: (assetClass) => goTo(assetClass, view.symbols[assetClass] ?? FIRST_SYMBOL[assetClass]),
  onInstrument: (instrument) => goTo(instrument.asset_class, instrument.symbol),
  onTimeframe: (timeframe) => {
    if (timeframe === view.timeframe) return;
    view.timeframe = timeframe;
    void show();
  },
  onExtendedHours: (on) => {
    view.extendedHours = on;
    void show();
  },
  onTheme: (name) => applyTheme(name),
  onExportWorkspace: () => void exportToFile(),
  onImportWorkspace: importFromFile,
},
  SCRIPTS.map((def) => ({ value: def.type, label: def.name, alsoKnownAs: def.alsoKnownAs })),
  THEME_NAMES.map((name) => ({ value: name, label: THEMES[name].label })),
  savedWhere(),
);
toolbar.setTheme(theme().name);

let enabledClasses: AssetClass[] = [];

/** Keep the bars of the listed symbols in the page, each on the timeframe it opens on. */
function keepListedBars(): void {
  const session = view.extendedHours ? 'extended' : 'regular';
  const listed = panel.symbols.filter((item) => enabledClasses.includes(item.assetClass));
  chart.keepBars(
    listed.map(({ assetClass, symbol }) => {
      const timeframe = view.timeframes[symbolKey({ assetClass, symbol })] ?? view.timeframe;
      return { assetClass, symbol, timeframe, session };
    }),
  );
}

/** Load a symbol on its own last timeframe (or keep the current one if it has none). */
function goTo(assetClass: AssetClass, symbol: string): void {
  view.assetClass = assetClass;
  view.symbols[assetClass] = symbol;
  view.timeframe = view.timeframes[symbolKey({ assetClass, symbol })] ?? view.timeframe;
  void show();
}

function currentSymbol(): string {
  return view.symbols[view.assetClass] ?? FIRST_SYMBOL[view.assetClass];
}

/** Restyle everything at once, without a reload and without moving the view. */
function applyTheme(name: ThemeName): void {
  const next = setTheme(name);
  chart.setTheme(next);
  drawings.refresh();
  toolbar.setTheme(next.name);
}

/** An error that clears itself. */
function flash(message: string): void {
  status(message, true);
  window.setTimeout(() => {
    if (statusBox.textContent === message) status(null);
  }, 6000);
}

function status(message: string | null, isError = false): void {
  statusBox.hidden = message === null;
  statusBox.textContent = message ?? '';
  statusBox.classList.toggle('error', isError);
}

function applyScale(): void {
  chart.setLogScale(view.logScale);
  chart.setCountdown(view.countdown);
  refreshScale();
  save();
}

/** The corner buttons as the chart is now; the library turns auto off when the axis is dragged. */
function refreshScale(): void {
  scaleCorner.set({ auto: chart.autoScale, log: view.logScale, countdown: view.countdown });
}

function save(): void {
  store(STORAGE_KEY, view);
}

/** What the chart shows: the view as of the last load that worked. */
let shown: (SymbolRef & Pick<View, 'timeframe' | 'extendedHours'>) | undefined;

function syncToolbar(): void {
  toolbar.setAssetClass(view.assetClass);
  toolbar.setTimeframe(view.timeframe);
  toolbar.setExtendedHours(view.extendedHours, view.assetClass === 'equity');
}

/**
 * A load failed, so the last chart is still on screen: the view, the toolbar and the
 * indicators go back to it. Nothing to go back to when the first load fails.
 */
function backToShown(): void {
  if (!shown) return;
  view.assetClass = shown.assetClass;
  view.symbols[shown.assetClass] = shown.symbol;
  view.timeframe = shown.timeframe;
  view.extendedHours = shown.extendedHours;
  indicators.setSymbol(shown);
  chart.resend(); // the indicators dropped the bars when they left this symbol
  syncToolbar();
}

async function show(): Promise<void> {
  const symbol = currentSymbol();
  // Before the bars: the indicators decide how much history to load.
  indicators.setSymbol({ assetClass: view.assetClass, symbol });
  syncToolbar();
  status('Loading…');
  try {
    const session = view.extendedHours ? 'extended' : 'regular';
    const instrument = await chart.show({
      assetClass: view.assetClass,
      symbol,
      timeframe: view.timeframe,
      session,
    });
    if (!instrument) return; // a later load took over
    const current = { assetClass: view.assetClass, symbol: instrument.symbol };
    view.symbols[view.assetClass] = instrument.symbol;
    view.timeframes[symbolKey(current)] = view.timeframe;
    shown = { ...current, timeframe: view.timeframe, extendedHours: view.extendedHours };
    indicators.setSymbol(current);
    panel.setCurrent(current);
    toolbar.setInstrument(instrument);
    document.title = `${instrument.symbol} ${TIMEFRAME_LABELS[view.timeframe]}`;
    refreshScale(); // a new chart starts with auto on
    status(null);
    save();
    keepListedBars(); // after the chart, so fetching ahead does not hold it up
  } catch (error) {
    backToShown();
    status(error instanceof ApiError ? error.message : String(error), true);
  }
}

async function start(): Promise<void> {
  const problem = storageProblem();
  if (problem) {
    noticeDialog(
      `Your saved workspace could not be read: ${problem}. ` +
        'What you see comes from this browser, and changes made now stay in this browser: ' +
        'they are not added to the file. Reload the page once this is fixed.',
    );
  }
  let classes: AssetClassInfo[];
  try {
    classes = await fetchAssetClasses();
  } catch (error) {
    status(error instanceof ApiError ? error.message : String(error), true);
    return;
  }
  toolbar.setAssetClasses(classes);
  panel.setAssetClasses(classes);
  const enabled = classes.filter((info) => info.enabled).map((info) => info.asset_class);
  enabledClasses = enabled;
  if (enabled.length === 0) {
    status('No data provider is set up. Check config.toml.', true);
    return;
  }
  if (!enabled.includes(view.assetClass)) view.assetClass = enabled[0]!;
  applyScale();
  await show();
}

void start();
