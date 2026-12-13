// Every piece of saved state goes through here: the symbol list, drawings,
// indicators, notes, the view, the theme.
//
// Where it lives: the backend's workspace file (data/workspace.json, PLAN.md F5),
// read once when the app starts and written per key after a short pause. Each
// write is also kept in the browser's localStorage as a fallback copy. If the
// backend has no workspace file (tests, demos), everything stays in localStorage,
// as before F5. If it has one that could not be read at the start (unreadable
// file, backend down), saves also stay in localStorage, and `storageProblem` says
// why, so the page can tell the owner instead of carrying on as if nothing happened.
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

import {
  ApiError,
  fetchSavedFile,
  patchSavedFile,
  replaceWorkspace,
  type SavedFile,
  type SavedFileName,
} from './api/client';

const PREFIX = 'chartdesk.';
export const USER_PREFIX = 'chartdesk.user.';
const SAVE_DELAY_MS = 400;
const RETRY_MS = 5000;
const START_TIMEOUT_MS = 4000;
// Read by index.html before any script, so it is always mirrored in localStorage.
const THEME_KEY = 'chartdesk.theme';
// In localStorage only, outside PREFIX: this browser's old state was moved in.
const SYNCED_KEY = 'chartdesk-synced';

export type StorageMode = 'file' | 'browser';

/** One backend file and the changes not yet sent to it. */
interface Target {
  name: SavedFileName;
  mode: StorageMode;
  /** Why the file could not be read at the start, when the backend has one. */
  problem?: string;
  /** Changes not yet sent; null removes the key. */
  pending: Map<string, unknown>;
  timer: number;
  sending: boolean;
}

const target = (name: SavedFileName): Target => ({
  name,
  mode: 'browser',
  pending: new Map(),
  timer: 0,
  sending: false,
});
const workspace = target('workspace');
const user = target('user');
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

/**
 * What a failed read of a saved file means: null when the backend simply runs without
 * that file (tests, demos), otherwise the reason to show the owner.
 */
export function readProblem(error: unknown): string | null {
  if (!(error instanceof ApiError)) return 'The backend did not answer in time.';
  return error.code === 'not_configured' ? null : error.message;
}

/** Read a file at the start: its entries, with the target set to file mode, or undefined. */
async function readFile(to: Target): Promise<Record<string, unknown> | undefined> {
  try {
    const file = await fetchSavedFile(to.name, AbortSignal.timeout(START_TIMEOUT_MS));
    to.mode = 'file';
    return { ...file.entries };
  } catch (error) {
    to.problem = readProblem(error) ?? undefined;
    if (to.problem) console.warn(`${to.name} file not read; saving in this browser only:`, to.problem);
    return undefined;
  }
}

async function start(): Promise<void> {
  if (typeof window === 'undefined') return; // tests
  const [entries, userEntries] = await Promise.all([readFile(workspace), readFile(user)]);
  if (userEntries) {
    for (const [key, value] of Object.entries(userEntries)) cache.set(key, value);
  }
  if (entries) {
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
  let failed = false;
  try {
    await patchSavedFile(to.name, Object.fromEntries(batch), leaving);
  } catch (error) {
    console.warn(`${to.name} file save failed; retrying`, error);
    for (const [key, value] of batch) if (!pending.has(key)) pending.set(key, value);
    failed = true;
  } finally {
    to.sending = false;
  }
  if (failed) schedule(to, RETRY_MS);
  else if (pending.size > 0 && !leaving) schedule(to); // changed while this was sending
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

/**
 * Set when the backend has a workspace or settings file that could not be read at the
 * start: the reason. Saves then stay in this browser and never reach the file.
 */
export function storageProblem(): string | undefined {
  return workspace.problem ?? user.problem;
}

/** Everything, in the workspace file's shape, for a backup download. */
export async function exportWorkspace(): Promise<SavedFile> {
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
  const entries = (file as Partial<SavedFile> | null)?.entries;
  const ok =
    (file as Partial<SavedFile> | null)?.version === 1 &&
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
  if (workspace.mode === 'file') await replaceWorkspace({ version: 1, entries });
  for (const key of Object.keys(withoutUserKeys(browserEntries()))) browserRemove(key);
  for (const [key, value] of Object.entries(entries)) browserSet(key, toRaw(key, value));
}
