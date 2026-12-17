import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type SavedFile, type SavedFileName } from './api/client';
import {
  SavedWork,
  browserAdditions,
  checkWorkspaceFile,
  readProblem,
  type BrowserStore,
  type SavedFiles,
} from './storage';

describe('moving browser state into the workspace file', () => {
  it('adds only the keys the file lacks', () => {
    const file = { 'monkcharts.view': { timeframe: '1d' }, 'monkcharts.notes': {} };
    const browser = {
      'monkcharts.view': { timeframe: '1h' },
      'monkcharts.drawings.crypto.BTC/USD': [1],
    };
    expect(browserAdditions(file, browser)).toEqual({ 'monkcharts.drawings.crypto.BTC/USD': [1] });
    expect(browserAdditions({}, {})).toEqual({});
  });
});

describe('import file check', () => {
  it('accepts an exported workspace', () => {
    expect(checkWorkspaceFile({ version: 1, entries: { 'monkcharts.a': 1 } })).toEqual({
      'monkcharts.a': 1,
    });
  });

  it('reads keys saved under the app\'s old name as the same keys under this one', () => {
    const file = { version: 1, entries: { 'chartdesk.a': 1, 'chartdesk.user.x': 2, 'monkcharts.b': 3 } };
    expect(checkWorkspaceFile(file)).toEqual({ 'monkcharts.a': 1, 'monkcharts.user.x': 2, 'monkcharts.b': 3 });
  });

  it('keeps the new name\'s value for a key saved under both names', () => {
    const file = { version: 1, entries: { 'monkcharts.a': 'new', 'chartdesk.a': 'old' } };
    expect(checkWorkspaceFile(file)).toEqual({ 'monkcharts.a': 'new' });
  });

  it.each([null, { a: 1 }, { version: 2, entries: {} }, { version: 1, entries: [] }, {
    version: 1,
    entries: { other: 1 },
  }])('refuses %j', (file) => {
    expect(() => checkWorkspaceFile(file)).toThrow('Not a monkcharts workspace file.');
  });
});

describe('a saved file that could not be read at the start', () => {
  it('is no problem when the backend runs without one', () => {
    expect(readProblem(new ApiError('not_configured', 'No workspace file is set up.'))).toBeNull();
  });

  it('is reported with the backend\'s reason, which names the backup', () => {
    const reason = 'cannot read workspace.json (bad JSON); fix it or restore workspace.json.bak';
    expect(readProblem(new ApiError('workspace_error', reason))).toBe(reason);
  });

  it('is reported when the backend is down or slow', () => {
    expect(readProblem(new ApiError('offline', 'The backend is not reachable.'))).toBe(
      'The backend is not reachable.',
    );
    expect(readProblem(new DOMException('timed out', 'TimeoutError'))).toBe(
      'The backend did not answer in time.',
    );
  });
});

// --- SavedWork, with a made-up backend and browser store -------------------------------

type Entries = Record<string, unknown>;
interface Patch {
  name: SavedFileName;
  entries: Entries;
  leaving: boolean;
  ok: () => Promise<void>;
  fail: () => Promise<void>;
}

/** Lets everything that waited on an answer run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/**
 * The backend's two files. A file that is an error cannot be read; a missing one is not
 * set up. Saves are answered by hand (`ok`, `fail`), and `ok` changes the file.
 */
function fakeFiles(files: Partial<Record<SavedFileName, Entries | ApiError>>): SavedFiles & {
  patches: Patch[];
  replaced: SavedFile[];
} {
  const patches: Patch[] = [];
  const replaced: SavedFile[] = [];
  return {
    patches,
    replaced,
    fetch: async (name) => {
      const file = files[name] ?? new ApiError('not_configured', `No ${name} file is set up.`);
      if (file instanceof ApiError) throw file;
      return { version: 1, entries: structuredClone(file) };
    },
    patch: (name, entries, leaving = false) =>
      new Promise<void>((resolve, reject) => {
        patches.push({
          name,
          entries,
          leaving,
          ok: () => {
            const file = files[name] as Entries;
            for (const [key, value] of Object.entries(entries)) {
              if (value === null) delete file[key];
              else file[key] = value;
            }
            resolve();
            return settle();
          },
          fail: () => {
            reject(new ApiError('offline', 'The backend is not reachable.'));
            return settle();
          },
        });
      }),
    replace: async (file) => {
      replaced.push(file);
    },
  };
}

