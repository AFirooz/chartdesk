// Fixed range volume profile: a histogram of volume by price over a picked time
// range, with the point of control (POC) and the value area (VAH, VAL) marked.
//
// The drawing stores only the range and options. The profile itself comes from
// the backend, which uses finer bars than the chart shows, and is refetched when
// the range or options change, every minute while its bars are not settled (the
// current bar is in the range), and after a pause when a fetch failed.

import {
  ApiError,
  fetchVolumeProfile,
  symbolKey,
  type Bar,
  type Session,
  type SymbolRef,
  type VolumeProfile,
} from '../api/client';
import type { Step } from '../chart/step';
import { theme } from '../theme';
import {
  HIT_DISTANCE,
  PREVIEW_ID,
  indexToTime,
  startIndex,
  timeToIndex,
  type Tool,
  type View,
} from './geometry';
import type { Kind } from './kind';
import { crisp, dashFor } from './style';
import { PROFILE_FILLS, type Frvp } from './types';

const FRVP_DEFAULTS = { rows: 32, valueArea: 0.7 };
const REFETCH_DELAY_MS = 300; // while an edge is being dragged
const RETRY_MS = 15_000; // after a failed fetch
const REFRESH_MS = 60_000; // while the range holds bars that are not settled
/** Errors a retry cannot cure: the owner has to change something first. */
const LASTING = ['not_configured', 'auth_required', 'unknown_symbol'];
const WIDEST_ROW = 0.3; // the longest row, as a share of the range's width
const MIN_HISTOGRAM = 60; // px; a narrow range still gets a readable histogram
const LABEL_HEIGHT = 14; // px, with its background
const MIN_BARS = 2; // the fewest bars a profile covers

/**
 * Indices of the first and last bar in the range (the end is exclusive). Outside the
 * loaded bars they step the timeframe. Next to a closed market the range still starts
 * and ends on its own bars: a start inside the closure is the first bar after it, an
 * end inside it the last bar before it.
 */
function barRange(drawing: Frvp, bars: Bar[], step: Step): [first: number, last: number] {
  return [startIndex(bars, step, drawing.start), timeToIndex(bars, step, drawing.end - 1)];
}

/**
 * Bars to move a whole profile by, cut short so it stays on the loaded bars. A
 * profile that already reaches past them may stay there, but not move further out.
 */
export function pinShift(drawing: Frvp, bars: Bar[], step: Step, shift: number): number {
  const [first, last] = barRange(drawing, bars, step);
  if (shift > 0) return Math.min(shift, Math.max(0, bars.length - 1 - last));
  if (shift < 0) return Math.max(shift, Math.min(0, -first));
  return shift;
}

/** Width of the longest row: 30% of the range, but never under 60 px. */
export function histogramWidth(rangeWidth: number): number {
  return Math.max(rangeWidth * WIDEST_ROW, MIN_HISTOGRAM);
}

/** The owner's TradingView profile colours. The same in every theme. */
const COLORS = {
  valueAreaUp: 'rgba(41, 98, 255, 0.7)',
  valueAreaDown: 'rgba(251, 192, 45, 0.7)',
  up: 'rgba(41, 98, 255, 0.16)',
  down: 'rgba(120, 123, 134, 0.16)',
  box: 'rgba(120, 123, 134, 0.04)',
  edge: '#3a3e4a',
  levels: '#787b86', // VAH and VAL, dotted
  poc: '#f23645',
  error: '#f23645', // the page's --error
};

interface Entry {
  key: string;
  profile?: VolumeProfile;
  error?: string;
  timer?: number;
  /** When to fetch again, if the profile is still drawn then: set after a failed fetch,
   * and after a profile whose bars are not settled. */
  againAt?: number;
}

/**
 * Profiles by drawing id, fetched as needed. Shows the old one while a new one loads.
 * For as long as the profile is drawn, a failed fetch is tried again every RETRY_MS, and
 * a profile whose bars are not settled is fetched again every REFRESH_MS, so it follows
 * the candles under it.
 */
