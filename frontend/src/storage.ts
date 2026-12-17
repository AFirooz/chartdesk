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
// defaults, later saved layouts), have keys under `monkcharts.user.` and go to a
// second file, data/user.json (`/api/user`), the same way. They are not part of a
// workspace export or import.
//
// Reads never throw: missing or unreadable values read as `undefined`. Writes that
// fail are retried; the browser copy is kept either way.
//
// `SavedWork` does all of this with the backend calls and the browser's store handed
// in, so its tests run with made-up ones (storage.test.ts). The functions at the end
// are the app's one `SavedWork`, with the real calls and `localStorage`.

import {
  ApiError,
  fetchSavedFile,
  patchSavedFile,
  replaceWorkspace,
  type SavedFile,
  type SavedFileName,
} from './api/client';

const PREFIX = 'monkcharts.';
// The app's name until 2026-12-16. A file exported then has its keys under it; the
// backend reads its own files the same way (backend/services/workspace.py).
const OLD_PREFIX = 'chartdesk.';
export const USER_PREFIX = 'monkcharts.user.';
const SAVE_DELAY_MS = 400;
const RETRY_MS = 5000;
const START_TIMEOUT_MS = 4000;
// Read by index.html before any script, so it is always mirrored in localStorage.
const THEME_KEY = 'monkcharts.theme';
// In localStorage only, outside PREFIX: this browser's old state was moved in.
const SYNCED_KEY = 'monkcharts-synced';

export type StorageMode = 'file' | 'browser';

/** The backend calls for the saved files (api/client.ts). */
export interface SavedFiles {
  fetch: typeof fetchSavedFile;
  patch: typeof patchSavedFile;
  replace: typeof replaceWorkspace;
}

/** The part of `localStorage` used here. */
export type BrowserStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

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
const isUserKey = (key: string): boolean => key.startsWith(USER_PREFIX);

