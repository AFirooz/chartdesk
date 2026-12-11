// The only file that calls /api. Types mirror backend/core/models.py.

export type AssetClass = 'equity' | 'fx' | 'crypto';

/** Every timeframe the backend knows. 1m is used by the volume profile, not the toolbar. */
export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w' | '1mo';
/** The chart's intervals, in toolbar order (the owner's set, PLAN.md F7). */
export const CHART_TIMEFRAMES = ['5m', '15m', '1h', '4h', '1d', '1w', '1mo'] as const;
export type ChartTimeframe = (typeof CHART_TIMEFRAMES)[number];
export const TIMEFRAME_LABELS: Record<ChartTimeframe, string> = {
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': 'D',
  '1w': 'W',
  '1mo': 'M',
};

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  crypto: 'Crypto',
  equity: 'Stocks',
  fx: 'FX',
};

export interface Instrument {
  symbol: string;
  asset_class: AssetClass;
  name: string;
  price_precision: number;
  volume_kind: 'real' | 'tick';
  session: 'exchange' | '24x5' | '24x7';
}

/**
 * Which stock trading the bars hold: "regular" is 09:30-16:00 New York only, with
 * intraday bars counted from the open (backend/services/session.py); "extended" adds
 * pre-market and after-hours. Daily and longer bars and other asset classes are the same.
 */
export type Session = 'regular' | 'extended';

export interface Bar {
  time: number; // bar open, UTC epoch seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface AssetClassInfo {
  asset_class: AssetClass;
  enabled: boolean;
  source: string | null;
  reason?: string;
}

export interface BarsResponse {
  instrument: Instrument;
  timeframe: Timeframe;
  bars: Bar[];
  has_more: boolean;
}

export interface VolumeProfile {
  timeframe_used: Timeframe;
  volume_kind: 'real' | 'tick';
  price_low: number;
  price_high: number;
  row_height: number;
  rows: { price_low: number; price_high: number; up: number; down: number }[]; // lowest first
  poc_row: number | null; // null when the range has no bars
  vah: number;
  val: number;
  total_volume: number;
}

/** Last price and change since the previous daily close; `error` instead when it failed. */
export type Quote = { asset_class: AssetClass; symbol: string } & (
  | {
      last: number;
      change: number | null;
      change_pct: number | null;
      time: number;
      price_precision: number;
      error?: undefined;
    }
  | { error: { code: string; message: string } }
);

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function get<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return getQuery(path, query, signal);
}

async function getQuery<T>(path: string, query: URLSearchParams, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}?${query}`, { signal });
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new ApiError('offline', 'The backend is not reachable. Is `make dev` running?');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      body?.error?.code ?? 'upstream_error',
      body?.error?.message ?? `Request failed (HTTP ${response.status}).`,
    );
  }
  return body as T;
}

export function fetchAssetClasses(): Promise<AssetClassInfo[]> {
  return get('asset-classes', {});
}

export function searchInstruments(
  assetClass: AssetClass,
  q: string,
  signal?: AbortSignal,
): Promise<Instrument[]> {
  return get('instruments', { asset_class: assetClass, q }, signal);
}

export function fetchBars(
  assetClass: AssetClass,
  symbol: string,
  timeframe: Timeframe,
  end?: number,
  limit?: number,
  session: Session = 'extended',
): Promise<BarsResponse> {
  return get('bars', { asset_class: assetClass, symbol, timeframe, end, limit, session });
}

/** One quote per item, in the same order. */
export function fetchQuotes(
  items: readonly { assetClass: AssetClass; symbol: string }[],
  signal?: AbortSignal,
): Promise<Quote[]> {
  const query = new URLSearchParams();
  for (const item of items) query.append('items', `${item.assetClass}:${item.symbol}`);
  return getQuery('quotes', query, signal);
}

/** Volume by price for start <= time < end. `valueArea` is a share: 0.7 for 70%. */
export function fetchVolumeProfile(
  assetClass: AssetClass,
  symbol: string,
  start: number,
  end: number,
  rows: number,
  valueArea: number,
  session: Session = 'extended',
): Promise<VolumeProfile> {
  return get('volume-profile', {
    asset_class: assetClass,
    symbol,
    start,
    end,
    rows,
    value_area: valueArea,
    session,
  });
}

type StreamMessage =
  | { type: 'bar'; bar: Bar }
  | { type: 'error'; error: { code: string; message: string } };

/**
 * Open the live stream: `onBar` gets the current bar each time it changes. `onEnd` is
 * called once if the stream fails or closes, never after the returned close function.
 */
export function openStream(
  assetClass: AssetClass,
  symbol: string,
  timeframe: Timeframe,
  session: Session,
  onBar: (bar: Bar) => void,
  onEnd: (error: ApiError) => void,
): () => void {
  const query = new URLSearchParams({ asset_class: assetClass, symbol, timeframe, session });
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${scheme}://${location.host}/api/stream?${query}`);
  let ended = false;
  const end = (error: ApiError): void => {
    if (ended) return;
    ended = true;
    onEnd(error);
  };
  socket.onmessage = (event: MessageEvent<string>) => {
    if (ended) return;
    const message = JSON.parse(event.data) as StreamMessage;
    if (message.type === 'bar') onBar(message.bar);
    else end(new ApiError(message.error.code, message.error.message));
  };
  socket.onclose = () => end(new ApiError('offline', 'The live stream closed.'));
  return () => {
    ended = true;
    socket.close();
  };
}
