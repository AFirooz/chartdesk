// Fixed range volume profile: a histogram of volume by price over a picked time
// range, with the point of control (POC) and the value area (VAH, VAL) marked.
//
// The drawing stores only the range and options. The profile itself comes from
// the backend, which uses finer bars than the chart shows, and is refetched when
// the range or options change.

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
import { HIT_DISTANCE, indexToTime, timeToIndex, type Tool, type View } from './geometry';
import type { Kind } from './kind';
import { dashFor } from './style';
import { PROFILE_FILLS, type Drawing } from './types';

export type Frvp = Extract<Drawing, { kind: 'frvp' }>;

export const FRVP_DEFAULTS = { rows: 32, valueArea: 0.7 };
const REFETCH_DELAY_MS = 300; // while an edge is being dragged
const WIDEST_ROW = 0.3; // the longest row, as a share of the range's width
const MIN_HISTOGRAM = 60; // px; a narrow range still gets a readable histogram
const LABEL_HEIGHT = 14; // px, with its background
export const MIN_BARS = 2; // the fewest bars a profile covers

/** Indices of the first and last bar in the range (the end is exclusive). Outside the loaded bars they step the timeframe. */
function barRange(drawing: Frvp, bars: Bar[], step: Step): [first: number, last: number] {
  return [timeToIndex(bars, step, drawing.start), timeToIndex(bars, step, drawing.end - 1)];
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
};

interface Entry {
  key: string;
  profile?: VolumeProfile;
  error?: string;
  timer?: number;
}

/** Profiles by drawing id, fetched as needed. Shows the old one while a new one loads. */
export class ProfileCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    /** The symbol on the chart and its trading hours; undefined before the first bars. */
    private readonly target: () => (SymbolRef & { session: Session }) | undefined,
    private readonly onLoad: () => void,
  ) {}

  get(drawing: Frvp): Entry | undefined {
    const target = this.target();
    if (!target) return undefined;
    const { start, end, rows, valueArea } = drawing;
    const key = [symbolKey(target), target.session, start, end, rows, valueArea].join('|');
    let entry = this.entries.get(drawing.id);
    if (entry?.key === key) return entry;

    window.clearTimeout(entry?.timer);
    entry = { key, profile: entry?.profile };
    this.entries.set(drawing.id, entry);
    const current = entry;
    current.timer = window.setTimeout(
      () => {
        fetchVolumeProfile(target, { start, end, rows, valueArea })
          .then((profile) => {
            current.profile = profile;
            current.error = undefined;
          })
          .catch((error: unknown) => {
            current.error = error instanceof ApiError ? error.message : 'Could not load';
          })
          .finally(() => {
            if (this.entries.get(drawing.id) === current) this.onLoad();
          });
      },
      current.profile ? REFETCH_DELAY_MS : 0,
    );
    return entry;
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

/** `bars`: the chart's loaded bars. Picked edges land on them, at least MIN_BARS apart. */
export function createFrvpTool(profiles: ProfileCache, bars: () => Bar[]): Tool<Frvp> {
  /** A picked time as a bar index, on the loaded bars. */
  const pick = (time: number, step: Step): number => {
    const loaded = bars();
    return Math.min(Math.max(timeToIndex(loaded, step, time), 0), loaded.length - 1);
  };
  const startOf = (first: number, step: Step): number => indexToTime(bars(), step, first);
  const endOf = (last: number, step: Step): number => step.add(indexToTime(bars(), step, last), 1);

  /** The box on screen: the time range across, the profile's price range (or the pane) down. */
  const frame = (drawing: Frvp, view: View, profile?: VolumeProfile): Frame | null => {
    const start = view.x(drawing.start);
    const end = view.x(drawing.end);
    if (start === null || end === null) return null;
    // x() is a bar's centre; the range runs from the first bar's left edge. On a
    // coarser timeframe both ends can land on one bar, so keep at least a bar's width.
    const left = start - view.barWidth / 2;
    const right = Math.max(end - view.barWidth / 2, left + view.barWidth);
    const top = profile?.rows.length ? view.y(profile.price_high) : 0;
    const bottom = profile?.rows.length ? view.y(profile.price_low) : view.height;
    return top === null || bottom === null ? null : { left, right, top, bottom };
  };

  const placed = (drawing: Frvp, view: View): Frame | null =>
    frame(drawing, view, drawing.id === 'preview' ? undefined : profiles.get(drawing)?.profile);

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
      const entry = drawing.id === 'preview' ? undefined : profiles.get(drawing);
      const profile = entry?.profile;
      const box = frame(drawing, view, profile);
      if (!box) return;
      const width = box.right - box.left;
      const colors = COLORS;

      const clear = new Set(drawing.clear);
      if (!clear.has('box')) {
        context.fillStyle = colors.box;
        context.fillRect(box.left, box.top, width, box.bottom - box.top);
      }
      context.strokeStyle = colors.edge;
      context.lineWidth = 1;
      for (const x of [box.left, box.right]) {
        context.beginPath();
        context.moveTo(Math.round(x) + 0.5, box.top);
        context.lineTo(Math.round(x) + 0.5, box.bottom);
        context.stroke();
      }

      // Above the box, where the range's own candles are not; below it, or inside
      // at the top, when there is no room. A backdrop keeps it readable over candles.
      const label = (text: string): void => {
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
        context.fillStyle = theme().overlay.text;
        context.fillText(text, box.left + 4, y + LABEL_HEIGHT / 2);
      };
      if (!profile) return label(entry?.error ?? (drawing.id === 'preview' ? '' : 'Loading…'));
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
        context.fillStyle = inValueArea ? colors.valueAreaUp : colors.up;
        context.fillRect(box.left, top, up, height);
        context.fillStyle = inValueArea ? colors.valueAreaDown : colors.down;
        context.fillRect(box.left + up, top, row.down * scale, height);
      }

      const level = (price: number, lineWidth: number, color: string, dash: number[]): void => {
        const y = view.y(price);
        if (y === null) return;
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.setLineDash(dash);
        context.beginPath();
        context.moveTo(box.left, Math.round(y) + 0.5);
        context.lineTo(box.right, Math.round(y) + 0.5);
        context.stroke();
        context.setLineDash([]);
      };
      const poc = profile.rows[profile.poc_row]!;
      const dash = dashFor('dotted', 1);
      level(profile.vah, 1, colors.levels, dash);
      level(profile.val, 1, colors.levels, dash);
      level((poc.price_low + poc.price_high) / 2, 2, colors.poc, []);

      const tags = [profile.timeframe_used + ' bars'];
      if (profile.volume_kind === 'tick') tags.push('tick volume');
      if (entry?.error) tags.push(entry.error);
      label(tags.join(' · '));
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
  tool: (host) =>
    createFrvpTool(new ProfileCache(host.context, host.redraw), () => host.context()?.bars ?? []),
};
