// Wires the toolbar, the symbol list and the layers to the chart, and keeps the view
// (view.ts) in step with the chart on screen.

import {
  ApiError,
  TIMEFRAME_LABELS,
  fetchAssetClasses,
  type AssetClass,
  type AssetClassInfo,
  type SymbolRef,
} from './api/client';
import { Chart } from './chart/chart';
import { DrawingLayer } from './drawings/layer';
import type { Drawing } from './drawings/store';
import { IndicatorLayer } from './indicators/layer';
import { SCRIPTS } from './indicators/scripts';
import { defOf, loadInstances, warmupOf, type Instance } from './indicators/store';
import {
  checkWorkspaceFile,
  exportWorkspace,
  importWorkspace,
  storageMode,
  storageProblem,
} from './storage';
import { THEMES, THEME_NAMES, applyPageTheme, setTheme, theme, type ThemeName } from './theme';
import { Drawbar } from './ui/drawbar';
import { confirmDialog, noticeDialog } from './ui/controls';
import { openKeysDialog } from './ui/keys-dialog';
import { DrawingBar } from './ui/drawing-bar';
import { openDrawingSettings } from './ui/drawing-dialog';
import { DrawingList } from './ui/drawing-list';
import { openIndicatorSettings } from './ui/indicator-dialog';
import { Legend } from './ui/legend';
import { ScaleCorner } from './ui/scale-corner';
import { SymbolPanel } from './ui/symbol-panel';
import { Toolbar } from './ui/toolbar';
import {
  barsKeyOf,
  loadView,
  opened,
  openingFor,
  openingOf,
  saveView,
  symbolOf,
  type Opening,
} from './view';

/** The chart on screen and how it is shown. Before the first chart: the one to open again. */
let view = loadView();
/** What the toolbar shows and the next click builds on: the chart being opened, else the one on screen. */
let target = openingOf(view);
const statusBox = document.getElementById('status')!;
const chartElement = document.getElementById('chart')!;
applyPageTheme();
// Before the chart: the chart measures its place when it is made, and the list beside it
// takes its width from the same row. Made after, the chart would open at the wrong zoom.
const panel = new SymbolPanel(document.getElementById('panel')!, (item) => goTo(item));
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
/** The bars a chart with these indicators needs loaded: they settle on the bars before the ones in view. */
const minBarsFor = (instances: readonly Instance[]): number => 1000 + warmupOf(instances);
const syncNeeds = (): void => {
  chart.setNeeds({ minBars: minBarsFor(indicators.list()), ...indicators.extent() });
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
  const { symbol } = openingOf(view);
  const message =
    `Delete ${count} drawing${count === 1 ? '' : 's'} on ${symbol}?` +
    (locked > 0 ? ` ${locked} locked drawing${locked === 1 ? ' is' : 's are'} kept.` : '');
  if (await confirmDialog(message, 'Delete')) drawings.removeAll();
}

chart.onContext = (context) => {
  indicators.setContext(context);
  drawings.setContext(context);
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
  // The reason as the backend words it, e.g. "Alpaca is unreachable: ConnectError."
  staleNote = `${reason.replace(/\.$/, '')}. Recent bars may be missing. Trying again in 5s.`;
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
    view = { ...view, logScale: on };
    applyScale(); // turning log on or off also turns auto on
    drawings.refresh();
  },
  onCountdown: (on) => {
    view = { ...view, countdown: on };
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
  link.download = `monkcharts-workspace-${new Date().toISOString().slice(0, 10)}.json`;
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
  onAssetClass: (assetClass) => goTo(symbolOf(view, assetClass)),
  onInstrument: (instrument) => goTo({ assetClass: instrument.asset_class, symbol: instrument.symbol }),
  onTimeframe: (timeframe) => {
    if (timeframe !== target.timeframe) void show({ ...target, timeframe });
  },
  onExtendedHours: (on) => void show({ ...target, extendedHours: on }),
  onTheme: (name) => applyTheme(name),
  onExportWorkspace: () => void exportToFile(),
  onImportWorkspace: importFromFile,
  onProviderKeys: () => void openKeysDialog(),
},
  SCRIPTS.map((def) => ({ value: def.type, label: def.name, alsoKnownAs: def.alsoKnownAs })),
  THEME_NAMES.map((name) => ({ value: name, label: THEMES[name].label })),
  savedWhere(),
);
toolbar.setTheme(theme().name);

let enabledClasses: AssetClass[] = [];

/** Keep the bars of the listed symbols in the page, each as it opens from the chart on screen. */
function keepListedBars(): void {
  const listed = panel.symbols.filter((item) => enabledClasses.includes(item.assetClass));
  chart.keepBars(listed.map((item) => barsKeyOf(openingFor(view, item))));
}

/** Load a symbol on its own last timeframe (or keep the current one if it has none). */
function goTo(symbol: SymbolRef): void {
  void show(openingFor(view, symbol, target));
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
  saveView(view);
}

/** The corner buttons as the chart is now; the library turns auto off when the axis is dragged. */
function refreshScale(): void {
  scaleCorner.set({ auto: chart.autoScale, log: view.logScale, countdown: view.countdown });
}

function syncToolbar(): void {
  toolbar.setAssetClass(target.assetClass);
  toolbar.setTimeframe(target.timeframe);
  toolbar.setExtendedHours(target.extendedHours, target.assetClass === 'equity');
}

/** Open a chart. The view takes it up, and is saved, only once its bars are on screen. */
async function show(opening: Opening): Promise<void> {
  target = opening;
  syncToolbar();
  status('Loading…');
  try {
    // Its saved indicators say how much history to load. The layers on the chart hear of
    // the symbol when its bars are on screen (chart.onContext), not before.
    const instrument = await chart.show(barsKeyOf(opening), minBarsFor(loadInstances(opening)));
    if (!instrument) return; // a later load took over
    view = opened(view, opening, instrument.symbol);
    target = openingOf(view);
    panel.setCurrent(target);
    toolbar.setInstrument(instrument);
    document.title = `${instrument.symbol} ${TIMEFRAME_LABELS[view.timeframe]}`;
    refreshScale(); // a new chart starts with auto on
    status(null);
    saveView(view);
    keepListedBars(); // after the chart, so fetching ahead does not hold it up
  } catch (error) {
    // The last chart is still on screen: the toolbar goes back to it.
    target = openingOf(view);
    syncToolbar();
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
    status('No data provider is set up. Add keys under Workspace → Provider keys, or check config.toml.', true);
    return;
  }
  // An asset class that is no longer set up cannot be opened again.
  if (!enabled.includes(view.assetClass)) view = { ...view, assetClass: enabled[0]! };
  applyScale();
  await show(openingOf(view));
}

void start();