export class ProfileCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    /** The symbol on the chart and its trading hours; undefined before the first bars. */
    private readonly target: () => (SymbolRef & { session: Session }) | undefined,
    /** Something changed: draw again. */
    private readonly onLoad: () => void,
    private readonly fetch = fetchVolumeProfile,
  ) {}

  get(drawing: Frvp): Entry | undefined {
    const target = this.target();
    if (!target) return undefined;
    const { start, end, rows, valueArea } = drawing;
    const key = [symbolKey(target), target.session, start, end, rows, valueArea].join('|');
    let entry = this.entries.get(drawing.id);
    const again = entry?.againAt !== undefined && Date.now() >= entry.againAt;
    if (entry?.key === key && !again) return entry;

    window.clearTimeout(entry?.timer);
    // The message stays up through a retry, so it does not flicker to "Loading…".
    entry = { key, profile: entry?.profile, error: again ? entry?.error : undefined };
    this.entries.set(drawing.id, entry);
    const current = entry;
    current.timer = window.setTimeout(
      () => {
        this.fetch(target, { start, end, rows, valueArea })
          .then((profile) => {
            current.profile = profile;
            current.error = undefined;
            if (!profile.settled) this.again(current, REFRESH_MS);
          })
          .catch((error: unknown) => {
            current.error = error instanceof ApiError ? error.message : 'Could not load';
            if (error instanceof ApiError && LASTING.includes(error.code)) return;
            this.again(current, RETRY_MS);
          })
          .finally(() => {
            if (this.entries.get(drawing.id) === current) this.onLoad();
          });
      },
      current.profile && !again ? REFETCH_DELAY_MS : 0,
    );
    return entry;
  }

  /**
   * Fetch this entry again in `ms`. The redraw then asks for the profile, which fetches
   * it; a profile no longer drawn (deleted, hidden) is not asked for, so this ends.
   */
  private again(entry: Entry, ms: number): void {
    entry.againAt = Date.now() + ms;
    entry.timer = window.setTimeout(this.onLoad, ms);
  }

  /** Forget everything, e.g. when the symbol changes. */
  clear(): void {
    for (const entry of this.entries.values()) window.clearTimeout(entry.timer);
    this.entries.clear();
  }
}

interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * `chart`: the chart's loaded bars and its timeframe's step; undefined before the first
 * bars. Picked edges land on the loaded bars, at least MIN_BARS apart.
 */
