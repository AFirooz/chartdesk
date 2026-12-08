// The only file that calls /api. Types mirror backend/core/models.py.

export type AssetClass = 'equity' | 'fx' | 'crypto';

export const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

export interface Instrument {
  symbol: string;
  asset_class: AssetClass;
  name: string;
  price_precision: number;
  volume_kind: 'real' | 'tick';
  session: 'exchange' | '24x5' | '24x7';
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

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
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
): Promise<BarsResponse> {
  return get('bars', { asset_class: assetClass, symbol, timeframe, end, limit });
}
