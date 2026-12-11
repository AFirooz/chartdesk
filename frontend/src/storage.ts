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
// The owner's own settings, which apply to every symbol (an indicator's or drawing's
// defaults, later saved layouts), have keys under `chartdesk.user.` and go to a
// second file, data/user.json (`/api/user`), the same way. They are not part of a
// workspace export or import.
//
// Reads never throw: missing or unreadable values read as `undefined`. Writes that
// fail are retried; the browser copy is kept either way.

const PREFIX = 'chartdesk.';
export const USER_PREFIX = 'chartdesk.user.';
const ENDPOINT = '/api/workspace';
const USER_ENDPOINT = '/api/user';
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

/** One backend file and the changes not yet sent to it. */
interface Target {
  endpoint: string;
  mode: StorageMode;
  /** Changes not yet sent; null removes the key. */
  pending: Map<string, unknown>;
  timer: number;
  sending: boolean;
}

const target = (endpoint: string): Target => ({
  endpoint,
  mode: 'browser',
  pending: new Map(),
  timer: 0,
  sending: false,
});
const workspace = target(ENDPOINT);
const user = target(USER_ENDPOINT);
const isUserKey = (key: string): boolean => key.startsWith(USER_PREFIX);
const targetOf = (key: string): Target => (isUserKey(key) ? user : workspace);
const cache = new Map<string, unknown>();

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

/** A file's entries, or null when the backend has none set up or cannot be reached. */
async function fetchFile(endpoint: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(START_TIMEOUT_MS) });
    if (!response.ok) {
      if (response.status !== 503) console.warn(`${endpoint} unavailable:`, response.status);
      return null; // 503: no file set up
    }
    return { ...((await response.json()) as WorkspaceFile).entries };
  } catch (error) {
    console.warn(`${endpoint} unavailable; saving in this browser only`, error);
    return null;
  }
}

async function start(): Promise<void> {
  if (typeof window === 'undefined') return; // tests
  const [entries, userEntries] = await Promise.all([fetchFile(ENDPOINT), fetchFile(USER_ENDPOINT)]);
  if (userEntries) {
    user.mode = 'file';
    for (const [key, value] of Object.entries(userEntries)) cache.set(key, value);
  }
  if (entries) {
    workspace.mode = 'file';
    if (browserGet(SYNCED_KEY) === null) {
      const browser = Object.fromEntries(Object.entries(browserEntries()).filter(([key]) => !isUserKey(key)));
      const added = browserAdditions(entries, browser);
      for (const [key, value] of Object.entries(added)) {
        entries[key] = value;
        workspace.pending.set(key, value);
      }
      browserSet(SYNCED_KEY, '1');
      void flush(workspace);
    }
    for (const [key, value] of Object.entries(entries)) cache.set(key, value);
    const theme = entries[THEME_KEY];
    if (typeof theme === 'string') browserSet(THEME_KEY, theme);
  }
  const flushAll = (): void => {
    void flush(workspace, true);
    void flush(user, true);
  };
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
}

await start();

// --- sending ----------------------------------------------------------------------

function schedule(to: Target, delay = SAVE_DELAY_MS): void {
  window.clearTimeout(to.timer);
  to.timer = window.setTimeout(() => void flush(to), delay);
}

async function flush(to: Target, leaving = false): Promise<void> {
  const { pending } = to;
  if (pending.size === 0 || (to.sending && !leaving)) return;
  window.clearTimeout(to.timer);
  const batch = new Map(pending);
  pending.clear();
  to.sending = true;
  try {
    const body = JSON.stringify({ entries: Object.fromEntries(batch) });
    const response = await fetch(to.endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: leaving && body.length < KEEPALIVE_LIMIT,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.warn(`${to.endpoint} save failed; retrying`, error);
    for (const [key, value] of batch) if (!pending.has(key)) pending.set(key, value);
    schedule(to, RETRY_MS);
  } finally {
    to.sending = false;
  }
  if (pending.size > 0 && !leaving) schedule(to);
}

function write(key: string, value: unknown): void {
  const to = targetOf(key);
  if (to.mode !== 'file') return;
  to.pending.set(key, value);
  schedule(to);
}

// --- the API the rest of the app uses ------------------------------------------------

/** The saved value, parsed from JSON, or undefined. */
export function load(key: string): unknown {
  if (targetOf(key).mode === 'file') return cache.has(key) ? structuredClone(cache.get(key)) : undefined;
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
  if (targetOf(key).mode === 'file') {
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
  return workspace.mode;
}

/** Everything, in the workspace file's shape, for a backup download. */
export async function exportWorkspace(): Promise<WorkspaceFile> {
  let entries: Record<string, unknown>;
  if (workspace.mode === 'file') {
    await flush(workspace);
    entries = Object.fromEntries(cache);
  } else {
    entries = browserEntries();
  }
  return { version: 1, entries: withoutUserKeys(entries) };
}

const withoutUserKeys = (entries: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(entries).filter(([key]) => !isUserKey(key)));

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
  const entries = withoutUserKeys(checkWorkspaceFile(file));
  window.clearTimeout(workspace.timer);
  workspace.pending.clear();
  if (workspace.mode === 'file') {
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
  for (const key of Object.keys(withoutUserKeys(browserEntries()))) browserRemove(key);
  for (const [key, value] of Object.entries(entries)) browserSet(key, toRaw(key, value));
}
