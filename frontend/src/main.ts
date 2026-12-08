// Wires the toolbar to the chart and remembers the last view.

import {
  ApiError,
  TIMEFRAMES,
  fetchAssetClasses,
  type AssetClass,
  type AssetClassInfo,
  type Timeframe,
} from './api/client';
import { Chart } from './chart/chart';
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
  timeframe: Timeframe;
  logScale: boolean;
}

function loadView(): View {
  const fallback: View = { assetClass: 'crypto', symbols: {}, timeframe: '1d', logScale: false };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<View>;
    const view = { ...fallback, ...saved };
    if (!(view.assetClass in FIRST_SYMBOL)) view.assetClass = fallback.assetClass;
    if (!TIMEFRAMES.includes(view.timeframe)) view.timeframe = fallback.timeframe;
    return view;
  } catch {
    return fallback;
  }
}

const view = loadView();
const statusBox = document.getElementById('status')!;
const chart = new Chart(document.getElementById('chart')!);
const toolbar = new Toolbar(document.getElementById('toolbar')!, {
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
});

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
    document.title = `${instrument.symbol} ${view.timeframe}`;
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
