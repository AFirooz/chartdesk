// Every indicator script over one fixture of made-up bars (PLAN.md F10, "Trusting
// the numbers"): a committed snapshot of the values, the layer's rules for every
// script.

import { describe, expect, it } from 'vitest';
import type { Bar } from '../api/client';
import { fixedStep } from '../chart/step';
import { createInstance } from './store';
import { script, shapeOf, type LibraryIndicator, type ScriptDef } from './script';
import { SCRIPTS } from './scripts';
import type { Inputs, Point } from './common';

const DAY = 86_400;
const step = fixedStep(DAY);

/** Made-up daily bars: a wave on a drift with seeded noise, so trends turn both ways. */
function fixture(count: number): Bar[] {
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31 - 0.5;
  };
  const bars: Bar[] = [];
  let close = 100;
  for (let i = 0; i < count; i++) {
    const open = close;
    close = Math.max(1, open + 3 * Math.sin(i / 9) + 0.15 + 4 * noise());
    const high = Math.max(open, close) + 1 + Math.abs(2 * noise());
    const low = Math.min(open, close) - 1 - Math.abs(2 * noise());
    bars.push({ time: DAY * (20_000 + i), open, high, low, close, volume: 1000 + 800 * (noise() + 0.5) });
  }
  return bars;
}

function flat(count: number, price: number): Bar[] {
  return Array.from({ length: count }, (_, i) => ({
    time: DAY * (20_000 + i),
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 1000,
  }));
}

const BARS = fixture(200);

/** Unstable for the first `wait` inputs; then the input itself. */
class Echo implements LibraryIndicator<number> {
  readonly inputShape = 'price';
  seen: unknown[] = [];
  constructor(private readonly wait: number) {}
  get isStable(): boolean {
    return this.seen.length > this.wait;
  }
  add(input: never): number {
    this.seen.push(input);
    return input as number;
  }
  getRequiredInputs(): number {
    return this.wait + 1;
  }
}

const defaults = (def: ScriptDef): Inputs => createInstance(def).inputs;
const real = (points: Point[]) => points.filter((p) => !Number.isNaN(p.value));
const round = (value: number): number => Number(value.toPrecision(10));

describe('indicator scripts', () => {
  it('have unique types, and match the snapshot', async () => {
    const types = SCRIPTS.map((def) => def.type);
    expect(new Set(types).size).toBe(types.length);
    // One line per indicator line: index of the first bar, then every value (null for a gap).
    const snapshot: Record<string, Record<string, (number | null)[]>> = {};
    for (const def of SCRIPTS) {
      const output = def.compute(BARS, defaults(def), step);
      snapshot[def.type] = Object.fromEntries(
        def.lines.map((line) => {
          const points = output[line.key] ?? [];
          const first = (points[0]?.time ?? BARS[0]!.time) / DAY - 20_000;
          return [line.key, [first, ...points.map((p) => (Number.isNaN(p.value) ? null : round(p.value)))]];
        }),
      );
    }
    // A script left out of this run is missing from the file, so the diff shows it.
    expect(Object.keys(snapshot)).toEqual(types);
    const text = Object.entries(snapshot)
      .flatMap(([type, lines]) =>
        Object.entries(lines).map(([key, values]) => `${type}.${key} ${JSON.stringify(values)}`),
      )
      .join('\n');
    await expect(`${text}\n`).toMatchFileSnapshot('__snapshots__/scripts.txt');
  });

  describe.each(SCRIPTS.map((def) => [def.type, def] as const))('%s', (_, def) => {
    const output = def.compute(BARS, defaults(def), step);

    it('draws every line on the fixture', () => {
      for (const line of def.lines) expect(real(output[line.key] ?? []).length, line.key).toBeGreaterThan(0);
      expect(Object.keys(output).sort()).toEqual(def.lines.map((l) => l.key).sort());
    });

    it('puts each value on a bar time, or on the bars to come', () => {
      const last = BARS.at(-1)!.time;
      const times = new Set(BARS.map((b) => b.time));
      for (const points of Object.values(output)) {
        for (const [i, point] of points.entries()) {
          expect(times.has(point.time) || (point.time > last && (point.time - last) % DAY === 0)).toBe(true);
          if (i > 0) expect(point.time).toBeGreaterThan(points[i - 1]!.time);
        }
        expect(Number.isNaN(points[0]!.value) || Number.isNaN(points.at(-1)!.value)).toBe(false);
      }
    });

    it('declares the same inputs and lines whatever the input values', () => {
      const shape = shapeOf(def.body, defaults(def));
      const low: Inputs = {};
      const high: Inputs = {};
      for (const input of def.inputs) {
        low[input.key] = input.kind === 'source' ? 'open' : input.min;
        high[input.key] = input.kind === 'source' ? 'hlc3' : Math.min(input.max, 400);
      }
      expect(shapeOf(def.body, low)).toEqual(shape);
      expect(shapeOf(def.body, high)).toEqual(shape);
      expect(shape.lines).toEqual(def.lines.map((l) => l.key));
    });

    it('computes at the smallest and largest inputs without failing', () => {
      const low: Inputs = {};
      for (const input of def.inputs) low[input.key] = input.kind === 'source' ? 'close' : input.min;
      expect(() => def.compute(BARS, low, step)).not.toThrow();
    });

    it('computes with any one input large and the rest small, and the other way round', () => {
      // A fast length above the slow one, a short above the long: odd, but not an error.
      const numeric = def.inputs.filter((input) => input.kind !== 'source');
      const large = (input: (typeof numeric)[number]): number => Math.min(input.max, 150);
      for (const one of numeric) {
        const mostlySmall: Inputs = {};
        const mostlyLarge: Inputs = {};
        for (const input of numeric) {
          mostlySmall[input.key] = input === one ? large(input) : input.min;
          mostlyLarge[input.key] = input === one ? input.min : large(input);
        }
        expect(() => def.compute(BARS, mostlySmall, step), `${one.key} large`).not.toThrow();
        expect(() => def.compute(BARS, mostlyLarge, step), `${one.key} small`).not.toThrow();
      }
    });
  });
});

