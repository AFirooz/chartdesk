// Every piece of saved state goes through here: the symbol list, drawings,
// indicators, notes, the view, the theme.
//
// Where it lives: the backend's workspace file (data/workspace.json, PLAN.md F5),
// read once when the app starts and written per key after a short pause. Each
// write is also kept in the browser's localStorage as a fallback copy. If the
// backend has no workspace file (tests, demos) or cannot be reached, everything
// stays in localStorage, as before F5.
//
// The first time a browser opens the app with the file, what it saved before F5 is
// moved in: every key the file does not have yet (the file wins on the rest). Two
// tabs: the last save of a key wins.
//
// Reads never throw: missing or unreadable values read as `undefined`. Writes that
// fail are retried; the browser copy is kept either way.

const PREFIX = 'chartdesk.';
const ENDPOINT = '/api/workspace';
const SAVE_DELAY_MS = 400;
const RETRY_MS = 5000;
const START_TIMEOUT_MS = 4000;
const KEEPALIVE_LIMIT = 60_000; // browsers refuse larger keepalive bodies
// Read by index.html before any script, so it is always mirrored in localStorage.
const THEME_KEY = 'chartdesk.theme';
// In localStorage only, outside PREFIX: this browser's old state was moved in.
const SYNCED_KEY = 'chartdesk-synced';

export type StorageMode = 'file' | 'browser';

interface WorkspaceFile {
  version: 1;
  entries: Record<string, unknown>;
}

let mode: StorageMode = 'browser';
const cache = new Map<string, unknown>();
/** Changes not yet sent; null removes the key. */
const pending = new Map<string, unknown>();
let timer = 0;
let sending = false;

// --- browser copy -----------------------------------------------------------------

function browserGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function browserSet(key: string, raw: string): void {
  try {
    localStorage.setItem(key, raw);
  } catch {
    // full or blocked
  }
}

function browserRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // blocked
  }
}

/** JSON, or the raw string for values saved as text (the theme). */
function parseRaw(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function browserEntries(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (raw !== null) out[key] = parseRaw(raw);
    }
  } catch {
    // blocked
  }
  return out;
}

/** This browser's keys that the file lacks: moved in on its first start with the file. */
export function browserAdditions(
  file: Readonly<Record<string, unknown>>,
  browser: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(Object.entries(browser).filter(([key]) => !(key in file)));
}

const toRaw = (key: string, value: unknown): string =>
  key === THEME_KEY && typeof value === 'string' ? value : JSON.stringify(value);

// --- start ------------------------------------------------------------------------

async function start(): Promise<void> {
  if (typeof window === 'undefined') return; // tests
  let file: WorkspaceFile;
  try {
    const response = await fetch(ENDPOINT, { signal: AbortSignal.timeout(START_TIMEOUT_MS) });
    if (!response.ok) {
      if (response.status !== 503) console.warn('workspace unavailable:', response.status);
      return; // 503: no workspace file set up
    }
    file = (await response.json()) as WorkspaceFile;
  } catch (error) {
    console.warn('workspace unavailable; saving in this browser only', error);
    return;
  }
  mode = 'file';
  const entries = { ...(file.entries ?? {}) };
  if (browserGet(SYNCED_KEY) === null) {
    const added = browserAdditions(entries, browserEntries());
    for (const [key, value] of Object.entries(added)) {
      entries[key] = value;
      pending.set(key, value);
    }
    browserSet(SYNCED_KEY, '1');
    void flush();
  }
  for (const [key, value] of Object.entries(entries)) cache.set(key, value);
  const theme = entries[THEME_KEY];
  if (typeof theme === 'string') browserSet(THEME_KEY, theme);
  window.addEventListener('pagehide', () => void flush(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush(true);
  });
}

await start();

// --- sending ----------------------------------------------------------------------

function schedule(delay = SAVE_DELAY_MS): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), delay);
}

async function flush(leaving = false): Promise<void> {
  if (pending.size === 0 || (sending && !leaving)) return;
  window.clearTimeout(timer);
  const batch = new Map(pending);
  pending.clear();
  sending = true;
  try {
    const body = JSON.stringify({ entries: Object.fromEntries(batch) });
    const response = await fetch(ENDPOINT, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: leaving && body.length < KEEPALIVE_LIMIT,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.warn('workspace save failed; retrying', error);
    for (const [key, value] of batch) if (!pending.has(key)) pending.set(key, value);
    schedule(RETRY_MS);
  } finally {
    sending = false;
  }
  if (pending.size > 0 && !leaving) schedule();
}

function write(key: string, value: unknown): void {
  if (mode !== 'file') return;
  pending.set(key, value);
  schedule();
}

// --- the API the rest of the app uses ------------------------------------------------

/** The saved value, parsed from JSON, or undefined. */
export function load(key: string): unknown {
  if (mode === 'file') return cache.has(key) ? structuredClone(cache.get(key)) : undefined;
  const raw = browserGet(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function save(key: string, value: unknown): void {
  const copy = structuredClone(value) as unknown;
  cache.set(key, copy);
  browserSet(key, JSON.stringify(value));
  write(key, copy);
}

export function forget(key: string): void {
  cache.delete(key);
  browserRemove(key);
  write(key, null);
}

/** A plain string, for values read before the scripts load (the theme in index.html). */
export function loadText(key: string): string | undefined {
  if (mode === 'file') {
    const value = cache.get(key);
    return typeof value === 'string' ? value : undefined;
  }
  return browserGet(key) ?? undefined;
}

export function saveText(key: string, value: string): void {
  cache.set(key, value);
  browserSet(key, value);
  write(key, value);
}

/** Where saves go: the backend's workspace file, or this browser only. */
export function storageMode(): StorageMode {
  return mode;
}

/** Everything, in the workspace file's shape, for a backup download. */
export async function exportWorkspace(): Promise<WorkspaceFile> {
  if (mode === 'file') {
    await flush();
    return { version: 1, entries: Object.fromEntries(cache) };
  }
  return { version: 1, entries: browserEntries() };
}

/** The file's entries, or an error saying it is not an exported workspace. */
export function checkWorkspaceFile(file: unknown): Record<string, unknown> {
  const entries = (file as Partial<WorkspaceFile> | null)?.entries;
  const ok =
    (file as Partial<WorkspaceFile> | null)?.version === 1 &&
    typeof entries === 'object' &&
    entries !== null &&
    !Array.isArray(entries) &&
    Object.keys(entries).every((key) => key.startsWith(PREFIX));
  if (!ok) throw new Error('Not a chartdesk workspace file.');
  return entries;
}

/** Replace everything with an exported file. The caller reloads the page. */
export async function importWorkspace(file: unknown): Promise<void> {
  const entries = checkWorkspaceFile(file);
  window.clearTimeout(timer);
  pending.clear();
  if (mode === 'file') {
    const response = await fetch(ENDPOINT, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 1, entries }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(body?.error?.message ?? `Import failed (HTTP ${response.status}).`);
    }
  }
  for (const key of Object.keys(browserEntries())) browserRemove(key);
  for (const [key, value] of Object.entries(entries)) browserSet(key, toRaw(key, value));
}
