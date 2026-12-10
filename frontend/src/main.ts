// Wires the toolbar to the chart and remembers the last view.

import {
  ApiError,
  CHART_TIMEFRAMES,
  TIMEFRAME_LABELS,
  fetchAssetClasses,
  type AssetClass,
  type AssetClassInfo,
  type ChartTimeframe,
} from './api/client';
import { stepOf } from './chart/step';
import { Chart } from './chart/chart';
import { DrawingLayer } from './drawings/layer';
import { IndicatorLayer } from './indicators/layer';
import { DEFS, defOf } from './indicators/store';
import { Drawbar } from './ui/drawbar';
import { openFrvpSettings } from './ui/frvp-dialog';
import { openIndicatorSettings } from './ui/indicator-dialog';
import { Legend } from './ui/legend';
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
  logScale: boolean;
}

function loadView(): View {
  const fallback: View = { assetClass: 'crypto', symbols: {}, timeframe: '1d', logScale: false };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<View>;
    const view = { ...fallback, ...saved };
    if (!(view.assetClass in FIRST_SYMBOL)) view.assetClass = fallback.assetClass;
    if ((view.timeframe as string) === '1m') view.timeframe = '5m'; // 1m left the toolbar
    if (!CHART_TIMEFRAMES.includes(view.timeframe)) view.timeframe = fallback.timeframe;
    return view;
  } catch {
    return fallback;
  }
}

const view = loadView();
const statusBox = document.getElementById('status')!;
const chartElement = document.getElementById('chart')!;
const chart = new Chart(chartElement);

const indicators = new IndicatorLayer(chart.api, chart.candles);
const legend = new Legend(chartElement, indicators, (id) => {
  const instance = indicators.list().find((item) => item.id === id);
  if (instance) {
    openIndicatorSettings(instance, defOf(instance.type)!, (next) => indicators.update(next));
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
const drawings = new DrawingLayer(chartElement, chart.api, chart.candles);
const drawbar = new Drawbar(document.getElementById('drawbar')!, (tool) => drawings.setTool(tool));
drawings.onToolChange = (tool) => drawbar.setTool(tool);
drawings.onEdit = (drawing) => {
  if (drawing.kind === 'frvp') openFrvpSettings(drawing, (next) => drawings.update(next));
};

chart.onData = ({ assetClass, bars, timeframe, instrument }) => {
  const step = stepOf(timeframe);
  const precision = instrument.price_precision;
  indicators.setData(bars, step, precision);
  drawings.setContext({ assetClass, symbol: instrument.symbol, bars, step, precision });
};
chart.onLive = (mode, detail) => toolbar.setLive(mode, detail);
chart.api.subscribeCrosshairMove((param) => legend.setValues(indicators.valuesAt(param)));
legend.render();

const toolbar = new Toolbar(document.getElementById('toolbar')!, {
  onAddIndicator: (type) => indicators.add(type),
  onAssetClass: (assetClass) => {
    view.assetClass = assetClass;
    void show();
  },
  onInstrument: (instrument) => {
    view.symbols[instrument.asset_class] = instrument.symbol;
    void show();
  },
  onTimeframe: (timeframe) => {
    if (timeframe === view.timeframe) return;
    view.timeframe = timeframe;
    void show();
  },
  onLogScale: (on) => {
    view.logScale = on;
    applyScale();
  },
}, DEFS.map((def) => ({ value: def.type, label: def.name })));

function status(message: string | null, isError = false): void {
  statusBox.hidden = message === null;
  statusBox.textContent = message ?? '';
  statusBox.classList.toggle('error', isError);
}

function applyScale(): void {
  chart.setLogScale(view.logScale);
  toolbar.setLogScale(view.logScale);
  save();
}

function save(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(view));
}

let latest = 0;

async function show(): Promise<void> {
  const request = ++latest;
  const symbol = view.symbols[view.assetClass] ?? FIRST_SYMBOL[view.assetClass];
  toolbar.setAssetClass(view.assetClass);
  toolbar.setTimeframe(view.timeframe);
  status('Loading…');
  try {
    const instrument = await chart.show(view.assetClass, symbol, view.timeframe);
    if (request !== latest) return;
    view.symbols[view.assetClass] = instrument.symbol;
    toolbar.setInstrument(instrument);
    document.title = `${instrument.symbol} ${TIMEFRAME_LABELS[view.timeframe]}`;
    status(null);
    save();
  } catch (error) {
    if (request !== latest) return;
    status(error instanceof ApiError ? error.message : String(error), true);
  }
}

async function start(): Promise<void> {
  let classes: AssetClassInfo[];
  try {
    classes = await fetchAssetClasses();
  } catch (error) {
    status(error instanceof ApiError ? error.message : String(error), true);
    return;
  }
  toolbar.setAssetClasses(classes);
  const enabled = classes.filter((info) => info.enabled).map((info) => info.asset_class);
  if (enabled.length === 0) {
    status('No data provider is set up. Check config.toml.', true);
    return;
  }
  if (!enabled.includes(view.assetClass)) view.assetClass = enabled[0]!;
  applyScale();
  await show();
}

void start();
