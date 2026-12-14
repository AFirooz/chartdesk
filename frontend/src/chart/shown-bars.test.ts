import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Bar, type BarsKey, type BarsResponse, type Instrument } from '../api/client';
import type { BarsBackend } from './live';
import { ShownBars, type BarsChange } from './shown-bars';

const HOUR = 3600;
/** A 1h bar; `hour` counts hours since 1970, so bars read as 1, 2, 3. */
const bar = (hour: number, close = 1): Bar => ({ time: hour * HOUR, open: 1, high: 2, low: 0, close, volume: 1 });
const bars = (from: number, to: number): Bar[] => Array.from({ length: to - from + 1 }, (_, i) => bar(from + i));
const key = (symbol: string): BarsKey => ({ assetClass: 'crypto', symbol, timeframe: '1h', session: 'regular' });

interface Call {
  symbol: string;
  page: { end?: number; limit?: number };
  answer: (list: Bar[], hasMore?: boolean) => Promise<void>;
  fail: () => Promise<void>;
}
interface Stream {
  symbol: string;
  open: boolean;
  send: (bar: Bar) => void;
  end: () => void;
}

/** Lets everything that waited on an answer run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/**
 * A backend whose answers the test gives by hand, in any order. Like a provider, it
 * answers with its own spelling of the symbol (upper case).
 */
function fakeBackend(): BarsBackend & { calls: Call[]; streams: Stream[] } {
  const calls: Call[] = [];
  const streams: Stream[] = [];
  return {
    calls,
    streams,
    fetch: ({ symbol }, page = {}) =>
      new Promise<BarsResponse>((resolve, reject) => {
        calls.push({
          symbol,
          page,
          answer: (list, hasMore = false) => {
            const instrument = { symbol: symbol.toUpperCase() } as Instrument;
            resolve({ instrument, timeframe: '1h', bars: list, has_more: hasMore });
            return settle();
          },
          fail: () => {
            reject(new ApiError('upstream_error', 'no'));
            return settle();
          },
        });
      }),
    stream: ({ symbol }, onBar, onEnd) => {
      const stream: Stream = {
        symbol,
        open: true,
        send: onBar,
        end: () => onEnd(new ApiError('offline', 'closed')),
      };
      streams.push(stream);
      return () => {
        stream.open = false;
      };
    },
  };
}

function setup(): { backend: ReturnType<typeof fakeBackend>; shown: ShownBars; changes: BarsChange[] } {
  const backend = fakeBackend();
  const shown = new ShownBars(backend);
  const changes: BarsChange[] = [];
  shown.onChange = (change) => changes.push(change);
  return { backend, shown, changes };
}

/** A chart on screen: `symbol` with these bars. */
async function onScreen(
  { backend, shown }: ReturnType<typeof setup>,
  symbol: string,
  list: Bar[],
  hasMore = false,
): Promise<void> {
  const loading = shown.show(key(symbol));
  await backend.calls.at(-1)!.answer(list, hasMore);
  await loading;
}

