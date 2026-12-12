// Indicator scripts (PLAN.md F10). A script declares its inputs and lines and
// computes them, in one function:
//
//   export const sma = script({ type: 'sma', name: 'Simple Moving Average (SMA)', short: 'SMA' }, (s) => {
//     const length = s.input.int('length', 'Length', 20);
//     const source = s.input.source('source', 'Source', 'close');
//     s.plot('sma', 'SMA', s.run(new SMA(length), source), BLUE);
//   });
//
// An indicator that is not on the price scale calls `s.pane()` and draws in its own
// pane under the chart; `s.level(70)` adds a guide there and `s.histogram` draws
// columns (`s.histogramBySign`: green above zero, red below, as MACD's). `s.apply`
// runs a library indicator over another one's values (a signal line), and `s.when`
// splits values so each part gets its own colour.
//
// The app runs a script once with the defaults to learn its inputs and lines, and
// builds an `IndicatorDef` from that; the settings dialog, the legend and storage
// work from the def. A script must declare the same inputs and
// lines whatever the input values (no `if` around `input` or `plot`); a test checks it.
//
// `s.run` is the only code between the bars and the trading-signals library: it
// feeds each bar in the shape the indicator asks for (`inputShape`), keeps each
// result on its bar, and leaves results out until the indicator is stable. Every
// change recomputes from the first loaded bar; no state is kept between runs.

import type { Bar } from '../api/client';
import type { Step } from '../chart/step';
import {
  line,
  sourceValue,
  type IndicatorDef,
  type InputDef,
  type Inputs,
  type LineDef,
  type LineWidth,
  type PaneDef,
  type Point,
  type Source,
  type ValueFormat,
} from './common';

/** The colours most scripts use: a single line, up and down, a second (signal) line. */
export const BLUE = '#2962ff';
export const GREEN = '#26a69a';
export const RED = '#ef5350';
export const ORANGE = '#ff6d00';

/** A length in bars, unless the script gives its own range. */
const LENGTH = { min: 1, max: 2000 };

/** One value per bar, by bar index; indices past the last bar are bars to come. */
export type Values<R = number> = (R | null)[];

/** What `s.run` needs from a library indicator. */
export interface LibraryIndicator<R> {
  readonly inputShape: string;
  readonly isStable: boolean;
  add(input: never): R | null;
  getRequiredInputs(): number;
}

export interface ScriptApi {
  readonly input: {
    /** `range`: 1 to 2000 when left out, which suits a length in bars. */
    int(key: string, label: string, value: number, range?: { min: number; max: number }): number;
    float(
      key: string,
      label: string,
      value: number,
      range: { min: number; max: number; step: number },
    ): number;
    source(key: string, label: string, value: Source): Source;
  };
  /** The loaded bars, oldest first. Empty while the app learns the script's shape. */
  readonly bars: readonly Bar[];
  /** Feed every bar to a fresh library indicator; one result per bar. */
  run<R>(indicator: LibraryIndicator<R>, source?: Source): Values<R>;
  /** Feed a series of values (another indicator's) to a fresh library indicator; gaps stay gaps. */
  apply<R>(indicator: LibraryIndicator<R>, values: Values): Values<R>;
  /** The values that pass `keep`, gaps elsewhere: a histogram split by colour. */
  when(values: Values, keep: (value: number, index: number) => boolean): Values;
  /** One field of object results (bands, channels). */
  pick<R, K extends keyof R>(values: Values<R>, key: K): Values<R[K]>;
  /** Move values `bars` bars later (negative: earlier). Later values past the last bar are drawn ahead of it. */
  shift<R>(values: Values<R>, bars: number): Values<R>;
  plot(key: string, label: string, values: Values, color: string, width?: LineWidth): void;
  /** Columns from zero, e.g. MACD's histogram. */
  histogram(key: string, label: string, values: Values, color: string): void;
  /** Columns from zero in two parts: `up` (green) at zero and above, `down` (red) below. */
  histogramBySign(values: Values): void;
  /** Draw in a pane of its own under the price chart. `format`: how values read (default 2 decimals). */
  pane(options?: { format?: ValueFormat }): void;
  /** A fixed horizontal guide in the pane, e.g. RSI 70. */
  level(value: number): void;
  /** Shade between two plotted lines: green where the first is above. */
  cloud(above: string, below: string): void;
  /** Bars of history needed before the values settle (recursive averages); the
   * library's own minimum is used when larger. */
  warmup(bars: number): void;
}

export interface ScriptInfo {
  type: string; // saved with each instance; never change it
  name: string; // in the Indicators menu and the settings dialog
  short: string; // starts the legend title, followed by the input values
  /** Other names the Indicators menu filter also matches (abbreviations, older names). */
  alsoKnownAs?: string[];
  /** Legend title, when the input values alone do not read well. */
  title?: (inputs: Inputs) => string;
}

export type ScriptBody = (s: ScriptApi) => void;

interface Run {
  inputs: InputDef[];
  lines: LineDef[];
  cloud?: [string, string];
  pane?: PaneDef;
  levels: number[];
  output: Record<string, Point[]>;
  warmup: number;
}