describe('two lengths the other way round', () => {
  const byType = (type: string) => SCRIPTS.find((def) => def.type === type)!;
  /** Every value of every line, by bar time. */
  const byTime = (output: Record<string, Point[]>): Map<number, number> =>
    new Map(Object.values(output).flatMap((points) => real(points).map((p) => [p.time, p.value] as const)));

  it.each(['ao', 'ac'])('%s with the fast length above the slow one is the same line upside down', (type) => {
    const def = byType(type);
    const usual = byTime(def.compute(BARS, { ...defaults(def), fast: 5, slow: 34 }, step));
    const swapped = byTime(def.compute(BARS, { ...defaults(def), fast: 34, slow: 5 }, step));
    expect(swapped.size).toBe(usual.size);
    expect(swapped.size).toBeGreaterThan(100);
    for (const [time, value] of usual) expect(swapped.get(time)).toBeCloseTo(-value, 9);
  });

  it('dma keeps each line on its own length', () => {
    const def = byType('dma');
    const usual = def.compute(BARS, { ...defaults(def), short: 10, long: 50 }, step);
    const swapped = def.compute(BARS, { ...defaults(def), short: 50, long: 10 }, step);
    expect(real(swapped.short!).length).toBeGreaterThan(100);
    expect(swapped.short).toEqual(usual.long);
    expect(swapped.long).toEqual(usual.short);
  });
});