const hours = (shown: ShownBars): number[] => shown.bars.map((b) => b.time / HOUR);
const kinds = (changes: BarsChange[]): string[] => changes.map((change) => change.kind);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis); // the live feed's timers
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ShownBars: loading a chart', () => {
  it('puts the bars on screen under the provider\'s symbol and opens its stream', async () => {
    const { backend, shown, changes } = setup();
    const loading = shown.show(key('btc'));
    expect(backend.calls[0]!.page).toEqual({ limit: 1000 });
    expect(shown.key).toBeUndefined();

    await backend.calls[0]!.answer(bars(1, 3));
    expect((await loading)?.symbol).toBe('BTC');
    expect(shown.key).toEqual(key('BTC'));
    expect(shown.instrument?.symbol).toBe('BTC');
    expect(hours(shown)).toEqual([1, 2, 3]);
    expect(changes).toEqual([{ kind: 'chart' }]);
    expect(backend.streams.map((s) => s.symbol)).toEqual(['BTC']);
  });

  it('drops the answer of a load that a later one replaced', async () => {
    const { backend, shown, changes } = setup();
    const first = shown.show(key('A'));
    const second = shown.show(key('B'));

    await backend.calls[0]!.answer(bars(1, 3));
    expect(await first).toBeUndefined();
    expect(shown.key).toBeUndefined();

    await backend.calls[1]!.answer(bars(4, 6));
    expect((await second)?.symbol).toBe('B');
    expect(shown.key?.symbol).toBe('B');
    expect(kinds(changes)).toEqual(['chart']);
  });

  it('drops an earlier load\'s answer that arrives after the later one', async () => {
    const { backend, shown } = setup();
    const first = shown.show(key('A'));
    const second = shown.show(key('B'));
    await backend.calls[1]!.answer(bars(4, 6));
    await second;
    await backend.calls[0]!.answer(bars(1, 3));
    expect(await first).toBeUndefined();
    expect(shown.key?.symbol).toBe('B');
    expect(hours(shown)).toEqual([4, 5, 6]);
  });

  it('rejects a failed load and reports nothing when no chart was on screen', async () => {
    const { backend, shown, changes } = setup();
    const loading = shown.show(key('A'));
    const failed = expect(loading).rejects.toBeInstanceOf(ApiError);
    await backend.calls[0]!.fail();
    await failed;
    expect(backend.calls).toHaveLength(1);
    expect(changes).toEqual([]);
  });

  it('keeps the chart on screen, and live, while another one loads and when that load fails', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(1, 3));
    const stream = backend.streams[0]!;

    const loading = shown.show(key('B'));
    const failed = expect(loading).rejects.toBeInstanceOf(ApiError);
    stream.send(bar(3, 9)); // A is still the chart on screen
    expect(shown.key?.symbol).toBe('A');
    expect(shown.bars.at(-1)!.close).toBe(9);
    await backend.calls[1]!.fail();
    await failed;

    expect(shown.key?.symbol).toBe('A');
    expect(stream.open).toBe(true);
    expect(backend.calls).toHaveLength(2); // nothing was missed, so nothing is fetched again
    stream.send(bar(4));
    expect(shown.bars.map((b) => [b.time / HOUR, b.close])).toEqual([[1, 1], [2, 1], [3, 9], [4, 1]]);
    expect(kinds(changes)).toEqual(['chart', 'bar', 'bar']);
  });

  it('loads a chart with the bars it needs; the chart on screen keeps its own number when the load fails', async () => {
    const context = setup();
    const { backend, shown } = context;
    await onScreen(context, 'A', bars(2001, 3000), true);

    const loading = shown.show(key('B'), 1800);
    const failed = expect(loading).rejects.toBeInstanceOf(ApiError);
    expect(backend.calls[1]!.page).toEqual({ limit: 1800 });
    await backend.calls[1]!.fail();
    await failed;
    expect(backend.calls).toHaveLength(2); // no older bars asked for A: it needs 1000

    const next = shown.show(key('C'), 1800);
    await backend.calls[2]!.answer(bars(2001, 3000), true);
    await next;
    shown.setMinBars(1800); // what the layers on C then say
    expect(backend.calls[3]).toMatchObject({ symbol: 'C', page: { end: 2001 * HOUR } });

    void shown.show(key('D'), 9000);
    expect(backend.calls.at(-1)!.page).toEqual({ limit: 5000 }); // the API's limit
  });

  it('does not report the failure of a load that a later one replaced', async () => {
    const { backend, shown } = setup();
    const first = shown.show(key('A'));
    const second = shown.show(key('B'));
    await backend.calls[0]!.fail();
    expect(await first).toBeUndefined();
    await backend.calls[1]!.answer(bars(1, 3));
    expect((await second)?.symbol).toBe('B');
    expect(backend.calls).toHaveLength(2);
  });
});

describe('ShownBars: live updates', () => {
  it('reports each live bar: the last one changed, a new one, a past one', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(1, 3));
    const stream = backend.streams[0]!;
    changes.length = 0;

    stream.send(bar(3, 5));
    stream.send(bar(4));
    stream.send(bar(2, 7));
    stream.send(bar(0)); // older than the chart: ignored
    expect(shown.bars.map((b) => [b.time / HOUR, b.close])).toEqual([[1, 1], [2, 7], [3, 5], [4, 1]]);
    expect(changes).toEqual([
      { kind: 'bar', bar: bar(3, 5), past: false },
      { kind: 'bar', bar: bar(4), past: false },
      { kind: 'bar', bar: bar(2, 7), past: true },
    ]);
  });

  it('closes the stream of the chart that left and drops its late bars', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(1, 3));
    await onScreen(context, 'B', bars(1, 3));
    expect(backend.streams.map((s) => [s.symbol, s.open])).toEqual([['A', false], ['B', true]]);
    changes.length = 0;
    backend.streams[0]!.send(bar(4));
    expect(hours(shown)).toEqual([1, 2, 3]);
    expect(changes).toEqual([]);
  });

  it('polls for the bars since the last one when the stream ends, and stops when the chart leaves', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    const modes: string[] = [];
    shown.onLive = (mode) => modes.push(mode);
    await onScreen(context, 'A', bars(1, 3));
    changes.length = 0;
    vi.setSystemTime(3.5 * HOUR * 1000);

    backend.streams[0]!.end();
    expect(modes).toEqual(['connecting', 'polling']);
    expect(backend.calls[1]).toMatchObject({ symbol: 'A', page: { limit: 3 } });
    await backend.calls[1]!.answer([bar(2, 8), bar(3, 5), bar(4)]);
    expect(shown.bars.map((b) => [b.time / HOUR, b.close])).toEqual([[1, 1], [2, 1], [3, 5], [4, 1]]);
    expect(kinds(changes)).toEqual(['bar', 'bar']);

    await vi.advanceTimersByTimeAsync(5000);
    expect(backend.calls).toHaveLength(3); // the next poll

    await onScreen(context, 'B', bars(1, 3));
    const asked = backend.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(backend.calls).toHaveLength(asked);
  });
});