/** JSON, or the raw string for values saved as text (the theme). */
function parseRaw(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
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

/**
 * What a failed read of a saved file means: null when the backend simply runs without
 * that file (tests, demos), otherwise the reason to show the owner.
 */
export function readProblem(error: unknown): string | null {
  if (!(error instanceof ApiError)) return 'The backend did not answer in time.';
  return error.code === 'not_configured' ? null : error.message;
}

const withoutUserKeys = (entries: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(entries).filter(([key]) => !isUserKey(key)));

const isOldKey = (key: string): boolean => key.startsWith(OLD_PREFIX);
const currentKey = (key: string): string => (isOldKey(key) ? PREFIX + key.slice(OLD_PREFIX.length) : key);

/**
 * The file's entries, or an error saying it is not an exported workspace. Keys saved
 * under the app's old name come back under this one.
 */
export function checkWorkspaceFile(file: unknown): Record<string, unknown> {
  const saved = (file as Partial<SavedFile> | null)?.entries;
  const ok =
    (file as Partial<SavedFile> | null)?.version === 1 &&
    typeof saved === 'object' &&
    saved !== null &&
    !Array.isArray(saved) &&
    Object.keys(saved).every((key) => key.startsWith(PREFIX) || isOldKey(key));
  if (!ok) throw new Error('Not a monkcharts workspace file.');
  const keys = Object.keys(saved);
  // Old-name keys first, so a key saved under both names keeps the new one's value.
  const ordered = [...keys.filter(isOldKey), ...keys.filter((key) => !isOldKey(key))];
  return Object.fromEntries(ordered.map((key) => [currentKey(key), saved[key]]));
}

/**
 * The owner's saved work and settings: read from the backend's files once (`start`),
 * then read from memory and written per key after a short pause.
 */
export class SavedWork {
  private readonly workspace = target('workspace');
  private readonly user = target('user');
  private readonly cache = new Map<string, unknown>();

  constructor(
    private readonly files: SavedFiles,
    /** Asked on every use: the store may be missing or blocked, and then nothing is kept in it. */
    private readonly browser: () => BrowserStore,
  ) {}

  /**
   * Read both files. Before this, and for a file that could not be read, values come
   * from the browser and saves stay there.
   */
  async start(): Promise<void> {
    const [entries, userEntries] = await Promise.all([this.readFile(this.workspace), this.readFile(this.user)]);
    if (userEntries) {
      for (const [key, value] of Object.entries(userEntries)) this.cache.set(key, value);
    }
    if (!entries) return;
    if (this.browserGet(SYNCED_KEY) === null) {
      const added = browserAdditions(entries, withoutUserKeys(this.browserEntries()));
      for (const [key, value] of Object.entries(added)) {
        entries[key] = value;
        this.workspace.pending.set(key, value);
      }
      this.browserSet(SYNCED_KEY, '1');
      void this.flush(this.workspace);
    }
    for (const [key, value] of Object.entries(entries)) this.cache.set(key, value);
    const theme = entries[THEME_KEY];
    if (typeof theme === 'string') this.browserSet(THEME_KEY, theme);
  }

  /** The saved value, parsed from JSON, or undefined. */
  load(key: string): unknown {
    if (this.targetOf(key).mode === 'file') {
      return this.cache.has(key) ? structuredClone(this.cache.get(key)) : undefined;
    }
    const raw = this.browserGet(key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return undefined;
    }
  }

  /** Keep a value. One equal to the value already held is not sent to the file again. */
  save(key: string, value: unknown): void {
    const copy = structuredClone(value) as unknown;
    const raw = JSON.stringify(copy);
    const same = this.cache.has(key) && JSON.stringify(this.cache.get(key)) === raw;
    this.cache.set(key, copy);
    this.browserSet(key, raw);
    if (!same) this.write(key, copy);
  }

  forget(key: string): void {
    this.cache.delete(key);
    this.browserRemove(key);
    this.write(key, null);
  }

  /** A plain string, for values read before the scripts load (the theme in index.html). */
  loadText(key: string): string | undefined {
    if (this.targetOf(key).mode === 'file') {
      const value = this.cache.get(key);
      return typeof value === 'string' ? value : undefined;
    }
    return this.browserGet(key) ?? undefined;
  }

  saveText(key: string, value: string): void {
    const same = this.cache.get(key) === value;
    this.cache.set(key, value);
    this.browserSet(key, value);
    if (!same) this.write(key, value);
  }

  /** Where saves go: the backend's workspace file, or this browser only. */
  get mode(): StorageMode {
    return this.workspace.mode;
  }

  /**
   * Set when the backend has a workspace or settings file that could not be read at the
   * start: the reason. Saves then stay in this browser and never reach the file.
   */
  get problem(): string | undefined {
    return this.workspace.problem ?? this.user.problem;
  }

  /** The page is going away or being hidden: send what is waiting, now. */
  leaving(): void {
    void this.flush(this.workspace, true);
    void this.flush(this.user, true);
  }

  /** Everything, in the workspace file's shape, for a backup download. */
  async exportWorkspace(): Promise<SavedFile> {
    let entries: Record<string, unknown>;
    if (this.workspace.mode === 'file') {
      await this.flush(this.workspace);
      entries = Object.fromEntries(this.cache);
    } else {
      entries = this.browserEntries();
    }
    return { version: 1, entries: withoutUserKeys(entries) };
  }

  /** Replace everything with an exported file. The caller reloads the page. */
  async importWorkspace(file: unknown): Promise<void> {
    const entries = withoutUserKeys(checkWorkspaceFile(file));
    window.clearTimeout(this.workspace.timer);
    this.workspace.pending.clear();
    if (this.workspace.mode === 'file') await this.files.replace({ version: 1, entries });
    for (const key of Object.keys(withoutUserKeys(this.browserEntries()))) this.browserRemove(key);
    for (const [key, value] of Object.entries(entries)) this.browserSet(key, toRaw(key, value));
  }

  private targetOf(key: string): Target {
    return isUserKey(key) ? this.user : this.workspace;
  }

  // --- start ----------------------------------------------------------------------

  /** Read a file at the start: its entries, with the target set to file mode, or undefined. */
  private async readFile(to: Target): Promise<Record<string, unknown> | undefined> {
    try {
      const file = await this.files.fetch(to.name, AbortSignal.timeout(START_TIMEOUT_MS));
      to.mode = 'file';
      return { ...file.entries };
    } catch (error) {
      to.problem = readProblem(error) ?? undefined;
      if (to.problem) console.warn(`${to.name} file not read; saving in this browser only:`, to.problem);
      return undefined;
    }
  }

  // --- sending --------------------------------------------------------------------

  private write(key: string, value: unknown): void {
    const to = this.targetOf(key);
    if (to.mode !== 'file') return;
    to.pending.set(key, value);
    this.schedule(to);
  }

  private schedule(to: Target, delay = SAVE_DELAY_MS): void {
    window.clearTimeout(to.timer);
    to.timer = window.setTimeout(() => void this.flush(to), delay);
  }

  private async flush(to: Target, leaving = false): Promise<void> {
    const { pending } = to;
    if (pending.size === 0 || (to.sending && !leaving)) return;
    window.clearTimeout(to.timer);
    const batch = new Map(pending);
    pending.clear();
    to.sending = true;
    let failed = false;
    try {
      await this.files.patch(to.name, Object.fromEntries(batch), leaving);
    } catch (error) {
      console.warn(`${to.name} file save failed; retrying`, error);
      for (const [key, value] of batch) if (!pending.has(key)) pending.set(key, value);
      failed = true;
    } finally {
      to.sending = false;
    }
    if (failed) this.schedule(to, RETRY_MS);
    else if (pending.size > 0 && !leaving) this.schedule(to); // changed while this was sending
  }

  // --- browser copy ---------------------------------------------------------------

  private browserGet(key: string): string | null {
    try {
      return this.browser().getItem(key);
    } catch {
      return null;
    }
  }

  private browserSet(key: string, raw: string): void {
    try {
      this.browser().setItem(key, raw);
    } catch {
      // full or blocked
    }
  }

  private browserRemove(key: string): void {
    try {
      this.browser().removeItem(key);
    } catch {
      // blocked
    }
  }

  private browserEntries(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    try {
      const store = this.browser();
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        const raw = store.getItem(key);
        if (raw !== null) out[key] = parseRaw(raw);
      }
    } catch {
      // blocked
    }
    return out;
  }
}

// --- the app's own saved work: what the rest of the app uses -------------------------

const saved = new SavedWork(
  { fetch: fetchSavedFile, patch: patchSavedFile, replace: replaceWorkspace },
  () => localStorage,
);

// Not in tests (no page): values then come from the `localStorage` a test puts in place.
if (typeof window !== 'undefined') {
  await saved.start(); // before any module reads its saved state
  window.addEventListener('pagehide', () => saved.leaving());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saved.leaving();
  });
}

export const load = (key: string): unknown => saved.load(key);
export const save = (key: string, value: unknown): void => saved.save(key, value);
export const forget = (key: string): void => saved.forget(key);
export const loadText = (key: string): string | undefined => saved.loadText(key);
export const saveText = (key: string, value: string): void => saved.saveText(key, value);
export const storageMode = (): StorageMode => saved.mode;
export const storageProblem = (): string | undefined => saved.problem;
export const exportWorkspace = (): Promise<SavedFile> => saved.exportWorkspace();
export const importWorkspace = (file: unknown): Promise<void> => saved.importWorkspace(file);