export function createFrvpTool(
  profiles: ProfileCache,
  chart: () => { bars: Bar[]; step: Step } | undefined,
): Tool<Frvp> {
  const bars = (): Bar[] => chart()?.bars ?? [];
  /** A picked time as a bar index, on the loaded bars. */
  const pick = (time: number, step: Step): number => {
    const loaded = bars();
    return Math.min(Math.max(timeToIndex(loaded, step, time), 0), loaded.length - 1);
  };
  const startOf = (first: number, step: Step): number => indexToTime(bars(), step, first);
  const endOf = (last: number, step: Step): number => step.add(indexToTime(bars(), step, last), 1);

  /** The box on screen: the time range across, the profile's price range (or the pane) down. */
  const frame = (drawing: Frvp, view: View, profile?: VolumeProfile): Frame | null => {
    const shown = chart();
    if (!shown) return null;
    // By bar, not by time: the exclusive end, or a start made on a finer timeframe,
    // can fall in a closed market, where a time is placed on the bar before the closure.
    const [first, last] = barRange(drawing, shown.bars, shown.step);
    const start = view.x(indexToTime(shown.bars, shown.step, first));
    const end = view.x(indexToTime(shown.bars, shown.step, last));
    if (start === null || end === null) return null;
    // x() is a bar's centre; the range runs from the first bar's left edge to the last
    // bar's right edge. A range with no bar of its own here still gets a bar's width.
    const left = start - view.barWidth / 2;
    const right = Math.max(end + view.barWidth / 2, left + view.barWidth);
    const top = profile?.rows.length ? view.y(profile.price_high) : 0;
    const bottom = profile?.rows.length ? view.y(profile.price_low) : view.height;
    return top === null || bottom === null ? null : { left, right, top, bottom };
  };

  /** The profile to draw; none for the one being placed, which is not fetched. */
  const entryOf = (drawing: Frvp): ReturnType<ProfileCache['get']> =>
    drawing.id === PREVIEW_ID ? undefined : profiles.get(drawing);

  const placed = (drawing: Frvp, view: View): Frame | null =>
    frame(drawing, view, entryOf(drawing)?.profile);

  return {
    clicks: 2,
    reset: () => profiles.clear(),
    create: (id, [a, b], step) => {
      const count = bars().length;
      let first = Math.min(pick(a!.time, step), pick(b!.time, step));
      let last = Math.max(pick(a!.time, step), pick(b!.time, step));
      if (last - first + 1 < MIN_BARS) {
        // Too few bars: reach to the right, or to the left from the last bar.
        last = Math.min(first + MIN_BARS - 1, count - 1);
        first = Math.max(last - MIN_BARS + 1, 0);
      }
      // The end is exclusive: just past the last bar in the range.
      return { id, kind: 'frvp', start: startOf(first, step), end: endOf(last, step), ...FRVP_DEFAULTS };
    },
    // Left edge, right edge.
    handles: (drawing, view) => {
      const box = placed(drawing, view);
      if (!box) return [];
      const y = (Math.max(box.top, 0) + Math.min(box.bottom, view.height)) / 2;
      return [
        { x: box.left, y },
        { x: box.right, y },
      ];
    },
    // The edge moves to a loaded bar and keeps MIN_BARS from the other, which stays exactly as it was.
    moveHandle: (drawing, handle, to, step) => {
      const [first, last] = barRange(drawing, bars(), step);
      return handle === 0
        ? { ...drawing, start: startOf(Math.min(pick(to.time, step), last - MIN_BARS + 1), step) }
        : { ...drawing, end: endOf(Math.max(pick(to.time, step), first + MIN_BARS - 1), step) };
    },
    // The two edges and the histogram, not the whole box, so the chart can
    // still be panned by dragging inside a wide profile.
    hit: (drawing, view, at) => {
      const box = placed(drawing, view);
      if (!box || at.y < box.top - HIT_DISTANCE || at.y > box.bottom + HIT_DISTANCE) return false;
      const nearEdge = (x: number): boolean => Math.abs(at.x - x) <= HIT_DISTANCE;
      // With both kinds of rows transparent only the edges can be clicked.
      const rowsShown = !(drawing.clear?.includes('outside') && drawing.clear.includes('valueArea'));
      const inHistogram =
        rowsShown && at.x >= box.left && at.x <= box.left + histogramWidth(box.right - box.left);
      return nearEdge(box.left) || nearEdge(box.right) || inHistogram;
    },
    draw: (context, drawing, view) => {
      const entry = entryOf(drawing);
      const profile = entry?.profile;
      const box = frame(drawing, view, profile);
      if (!box) return;
      const width = box.right - box.left;

      const clear = new Set(drawing.clear);
      if (!clear.has('box')) {
        context.fillStyle = COLORS.box;
        context.fillRect(box.left, box.top, width, box.bottom - box.top);
      }
      context.strokeStyle = COLORS.edge;
      context.lineWidth = 1;
      for (const x of [box.left, box.right]) {
        context.beginPath();
        context.moveTo(crisp(x, 1), box.top);
        context.lineTo(crisp(x, 1), box.bottom);
        context.stroke();
      }

      // Above the box, where the range's own candles are not; below it, or inside
      // at the top, when there is no room. A backdrop keeps it readable over candles.
      const label = (text: string, failed = false): void => {
        if (!text) return;
        context.font = '10px sans-serif';
        context.textBaseline = 'middle';
        const textWidth = context.measureText(text).width;
        let y: number;
        if (box.top >= LABEL_HEIGHT + 2) y = box.top - LABEL_HEIGHT - 2;
        else if (box.bottom + LABEL_HEIGHT + 2 <= view.height) y = box.bottom + 2;
        else y = Math.max(box.top, 0) + 2;
        context.fillStyle = theme().overlay.background;
        context.fillRect(box.left, y, textWidth + 8, LABEL_HEIGHT);
        context.fillStyle = failed ? COLORS.error : theme().overlay.text;
        context.fillText(text, box.left + 4, y + LABEL_HEIGHT / 2);
      };
      if (!profile) {
        if (entry?.error) return label(`Volume profile failed: ${entry.error}`, true);
        return label(drawing.id === PREVIEW_ID ? '' : 'Loading…');
      }
      if (profile.rows.length === 0 || profile.poc_row === null) return label('No data in range');

      const largest = Math.max(...profile.rows.map((row) => row.up + row.down));
      const scale = largest > 0 ? histogramWidth(width) / largest : 0;
      const hairline = profile.row_height * 1e-6;
      for (const row of profile.rows) {
        // Through the price scale, so rows stay correct on the log scale.
        const top = view.y(row.price_high);
        const bottom = view.y(row.price_low);
        if (top === null || bottom === null) continue;
        const height = Math.max(bottom - top - 1, 1);
        const inValueArea =
          row.price_low >= profile.val - hairline && row.price_high <= profile.vah + hairline;
        if (clear.has(inValueArea ? 'valueArea' : 'outside')) continue;
        const up = row.up * scale;
        context.fillStyle = inValueArea ? COLORS.valueAreaUp : COLORS.up;
        context.fillRect(box.left, top, up, height);
        context.fillStyle = inValueArea ? COLORS.valueAreaDown : COLORS.down;
        context.fillRect(box.left + up, top, row.down * scale, height);
      }

      const level = (price: number, lineWidth: number, color: string, dash: number[]): void => {
        const y = view.y(price);
        if (y === null) return;
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.setLineDash(dash);
        context.beginPath();
        context.moveTo(box.left, crisp(y, lineWidth));
        context.lineTo(box.right, crisp(y, lineWidth));
        context.stroke();
        context.setLineDash([]);
      };
      const poc = profile.rows[profile.poc_row]!;
      const dash = dashFor('dotted', 1);
      level(profile.vah, 1, COLORS.levels, dash);
      level(profile.val, 1, COLORS.levels, dash);
      level((poc.price_low + poc.price_high) / 2, 2, COLORS.poc, []);

      const tags = [profile.timeframe_used + ' bars'];
      if (profile.volume_kind === 'tick') tags.push('tick volume');
      // The profile drawn is the last one that loaded.
      if (entry?.error) tags.push(`Volume profile not updated: ${entry.error}`);
      label(tags.join(' · '), entry?.error !== undefined);
    },
  };
}