describe('ShownBars: older bars', () => {
  it('adds the page before the oldest bar, one request at a time, until history ends', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(10, 12), true);
    changes.length = 0;

    const older = shown.older();
    void shown.older(); // one is on its way
    expect(backend.calls).toHaveLength(2);
    expect(backend.calls[1]).toMatchObject({ symbol: 'A', page: { end: 10 * HOUR } });
    await backend.calls[1]!.answer(bars(7, 9));
    await older;
    expect(hours(shown)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(changes).toEqual([{ kind: 'bars' }]);

    await shown.older(); // history ended with that page
    expect(backend.calls).toHaveLength(2);
  });

  it('keeps asking for older pages until the wanted number of bars is loaded', async () => {
    const context = setup();
    const { backend, shown } = context;
    await onScreen(context, 'A', bars(2001, 3000), true);

    shown.setMinBars(1500);
    expect(backend.calls[1]!.page).toEqual({ end: 2001 * HOUR });
    await backend.calls[1]!.answer(bars(1701, 2000), true);
    expect(backend.calls[2]!.page).toEqual({ end: 1701 * HOUR });
    await backend.calls[2]!.answer(bars(1401, 1700), true);
    expect(shown.bars).toHaveLength(1600);
    expect(backend.calls).toHaveLength(3);

    void shown.show(key('B')); // the first load asks for that many at once
    expect(backend.calls[3]!.page).toEqual({ limit: 1500 });
    shown.setMinBars(9000);
    void shown.show(key('C'));
    expect(backend.calls.at(-1)!.page).toEqual({ limit: 5000 }); // the API's limit
  });

  it('never adds the older bars of a chart that left, and the next chart asks for its own', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(10, 12), true);
    void shown.older();
    const forA = backend.calls[1]!;

    await onScreen(context, 'B', bars(20, 22), true);
    changes.length = 0;
    void shown.older(); // B's own page, while A's is still on its way
    expect(backend.calls.at(-1)).toMatchObject({ symbol: 'B', page: { end: 20 * HOUR } });

    await forA.answer(bars(7, 9));
    expect(hours(shown)).toEqual([20, 21, 22]);
    expect(changes).toEqual([]);

    await backend.calls.at(-1)!.answer(bars(17, 19));
    expect(hours(shown)).toEqual([17, 18, 19, 20, 21, 22]);
  });

  it('adds an older page that arrives while another chart loads', async () => {
    const context = setup();
    const { backend, shown, changes } = context;
    await onScreen(context, 'A', bars(10, 12), true);
    void shown.older();
    changes.length = 0;

    void shown.show(key('B'));
    await backend.calls[1]!.answer(bars(7, 9));
    expect(hours(shown)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(changes).toEqual([{ kind: 'bars' }]);
  });

  it('adds only bars before the first one when fresh bars reached further back meanwhile', async () => {
    const context = setup();
    const { backend, shown } = context;
    shown.keep([key('A')]);
    await backend.calls[0]!.answer(bars(10, 12), true); // fetched ahead
    await shown.show(key('A')); // kept: on screen at once, the newest bars asked for
    const fresh = backend.calls[1]!;
    void shown.older();
    const older = backend.calls[2]!;

    await fresh.answer(bars(8, 13), true);
    await older.answer(bars(6, 9), true);
    expect(hours(shown)).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
  });
});