/** Run the body once over `bars` with `values` for the inputs (defaults where missing). */
function execute(body: ScriptBody, bars: readonly Bar[], values: Inputs, step?: Step): Run {
  const run: Run = { inputs: [], lines: [], levels: [], output: {}, warmup: 0 };
  const value = <T>(def: InputDef, fallback: T): T => {
    run.inputs.push(def);
    return (values[def.key] as T | undefined) ?? fallback;
  };
  const timeAt = (index: number): number => {
    const last = bars[bars.length - 1]!;
    return index < bars.length ? bars[index]!.time : step!.add(last.time, index - bars.length + 1);
  };

  const api: ScriptApi = {
    input: {
      int: (key, label, def, { min, max } = LENGTH) =>
        value({ key, label, kind: 'int', default: def, min, max }, def),
      float: (key, label, def, { min, max, step }) =>
        value({ key, label, kind: 'float', default: def, min, max, step }, def),
      source: (key, label, def) => value({ key, label, kind: 'source', default: def }, def),
    },
    bars,
    run<R>(indicator: LibraryIndicator<R>, source: Source = 'close'): Values<R> {
      run.warmup = Math.max(run.warmup, indicator.getRequiredInputs());
      const feed = feeder(indicator.inputShape, source);
      return bars.map((bar) => {
        const result = indicator.add(feed(bar) as never);
        return indicator.isStable && result !== null ? result : null;
      });
    },
    apply<R>(indicator: LibraryIndicator<R>, values: Values): Values<R> {
      run.warmup = Math.max(run.warmup, indicator.getRequiredInputs());
      return values.map((value) => {
        if (value === null) return null;
        const result = indicator.add(value as never);
        return indicator.isStable && result !== null ? result : null;
      });
    },
    when: (values, keep) => values.map((value, index) => (value !== null && keep(value, index) ? value : null)),
    pick: (values, key) => values.map((item) => (item == null ? null : item[key])),
    shift: (values, count) =>
      count >= 0 ? [...Array<null>(count).fill(null), ...values] : values.slice(-count),
    plot(key, label, values, color, width = 1) {
      run.lines.push({ key, label, default: line(color, width) });
      run.output[key] = points(values);
    },
    histogram(key, label, values, color) {
      run.lines.push({ key, label, default: line(color), kind: 'histogram' });
      run.output[key] = points(values);
    },
    histogramBySign(values) {
      api.histogram('up', 'Positive', api.when(values, (x) => x >= 0), GREEN);
      api.histogram('down', 'Negative', api.when(values, (x) => x < 0), RED);
    },
    pane({ format = 2 } = {}) {
      run.pane = { format };
    },
    level(value) {
      run.levels.push(value);
    },
    cloud(above, below) {
      run.cloud = [above, below];
    },
    warmup(count) {
      run.warmup = Math.max(run.warmup, count);
    },
  };

  /** One point per value, on its bar's time. */
  function points(values: Values): Point[] {
      // A missing value between two values is a gap in the line: NaN.
      const points: Point[] = [];
      if (bars.length === 0) values = []; // learning the shape: no times to put values on
      values.forEach((item, index) => {
        const ok = item !== null && Number.isFinite(item);
        if (ok || points.length > 0) points.push({ time: timeAt(index), value: ok ? item : NaN });
      });
      while (points.length > 0 && Number.isNaN(points.at(-1)!.value)) points.pop();
      return points;
  }

  body(api);
  return run;
}

/** Each bar as the indicator wants it: one number for price or volume, else the bar itself. */
function feeder(shape: string, source: Source): (bar: Bar) => unknown {
  if (shape === 'price') return (bar) => sourceValue(bar, source);
  if (shape === 'volume') return (bar) => bar.volume;
  return (bar) => bar; // high-low, high-low-close, ...: the bar has every field
}

export interface ScriptDef extends IndicatorDef {
  readonly body: ScriptBody;
}

export function script(info: ScriptInfo, body: ScriptBody): ScriptDef {
  const shape = execute(body, [], {});
  return {
    body,
    type: info.type,
    name: info.name,
    alsoKnownAs: info.alsoKnownAs,
    inputs: shape.inputs,
    lines: shape.lines,
    cloud: shape.cloud,
    pane: shape.pane,
    levels: shape.levels.length > 0 ? (inputs) => execute(body, [], inputs).levels : undefined,
    warmup: (inputs) => execute(body, [], inputs).warmup,
    title: info.title ?? ((inputs) => [info.short, ...shape.inputs.map((i) => inputs[i.key])].join(' ')),
    compute: (bars, inputs, step) => execute(body, bars, inputs, step).output,
  };
}

/** The keys a script declares with these inputs, for the "same shape" test. */
export function shapeOf(body: ScriptBody, inputs: Inputs): { inputs: string[]; lines: string[] } {
  const run = execute(body, [], inputs);
  return { inputs: run.inputs.map((i) => i.key), lines: run.lines.map((l) => l.key) };
}