const isoDate = (time: number): string => new Date(time * 1000).toISOString().slice(0, 10);

export const frvpKind: Kind<Frvp> = {
  name: 'Volume profile (fixed range)',
  settings: ['rows', 'valueArea', 'clear', 'dates'],
  builtIn: FRVP_DEFAULTS,
  optional: ['dates', 'clear'],
  wellFormed: (item) =>
    Number.isFinite(item.start) &&
    Number.isFinite(item.end) &&
    item.end > item.start &&
    Number.isInteger(item.rows) &&
    item.rows >= 1 &&
    item.valueArea > 0 &&
    item.valueArea <= 1,
  options: (item) => {
    const kept: Partial<Frvp> = {};
    if (item.dates === true) kept.dates = true;
    if (Array.isArray(item.clear)) {
      const clear = PROFILE_FILLS.filter((fill) => item.clear!.includes(fill));
      if (clear.length > 0) kept.clear = clear;
    }
    return kept;
  },
  // Sideways only. The end is exclusive: move the last bar in the range, then step past
  // it, so a range ending before a market closure still ends after its last bar.
  move: (drawing, shift, step) =>
    shift.inTime
      ? {
          ...drawing,
          start: shift.time(drawing.start),
          end: step.add(shift.time(step.add(drawing.end, -1)), 1),
        }
      : drawing,
  limitShift: pinShift, // a volume profile stays on the loaded bars
  describe: (drawing) => `${isoDate(drawing.start)} to ${isoDate(drawing.end - 1)}`,
  // The first and last bar, when the owner asked for the dates.
  timeLabels: (drawing, step) => (drawing.dates ? [drawing.start, step.add(drawing.end, -1)] : []),
  tool: (host) => createFrvpTool(new ProfileCache(host.context, host.redraw), host.context),
};