describe('ShownBars: bars kept for the list', () => {
  it('fetches listed symbols ahead, but not the chart on screen', async () => {
    const context = setup();
    const { backend, shown } = context;
    await onScreen(context, 'A', bars(1, 3));
    shown.keep([key('A'), key('B')]);
    expect(backend.calls.slice(1).map((call) => [call.symbol, call.page])).toEqual([['B', { limit: 1000 }]]);
  });

  it('puts kept bars on screen at once, then merges the newest bars in', async () => {
    const { backend, shown, changes } = setup();
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3), true);

    const loading = shown.show(key('B'), 1500);
    expect(hours(shown)).toEqual([1, 2, 3]); // before any answer
    expect((await loading)?.symbol).toBe('B');
    expect(backend.calls[1]).toMatchObject({ symbol: 'B', page: { limit: 1500 } });

    await backend.calls[1]!.answer([bar(3, 9), bar(4)]);
    expect(shown.bars.map((b) => [b.time / HOUR, b.close])).toEqual([[1, 1], [2, 1], [3, 9], [4, 1]]);
    expect(kinds(changes)).toEqual(['chart', 'bars']);
    void shown.older(); // the kept bars' older history is still there to ask for
    expect(backend.calls[2]!.page).toEqual({ end: 1 * HOUR });
  });

  it('drops the kept bars when the newest ones do not reach them', async () => {
    const { backend, shown } = setup();
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3), true);
    await shown.show(key('B'));
    await backend.calls[1]!.answer(bars(10, 12), false);
    expect(hours(shown)).toEqual([10, 11, 12]);
    await shown.older(); // the fresh answer said there is nothing older
    expect(backend.calls).toHaveLength(2);
  });

  it('keeps a listed chart\'s live and older bars when it leaves the screen', async () => {
    const context = setup();
    const { backend, shown } = context;
    shown.keep([key('A')]);
    await backend.calls[0]!.answer(bars(10, 12), true);
    await shown.show(key('A'));
    await backend.calls[1]!.answer(bars(10, 12), true);
    backend.streams[0]!.send(bar(13));
    void shown.older();
    await backend.calls[2]!.answer(bars(7, 9));

    await onScreen(context, 'B', bars(1, 3));
    await shown.show(key('A'));
    expect(hours(shown)).toEqual([7, 8, 9, 10, 11, 12, 13]);
  });

  it('drops the newest bars of a kept chart that left before they arrived', async () => {
    const { backend, shown, changes } = setup();
    shown.keep([key('A'), key('B')]);
    await backend.calls[0]!.answer(bars(1, 3));
    await backend.calls[1]!.answer(bars(21, 23));

    await shown.show(key('A'));
    const freshA = backend.calls[2]!;
    await shown.show(key('B'));
    changes.length = 0;
    await freshA.answer(bars(1, 5));
    expect(hours(shown)).toEqual([21, 22, 23]);
    expect(changes).toEqual([]);
  });

  it('says so when the newest bars cannot be fetched, tries again every 5 s, and says when it worked', async () => {
    const { backend, shown, changes } = setup();
    const stale: unknown[] = [];
    shown.onStale = (error) => stale.push(error);
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3));
    await shown.show(key('B'));

    await backend.calls[1]!.fail();
    expect(stale).toHaveLength(1);
    expect(stale[0]).toBeInstanceOf(ApiError);
    expect(hours(shown)).toEqual([1, 2, 3]); // the kept bars stay

    await vi.advanceTimersByTimeAsync(4999);
    expect(backend.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(backend.calls[2]).toMatchObject({ symbol: 'B', page: { limit: 1000 } });
    await backend.calls[2]!.fail();
    expect(stale).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(5000);
    await backend.calls[3]!.answer(bars(3, 5));
    expect(hours(shown)).toEqual([1, 2, 3, 4, 5]);
    expect(stale).toEqual([expect.any(ApiError), expect.any(ApiError), undefined]);
    expect(kinds(changes)).toEqual(['chart', 'bars']);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(backend.calls).toHaveLength(4); // nothing more to try
  });

  it('stops trying for the newest bars of a chart that left', async () => {
    const context = setup();
    const { backend, shown } = context;
    const stale: unknown[] = [];
    shown.onStale = (error) => stale.push(error);
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3));
    await shown.show(key('B'));
    await backend.calls[1]!.fail();

    await onScreen(context, 'A', bars(1, 3));
    const asked = backend.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(backend.calls).toHaveLength(asked);
    expect(stale).toHaveLength(1);
  });

  it('says nothing when the newest bars arrive at the first try', async () => {
    const { backend, shown } = setup();
    const stale: unknown[] = [];
    shown.onStale = (error) => stale.push(error);
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3));
    await shown.show(key('B'));
    await backend.calls[1]!.answer(bars(3, 4));
    expect(stale).toEqual([]);
  });

  it('a kept chart takes over from a load under way', async () => {
    const { backend, shown } = setup();
    shown.keep([key('B')]);
    await backend.calls[0]!.answer(bars(1, 3));

    const first = shown.show(key('A'));
    await shown.show(key('B'));
    await backend.calls[1]!.answer(bars(31, 33));
    expect(await first).toBeUndefined();
    expect(shown.key?.symbol).toBe('B');
    backend.streams[0]!.send(bar(4)); // not held back by the load that was replaced
    expect(hours(shown)).toEqual([1, 2, 3, 4]);
  });
});