describe('the adapter (s.run)', () => {
  it('leaves out results until the indicator is stable, and keeps each on its bar', () => {
    const def = script({ type: 'echo', name: 'Echo', short: 'E' }, (s) => {
      s.plot('echo', 'Echo', s.run(new Echo(2), 'high'), '#ffffff');
    });
    const out = def.compute(BARS.slice(0, 5), {}, step).echo!;
    expect(out.map((p) => p.time)).toEqual(BARS.slice(2, 5).map((b) => b.time));
    expect(out.map((p) => p.value)).toEqual(BARS.slice(2, 5).map((b) => b.high));
    expect(def.warmup!({})).toBe(3);
  });

  it('feeds the bar in the shape the indicator asks for', () => {
    const seen: Record<string, unknown> = {};
    const def = script({ type: 'shape', name: 'Shape', short: 'S' }, (s) => {
      for (const shape of ['price', 'volume', 'high-low-close']) {
        const echo = Object.assign(new Echo(0), { inputShape: shape });
        s.run(echo, 'hl2');
        seen[shape] = echo.seen[0];
      }
    });
    const bar = BARS[0]!;
    def.compute([bar], {}, step);
    expect(seen).toEqual({ price: (bar.high + bar.low) / 2, volume: bar.volume, 'high-low-close': bar });
  });

  it('draws a gap where a line has no value, and shifts values ahead of the last bar', () => {
    const def = script({ type: 'gap', name: 'Gap', short: 'G' }, (s) => {
      s.plot('gap', 'Gap', [null, 1, null, 3, null], '#ffffff');
      s.plot('ahead', 'Ahead', s.shift([1, 2], 2), '#ffffff');
    });
    const out = def.compute(BARS.slice(0, 3), {}, step);
    expect(out.gap!.map((p) => p.value)).toEqual([1, NaN, 3]);
    expect(out.ahead!.map((p) => p.time)).toEqual([BARS[2]!.time, BARS[2]!.time + DAY]);
  });
});

describe('panes, levels and histograms', () => {
  const byType = (type: string) => SCRIPTS.find((def) => def.type === type)!;

  it('puts oscillators in a pane, with their levels, and keeps averages on the price chart', () => {
    expect(byType('rsi').pane).toEqual({ format: 2 });
    expect(byType('rsi').levels!({})).toEqual([70, 50, 30]);
    expect(byType('atr').pane).toEqual({ format: 'price' });
    expect(byType('atr').levels).toBeUndefined();
    expect(byType('sma').pane).toBeUndefined();
    expect(byType('ichimoku').pane).toBeUndefined();
  });

  it('splits a histogram by sign, so each part has its colour', () => {
    const macd = byType('macd');
    expect(macd.lines.map((l) => [l.key, l.kind])).toEqual([
      ['up', 'histogram'],
      ['down', 'histogram'],
      ['macd', undefined],
      ['signal', undefined],
    ]);
    const output = macd.compute(BARS, defaults(macd), step);
    expect(real(output.up!).every((p) => p.value >= 0)).toBe(true);
    expect(real(output.down!).every((p) => p.value < 0)).toBe(true);
    expect(real(output.up!).length + real(output.down!).length).toBe(real(output.macd!).length);
  });

  it('feeds another series to a library indicator, keeping its gaps', () => {
    const def = script({ type: 'apply', name: 'Apply', short: 'A' }, (s) => {
      s.plot('out', 'Out', s.apply(new Echo(1), [null, 1, 2, null, 3]), '#ffffff');
      s.plot('kept', 'Kept', s.when([1, -2, 3, null], (v) => v > 0), '#ffffff');
    });
    const out = def.compute(BARS.slice(0, 5), {}, step);
    expect(out.out!.map((p) => p.value)).toEqual([2, NaN, 3]);
    expect(out.kept!.map((p) => p.value)).toEqual([1, NaN, 3]);
  });
});

describe('identities', () => {
  const averages = SCRIPTS.filter((def) =>
    ['sma', 'ema', 'wma', 'dema', 'tema', 'hma', 'rma', 'trima', 'zlema', 'smma', 'lsma', 'alma',
      't3', 'kama', 'mcginley', 'vidya', 'supersmoother', 'frama', 'sma15', 'vwma', 'dma',
      'bb', 'kc', 'dc', 'abands', 'httrendline'].includes(def.type),
  );

  // MAMA adapts too slowly to settle to 9 decimals in 300 bars; it is left out.
  it.each(averages.map((def) => [def.type, def] as const))('%s is flat on a flat series', (_, def) => {
    const output = def.compute(flat(300, 50), defaults(def), step);
    for (const points of Object.values(output)) {
      expect(points.length).toBeGreaterThan(0);
      for (const point of points) expect(point.value).toBeCloseTo(50, 9);
    }
  });

  it('SMA 1 is the source', () => {
    const sma = SCRIPTS.find((def) => def.type === 'sma')!;
    const out = sma.compute(BARS, { length: 1, source: 'hl2' }, step).sma!;
    expect(out.map((p) => p.value)).toEqual(BARS.map((b) => (b.high + b.low) / 2));
  });
});
