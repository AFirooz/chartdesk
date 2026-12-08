// Display-only time formatting. Bars carry UTC epoch seconds everywhere else.
//
// Clock times are shown in the browser's zone. Dates on the time axis are UTC dates:
// the library places its day, month and year marks on UTC boundaries, so a local
// date there would read "Nov" on the mark where December starts. Daily and weekly
// bars are labelled with their UTC date for the same reason.

export type TickKind = 'year' | 'month' | 'day' | 'time';

const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(time: number, timeZone: string | undefined): Record<string, string> {
  const key = timeZone ?? '';
  let format = formatters.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(key, format);
  }
  const out: Record<string, string> = {};
  for (const part of format.formatToParts(new Date(time * 1000))) out[part.type] = part.value;
  return out;
}

/**
 * A time-axis label. The result depends only on `time` and `kind`, never on the
 * timeframe: the library caches these labels across data changes.
 * `timeZone` defaults to the browser's; tests pass one.
 */
export function formatTick(time: number, kind: TickKind, timeZone?: string): string {
  if (kind === 'time') {
    const p = parts(time, timeZone);
    return `${p.hour}:${p.minute}`;
  }
  const p = parts(time, 'UTC');
  if (kind === 'year') return p.year!;
  if (kind === 'month') return p.month!;
  return p.day!;
}

/**
 * The crosshair label: "Mon 7 Dec 2026 16:00" in local time, or the UTC date
 * "Mon 7 Dec 2026" when `dateOnly` (1d and 1w bars).
 */
export function formatCrosshair(time: number, dateOnly: boolean, timeZone?: string): string {
  const p = parts(time, dateOnly ? 'UTC' : timeZone);
  const date = `${p.weekday} ${p.day} ${p.month} ${p.year}`;
  return dateOnly ? date : `${date} ${p.hour}:${p.minute}`;
}
