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

/** One symbol of one asset class. */
export interface SymbolRef {
  assetClass: AssetClass;
  symbol: string;
}

/** "crypto:BTC/USD": how the API and the saved state name a symbol. */
export const symbolKey = ({ assetClass, symbol }: SymbolRef): string => `${assetClass}:${symbol}`;

/** Which bars: a symbol on a timeframe, with or without extended hours. */
export interface BarsKey extends SymbolRef {
  timeframe: Timeframe;
  session: Session;
}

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
  /** False while the range holds bars the provider may still change, the current bar included. */
  settled: boolean;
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

type Params = Record<string, string | number | undefined>;

function get<T>(path: string, params: Params, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return request(`${path}?${query}`, { signal });
}

/** Send JSON; the endpoints that take a body answer with none. */
function send(method: 'PATCH' | 'PUT', path: string, body: string, keepalive = false): Promise<void> {
  return request(path, { method, headers: { 'Content-Type': 'application/json' }, body, keepalive });
}

/** Every call to /api goes through here: failures become an ApiError with the backend's code. */
async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, init);
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new ApiError('offline', 'The backend is not reachable. Is the app still running?');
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

/** Up to `limit` bars before `end` (the newest ones without it). */
export function fetchBars(
  { assetClass, symbol, timeframe, session }: BarsKey,
  page: { end?: number; limit?: number } = {},
): Promise<BarsResponse> {
  return get('bars', { asset_class: assetClass, symbol, timeframe, session, ...page });
}

/** One quote per item, in the same order. */
export function fetchQuotes(items: readonly SymbolRef[], signal?: AbortSignal): Promise<Quote[]> {
  const query = new URLSearchParams();
  for (const item of items) query.append('items', symbolKey(item));
  return request(`quotes?${query}`, { signal });
}

/** Volume by price for start <= time < end. `valueArea` is a share: 0.7 for 70%. */
export function fetchVolumeProfile(
  { assetClass, symbol, session }: SymbolRef & { session: Session },
  range: { start: number; end: number; rows: number; valueArea: number },
): Promise<VolumeProfile> {
  return get('volume-profile', {
    asset_class: assetClass,
    symbol,
    start: range.start,
    end: range.end,
    rows: range.rows,
    value_area: range.valueArea,
    session,
  });
}

// --- saved files: the workspace (data/workspace.json) and the owner's settings (data/user.json)

export type SavedFileName = 'workspace' | 'user';

export interface SavedFile {
  version: 1;
  entries: Record<string, unknown>;
}

const KEEPALIVE_LIMIT = 60_000; // browsers refuse larger keepalive bodies

/** The whole file. ApiError `not_configured` when the backend runs without one. */
export function fetchSavedFile(name: SavedFileName, signal?: AbortSignal): Promise<SavedFile> {
  return request(name, { signal });
}

/**
 * Set these keys in the file; a null value removes its key. With `leaving`, the request
 * is allowed to finish after the page has gone (when it is small enough for that).
 */
export function patchSavedFile(
  name: SavedFileName,
  entries: Record<string, unknown>,
  leaving = false,
): Promise<void> {
  const body = JSON.stringify({ entries });
  return send('PATCH', name, body, leaving && body.length < KEEPALIVE_LIMIT);
}

/** Replace the whole workspace file (import); the backend keeps the old one as a backup. */
export function replaceWorkspace(file: SavedFile): Promise<void> {
  return send('PUT', 'workspace', JSON.stringify(file));
}

// --- provider keys (the backend's keys file), set in the keys dialog

/** One value a provider is set up with. A secret one's value is never sent to the page. */
export interface KeyInfo {
  /** The environment variable, which is also what is sent back to save it. */
  name: string;
  label: string;
  secret: boolean;
  /** When not empty, the only values allowed. */
  choices: string[];
  set: boolean;
  /** Where it is set: the environment, which wins and is not changed here, or the backend's keys file. */
  from: 'environment' | 'saved' | null;
  /** Only when set and not secret. */
  value?: string;
}

/** A data provider config.toml names, with the keys it needs (none for some). */
export interface KeySource {
  source: string;
  asset_classes: AssetClass[];
  /** It is running for an asset class. Wrong keys still count: they fail at the first request. */
  enabled: boolean;
  keys: KeyInfo[];
}

/** ApiError `not_configured` when the backend runs without a keys file. */
export function fetchKeys(): Promise<KeySource[]> {
  return request('keys', {});
}

/** Save these keys; a null value removes the saved one. The backend then builds its providers again. */
export function saveKeys(keys: Record<string, string | null>): Promise<void> {
  return send('PATCH', 'keys', JSON.stringify({ keys }));
}

type StreamMessage =
  | { type: 'bar'; bar: Bar }
  | { type: 'error'; error: { code: string; message: string } };

/**
 * Open the live stream: `onBar` gets the current bar each time it changes. `onEnd` is
 * called once if the stream fails or closes, never after the returned close function.
 */
export function openStream(
  { assetClass, symbol, timeframe, session }: BarsKey,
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