function fakeStore(initial: Record<string, string> = {}): BrowserStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    key: (index) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
}

/** Saved work started on these files, in a browser that has started with the file before. */
async function started(
  files: Partial<Record<SavedFileName, Entries | ApiError>>,
  browser: Record<string, string> = { 'monkcharts-synced': '1' },
): Promise<{ work: SavedWork; backend: ReturnType<typeof fakeFiles>; store: ReturnType<typeof fakeStore> }> {
  const backend = fakeFiles(files);
  const store = fakeStore(browser);
  const work = new SavedWork(backend, () => store);
  await work.start();
  return { work, backend, store };
}

/** Every save sent so far: the file, the keys with their values, and whether the page was leaving. */
const sent = (backend: ReturnType<typeof fakeFiles>): [SavedFileName, Entries, boolean][] =>
  backend.patches.map((patch) => [patch.name, patch.entries, patch.leaving]);

const SAVE_DELAY = 400;
const RETRY = 5000;

describe('SavedWork', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis); // its timers
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('with the workspace file', () => {
    it('reads from the file, and sends the changes of a short while in one request', async () => {
      const { work, backend, store } = await started({ workspace: { 'monkcharts.view': { timeframe: '1d' } } });
      expect(work.mode).toBe('file');
      expect(work.problem).toBeUndefined();
      expect(work.load('monkcharts.view')).toEqual({ timeframe: '1d' });
      expect(work.load('monkcharts.notes')).toBeUndefined();

      work.save('monkcharts.view', { timeframe: '1h' });
      work.save('monkcharts.notes', { a: 1 });
      expect(work.load('monkcharts.view')).toEqual({ timeframe: '1h' }); // at once
      expect(store.data.get('monkcharts.view')).toBe('{"timeframe":"1h"}'); // the browser copy
      await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
      expect(backend.patches).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(sent(backend)).toEqual([
        ['workspace', { 'monkcharts.view': { timeframe: '1h' }, 'monkcharts.notes': { a: 1 } }, false],
      ]);
      await backend.patches[0]!.ok();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(1); // nothing more to send
    });

    it('keeps the last of two saves of one key', async () => {
      const { work, backend } = await started({ workspace: {} });
      work.save('monkcharts.view', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
      work.save('monkcharts.view', 2); // the pause starts again
      await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
      expect(backend.patches).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(backend.patches.map((patch) => patch.entries)).toEqual([{ 'monkcharts.view': 2 }]);
    });

    it('does not send a value equal to the one the file has, but keeps the browser copy', async () => {
      const view = { timeframe: '1d', symbols: { crypto: 'BTC/USD' } };
      const { work, backend, store } = await started({ workspace: { 'monkcharts.view': view, 'monkcharts.theme': 'dark' } });
      work.save('monkcharts.view', structuredClone(view));
      work.saveText('monkcharts.theme', 'dark');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(0);
      expect(store.data.get('monkcharts.view')).toBe(JSON.stringify(view));

      work.save('monkcharts.view', { ...view, timeframe: '1h' });
      work.saveText('monkcharts.theme', 'mono');
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(sent(backend)).toEqual([
        ['workspace', { 'monkcharts.view': { ...view, timeframe: '1h' }, 'monkcharts.theme': 'mono' }, false],
      ]);
    });

    it('sends a value saved again after its first save failed, and one put back to what the file has', async () => {
      const { work, backend } = await started({ workspace: { 'monkcharts.view': 1 } });
      work.save('monkcharts.view', 2);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      await backend.patches[0]!.fail();
      work.save('monkcharts.view', 2); // equal to the value held, which the file never got
      await vi.advanceTimersByTimeAsync(RETRY);
      expect(backend.patches.map((patch) => patch.entries)).toEqual([{ 'monkcharts.view': 2 }, { 'monkcharts.view': 2 }]);
      await backend.patches[1]!.ok();

      work.save('monkcharts.view', 3);
      work.save('monkcharts.view', 2); // back to the file's value before 3 was sent: 3 must not go
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches.slice(2).map((patch) => patch.entries)).toEqual([{ 'monkcharts.view': 2 }]);
      await backend.patches[2]!.ok();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(3);
    });

    it('saves a key again after it was forgotten', async () => {
      const { work, backend } = await started({ workspace: { 'monkcharts.view': 1 } });
      work.forget('monkcharts.view');
      work.save('monkcharts.view', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches.map((patch) => patch.entries)).toEqual([{ 'monkcharts.view': 1 }]);
    });

    it('hands out and keeps copies, so a later change to the object is not saved by accident', async () => {
      const { work } = await started({ workspace: {} });
      const value = { list: [1] };
      work.save('monkcharts.a', value);
      value.list.push(2);
      const read = work.load('monkcharts.a') as { list: number[] };
      read.list.push(3);
      expect(work.load('monkcharts.a')).toEqual({ list: [1] });
    });

    it('removes a forgotten key from the file and from the browser', async () => {
      const { work, backend, store } = await started({ workspace: { 'monkcharts.a': 1 } }, {
        'monkcharts-synced': '1',
        'monkcharts.a': '1',
      });
      work.forget('monkcharts.a');
      expect(work.load('monkcharts.a')).toBeUndefined();
      expect(store.data.has('monkcharts.a')).toBe(false);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches[0]!.entries).toEqual({ 'monkcharts.a': null });
    });

    it('tries a failed save again after 5 s, with what changed meanwhile', async () => {
      const { work, backend } = await started({ workspace: {} });
      work.save('monkcharts.a', 1);
      work.save('monkcharts.b', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      work.save('monkcharts.a', 2); // while the first is on its way: newer than what fails
      await backend.patches[0]!.fail();

      await vi.advanceTimersByTimeAsync(RETRY - 1);
      expect(backend.patches).toHaveLength(1); // not every 400 ms
      await vi.advanceTimersByTimeAsync(1);
      expect(backend.patches[1]!.entries).toEqual({ 'monkcharts.a': 2, 'monkcharts.b': 1 });
      await backend.patches[1]!.fail();

      await vi.advanceTimersByTimeAsync(RETRY);
      expect(backend.patches[2]!.entries).toEqual({ 'monkcharts.a': 2, 'monkcharts.b': 1 });
      await backend.patches[2]!.ok();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(3);
    });

    it('sends a change made during a save after it, one request at a time', async () => {
      const { work, backend } = await started({ workspace: {} });
      work.save('monkcharts.a', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      work.save('monkcharts.a', 2);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY * 3);
      expect(backend.patches).toHaveLength(1); // the first is still on its way

      await backend.patches[0]!.ok();
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches.map((patch) => patch.entries)).toEqual([{ 'monkcharts.a': 1 }, { 'monkcharts.a': 2 }]);
    });

    it('sends what is waiting at once when the page leaves, even during another save', async () => {
      const { work, backend } = await started({ workspace: {}, user: {} });
      work.save('monkcharts.a', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      work.save('monkcharts.a', 2);
      work.save('monkcharts.user.defaults', { x: 1 });

      work.leaving();
      expect(sent(backend).slice(1)).toEqual([
        ['workspace', { 'monkcharts.a': 2 }, true],
        ['user', { 'monkcharts.user.defaults': { x: 1 } }, true],
      ]);
      work.leaving(); // nothing is waiting any more
      expect(backend.patches).toHaveLength(3);
    });

    it('keeps the owner\'s settings in the user file, out of the workspace and its export', async () => {
      const { work, backend } = await started({
        workspace: { 'monkcharts.a': 1 },
        user: { 'monkcharts.user.defaults': { x: 1 } },
      });
      expect(work.load('monkcharts.user.defaults')).toEqual({ x: 1 });
      work.save('monkcharts.user.defaults', { x: 2 });
      work.save('monkcharts.b', 2);

      const exporting = work.exportWorkspace(); // sends the waiting workspace changes first
      expect(sent(backend)).toEqual([['workspace', { 'monkcharts.b': 2 }, false]]);
      await backend.patches[0]!.ok();
      expect(await exporting).toEqual({ version: 1, entries: { 'monkcharts.a': 1, 'monkcharts.b': 2 } });

      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(sent(backend)[1]).toEqual(['user', { 'monkcharts.user.defaults': { x: 2 } }, false]);
    });

    it('keeps the theme as plain text in the browser, where the page reads it before any script', async () => {
      const { work, backend, store } = await started({ workspace: { 'monkcharts.theme': 'light' } });
      expect(store.data.get('monkcharts.theme')).toBe('light'); // from the file, at the start
      expect(work.loadText('monkcharts.theme')).toBe('light');
      work.saveText('monkcharts.theme', 'dark');
      expect(store.data.get('monkcharts.theme')).toBe('dark');
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches[0]!.entries).toEqual({ 'monkcharts.theme': 'dark' });
    });

    it('still saves to the file when the browser\'s store is blocked', async () => {
      const backend = fakeFiles({ workspace: { 'monkcharts.a': 1 } });
      const work = new SavedWork(backend, () => {
        throw new Error('blocked');
      });
      await work.start();
      expect(work.load('monkcharts.a')).toBe(1);
      work.save('monkcharts.a', 2);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(backend.patches.map((patch) => patch.entries)).toEqual([{ 'monkcharts.a': 2 }]);
    });
  });

  describe('the first start of a browser with the file', () => {
    it('moves in the keys the file lacks, once; the file wins on the rest', async () => {
      const browser = {
        'monkcharts.view': '{"timeframe":"1h"}',
        'monkcharts.drawings.crypto.BTC/USD': '[1]',
        'monkcharts.theme': 'dark',
        'monkcharts.user.defaults': '{"x":1}', // settings are not part of a workspace
        'other-app': '1',
      };
      const files = { workspace: { 'monkcharts.view': { timeframe: '1d' } }, user: {} };
      const { work, backend, store } = await started(files, browser);

      expect(work.load('monkcharts.view')).toEqual({ timeframe: '1d' });
      expect(work.load('monkcharts.drawings.crypto.BTC/USD')).toEqual([1]);
      expect(work.loadText('monkcharts.theme')).toBe('dark');
      expect(sent(backend)).toEqual([
        ['workspace', { 'monkcharts.drawings.crypto.BTC/USD': [1], 'monkcharts.theme': 'dark' }, false],
      ]);
      await backend.patches[0]!.ok();
      expect(store.data.get('monkcharts-synced')).toBe('1');

      const again = new SavedWork(backend, () => store);
      await again.start();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(1);
    });
  });

  describe('without a file to save in', () => {
    it('stays in the browser, quietly, when the backend has no file set up', async () => {
      const { work, backend, store } = await started({}, { 'monkcharts.a': '1', 'monkcharts.bad': '{' });
      expect(work.mode).toBe('browser');
      expect(work.problem).toBeUndefined();
      expect(work.load('monkcharts.a')).toBe(1);
      expect(work.load('monkcharts.bad')).toBeUndefined(); // unreadable reads as nothing
      work.save('monkcharts.a', 2);
      work.forget('monkcharts.bad');
      expect(store.data.get('monkcharts.a')).toBe('2');
      expect(store.data.has('monkcharts.bad')).toBe(false);
      expect(await work.exportWorkspace()).toEqual({ version: 1, entries: { 'monkcharts.a': 2 } });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(0);
    });

    it('never writes over a file that could not be read: it says why and saves in the browser', async () => {
      const reason = 'cannot read workspace.json (bad JSON); fix it or restore workspace.json.bak';
      const { work, backend, store } = await started(
        { workspace: new ApiError('workspace_error', reason), user: {} },
        { 'monkcharts.a': '1' },
      );
      expect(work.mode).toBe('browser');
      expect(work.problem).toBe(reason);
      expect(work.load('monkcharts.a')).toBe(1); // the browser's copy

      work.save('monkcharts.a', 2);
      work.forget('monkcharts.b');
      work.leaving();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(0);
      expect(backend.replaced).toHaveLength(0);
      expect(store.data.get('monkcharts.a')).toBe('2');
      expect(store.data.has('monkcharts-synced')).toBe(false); // nothing was moved in
    });

    it('does the same when the backend is down, and for the settings file on its own', async () => {
      const down = new ApiError('offline', 'The backend is not reachable.');
      const none = await started({ workspace: down, user: down });
      expect(none.work.problem).toBe('The backend is not reachable.');

      const { work, backend } = await started({ workspace: {}, user: new ApiError('workspace_error', 'bad user.json') });
      expect(work.mode).toBe('file');
      expect(work.problem).toBe('bad user.json');
      work.save('monkcharts.user.defaults', { x: 1 });
      work.save('monkcharts.a', 1);
      await vi.advanceTimersByTimeAsync(SAVE_DELAY);
      expect(sent(backend)).toEqual([['workspace', { 'monkcharts.a': 1 }, false]]);
    });
  });

  describe('importing a workspace', () => {
    it('replaces the file and the browser copy, and drops changes still waiting', async () => {
      const { work, backend, store } = await started(
        { workspace: { 'monkcharts.old': 1 }, user: {} },
        { 'monkcharts-synced': '1', 'monkcharts.old': '1', 'monkcharts.user.defaults': '{"x":1}' },
      );
      work.save('monkcharts.old', 2); // waiting when the import starts

      const file = {
        version: 1,
        entries: { 'monkcharts.new': { a: 1 }, 'monkcharts.theme': 'light', 'monkcharts.user.defaults': { x: 9 } },
      };
      await work.importWorkspace(file);
      expect(backend.replaced).toEqual([
        { version: 1, entries: { 'monkcharts.new': { a: 1 }, 'monkcharts.theme': 'light' } },
      ]);
      expect(Object.fromEntries(store.data)).toEqual({
        'monkcharts-synced': '1',
        'monkcharts.user.defaults': '{"x":1}', // the owner's settings stay
        'monkcharts.new': '{"a":1}',
        'monkcharts.theme': 'light',
      });
      work.leaving(); // the caller reloads the page: the old change must not follow the import
      await vi.advanceTimersByTimeAsync(60_000);
      expect(backend.patches).toHaveLength(0);
    });

    it('takes a file exported under the app\'s old name', async () => {
      const { work, backend, store } = await started({ workspace: {} }, { 'monkcharts-synced': '1' });
      await work.importWorkspace({ version: 1, entries: { 'chartdesk.notes': { a: 1 }, 'chartdesk.user.x': 2 } });
      expect(backend.replaced).toEqual([{ version: 1, entries: { 'monkcharts.notes': { a: 1 } } }]);
      expect(store.data.get('monkcharts.notes')).toBe('{"a":1}');
      expect(store.data.has('chartdesk.notes')).toBe(false);
    });

    it('refuses a file that is not a workspace before changing anything', async () => {
      const { work, backend, store } = await started({ workspace: {} }, { 'monkcharts-synced': '1', 'monkcharts.a': '1' });
      await expect(work.importWorkspace({ version: 2, entries: {} })).rejects.toThrow('Not a monkcharts workspace file.');
      expect(backend.replaced).toHaveLength(0);
      expect(store.data.get('monkcharts.a')).toBe('1');
    });
  });
});
