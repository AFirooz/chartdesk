// The time left until the current bar closes, shown under the last-price label on
// the price axis (toggled from the corner under the axis).
//
// When a bar closes: the next bar's open for crypto and intraday bars. Daily and
// longer stock and FX bars are stamped 00:00 UTC on their date, so they close at the
// session's end in New York instead: 20:00 for stocks (after-hours trading included,
// as in the bars), 17:00 for FX (the FX day). A week closes on Friday, a month on its
// last weekday (holidays are not known). With extended hours hidden, an intraday
// stock bar also ends at 16:00 New York, the regular close (the last 1h bar of the day
// is a half hour). Nothing shows once that time has passed.

import type {
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  ISeriesApi,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { AssetClass, Session, Timeframe } from '../api/client';
import { stepOf } from './step';

const NEW_YORK = 'America/New_York';
const SESSION_END: Partial<Record<AssetClass, number>> = { equity: 20, fx: 17 }; // New York hour
const REGULAR_CLOSE = 16; // New York hour, stocks; the backend's CLOSE in services/session.py
const DAY = 86_400;
// The library's axis label height at the chart's 11 px font: the font plus 2.5/12 of it above and below.
const LABEL_HEIGHT = 11 * (1 + 5 / 12);

const newYorkParts = new Intl.DateTimeFormat('en-US', {
  timeZone: NEW_YORK,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
});

/** New York's offset from UTC at an instant, in seconds (-14,400 in summer). */
function newYorkOffset(time: number): number {
  const parts = Object.fromEntries(
    newYorkParts.formatToParts(new Date(time * 1000)).map((part) => [part.type, Number(part.value)]),
  );
  const wall = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!) / 1000;
  return wall - Math.floor(time / 60) * 60;
}

/** A New York wall-clock time on a UTC date (`date` is that date's 00:00 UTC), as UTC seconds. */
export function newYorkTime(date: number, hour: number): number {
  const wall = date + hour * 3600;
  const first = wall - newYorkOffset(wall);
  return wall - newYorkOffset(first);
}

/** The last Monday-to-Friday date of the month that `date` is in, at 00:00 UTC. */
function lastWeekday(date: number): number {
  const day = new Date(date * 1000);
  let last = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0) / 1000;
  while ([0, 6].includes(new Date(last * 1000).getUTCDay())) last -= DAY;
  return last;
}

/** When the bar that opens at `time` closes, in UTC seconds. */
export function closeTime(
  assetClass: AssetClass,
  timeframe: Timeframe,
  time: number,
  session: Session = 'extended',
): number {
  const hour = SESSION_END[assetClass];
  const long = timeframe === '1d' || timeframe === '1w' || timeframe === '1mo';
  if (!long && assetClass === 'equity' && session === 'regular') {
    return Math.min(stepOf(timeframe).add(time, 1), newYorkTime(time - (time % DAY), REGULAR_CLOSE));
  }
  if (hour === undefined || !long) return stepOf(timeframe).add(time, 1);
  if (timeframe === '1d') return newYorkTime(time, hour);
  if (timeframe === '1w') return newYorkTime(time + 4 * DAY, hour); // Monday's bar ends on Friday
  return newYorkTime(lastWeekday(time), hour);
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** "45:07", "03:45:07", or "2d 03h" for a day or more. */
export function formatCountdown(seconds: number): string {
  const left = Math.max(0, Math.floor(seconds));
  const days = Math.floor(left / DAY);
  const hours = Math.floor((left % DAY) / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  if (days > 0) return `${days}d ${pad(hours)}h`;
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(left % 60)}`;
  return `${pad(minutes)}:${pad(left % 60)}`;
}

/**
 * Black or white text for an axis label, by the library's own rule (its weights and
 * threshold), so this label's text matches the last-price label right above it.
 * Not `textOn` in theme.ts, which is the app's rule for its own controls.
 */
function axisLabelText(background: string): string {
  const value = Number.parseInt(background.slice(1, 7), 16);
  const luma = 0.199 * ((value >> 16) & 255) + 0.687 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return luma > 160 ? '#000000' : '#ffffff';
}

export interface CountdownBar {
  price: number; // where the last-price label is
  close: number; // UTC seconds
  color: string; // the last-price label's background, #rrggbb
}

/** A second label right under the last-price label, ticking every second. */
export class CountdownLabel implements ISeriesPrimitive<Time> {
  private series?: ISeriesApi<SeriesType>;
  private timer = 0;
  private readonly views: readonly ISeriesPrimitiveAxisView[];

  constructor(bar: () => CountdownBar | undefined) {
    const left = (): number | undefined => {
      const current = bar();
      return current && current.close - Date.now() / 1000;
    };
    this.views = [
      {
        coordinate: () => {
          const current = bar();
          const y = current && this.series?.priceToCoordinate(current.price);
          return y === undefined || y === null ? -100 : y + LABEL_HEIGHT;
        },
        text: () => formatCountdown(left() ?? 0),
        textColor: () => axisLabelText(bar()?.color ?? '#000000'),
        backColor: () => bar()?.color ?? '#000000',
        visible: () => (left() ?? 0) > 0,
        tickVisible: () => false,
      },
    ];
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.series = series;
    this.timer = window.setInterval(requestUpdate, 1000);
  }

  detached(): void {
    window.clearInterval(this.timer);
    this.series = undefined;
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return this.views;
  }
}
