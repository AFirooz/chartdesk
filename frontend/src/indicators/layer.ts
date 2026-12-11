// Draws the current symbol's indicator instances on the chart: one line series per
// line, plus the cloud. Recomputes when the bars or an instance's settings change.

import {
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { AssetClass, Bar } from '../api/client';
import { formatPrice } from '../chart/price';
import { fixedStep, type Step } from '../chart/step';
import { CloudPrimitive } from './cloud';
import { valueAt, type LineSettings, type LineStyleName, type Point } from './common';
import {
  createInstance,
  defOf,
  loadInstances,
  resolveLines,
  saveDefault,
  saveInstances,
  type Instance,
} from './store';

const STYLES: Record<LineStyleName, LineStyle> = {
  solid: LineStyle.Solid,
  dashed: LineStyle.Dashed,
  dotted: LineStyle.Dotted,
};

interface Drawn {
  lines: Map<string, ISeriesApi<'Line'>>;
  cloud?: CloudPrimitive;
  output: Record<string, Point[]>;
}

export interface LegendValue {
  color: string;
  value: number | undefined;
}

export class IndicatorLayer {
  /** Called after instances are added, removed, changed or recomputed. */
  onChange?: () => void;
  precision = 2;

  private instances: Instance[] = [];
  private symbol?: { assetClass: AssetClass; symbol: string };
  private readonly drawn = new Map<string, Drawn>();
  private bars: Bar[] = [];
  private step: Step = fixedStep(60);
  private resolved = new Map<string, Record<string, LineSettings>>();

  constructor(
    private readonly chart: IChartApi,
    private candles: ISeriesApi<SeriesType>,
  ) {}

  /** Show this symbol's indicators. Its bars follow in `setData`. */
  setSymbol(assetClass: AssetClass, symbol: string): void {
    if (this.symbol?.assetClass === assetClass && this.symbol.symbol === symbol) return;
    this.symbol = { assetClass, symbol };
    for (const id of [...this.drawn.keys()]) this.undraw(id);
    this.instances = loadInstances(assetClass, symbol);
    this.bars = []; // the last symbol's bars: no lines until this one's arrive
    this.drawAll();
    this.onChange?.();
  }

  /** Use this symbol's indicators for every symbol that has none of its own. */
  saveAsDefault(): void {
    saveDefault(this.instances);
  }

  /** Every line's settings, the theme's defaults filled in. */
  lineSettings(id: string): Record<string, LineSettings> | undefined {
    return this.resolved.get(id);
  }

  /** Redraw in the current theme. */
  restyle(): void {
    this.drawAll();
    this.onChange?.();
  }

  /** The chart replaced its price series (a theme with other price bars): move the clouds. */
  moveTo(series: ISeriesApi<SeriesType>): void {
    for (const drawn of this.drawn.values()) {
      if (!drawn.cloud) continue;
      this.candles.detachPrimitive(drawn.cloud);
      series.attachPrimitive(drawn.cloud);
    }
    this.candles = series;
  }

  list(): readonly Instance[] {
    return this.instances;
  }

  add(type: string): void {
    const def = defOf(type);
    if (!def) return;
    const instance = createInstance(def);
    this.instances.push(instance);
    this.resolved = resolveLines(this.instances);
    this.draw(instance);
    this.changed();
  }

  remove(id: string): void {
    this.undraw(id);
    this.instances = this.instances.filter((instance) => instance.id !== id);
    this.resolved = resolveLines(this.instances);
    this.changed();
  }

  /** Replace an instance's settings (same id). */
  update(next: Instance): void {
    const index = this.instances.findIndex((instance) => instance.id === next.id);
    if (index < 0) return;
    this.instances[index] = next;
    this.resolved = resolveLines(this.instances);
    this.draw(next);
    this.changed();
  }

  /** The most history any instance needs before its values settle, in bars. */
  warmup(): number {
    return Math.max(
      0,
      ...this.instances.map((instance) => defOf(instance.type)!.warmup?.(instance.inputs) ?? 0),
    );
  }

  /**
   * How far the lines reach relative to the bars: `lead` is the most bars any line
   * needs before its first value, `future` the most bars any line is drawn past the
   * last bar. The chart uses these to load history early and to show projections.
   */
  extent(): { lead: number; future: number } {
    let lead = 0;
    let future = 0;
    const last = this.bars.at(-1)?.time ?? 0;
    for (const instance of this.instances) {
      if (!instance.visible) continue;
      for (const points of Object.values(this.drawn.get(instance.id)?.output ?? {})) {
        const first = points[0];
        if (!first) continue;
        lead = Math.max(lead, this.bars.findIndex((bar) => bar.time >= first.time));
        let ahead = 0;
        while (ahead < points.length && points[points.length - 1 - ahead]!.time > last) ahead++;
        future = Math.max(future, ahead);
      }
    }
    return { lead, future };
  }

  /** New bars from the chart. `step` moves by the chart's bars. */
  setData(bars: Bar[], step: Step, precision: number): void {
    this.bars = bars;
    this.step = step;
    this.precision = precision;
    this.drawAll();
    this.onChange?.();
  }

  /** Values under the crosshair, or at the last bar when it is off the chart. */
  valuesAt(param?: MouseEventParams<Time>): Map<string, LegendValue[]> {
    const out = new Map<string, LegendValue[]>();
    const last = this.bars.at(-1)?.time;
    for (const instance of this.instances) {
      const drawn = this.drawn.get(instance.id);
      if (!drawn || !instance.visible) continue;
      const values: LegendValue[] = [];
      for (const [key, series] of drawn.lines) {
        const settings = this.resolved.get(instance.id)![key]!;
        if (!settings.visible) continue;
        // Off the chart: the value at the last bar, like the crosshair on it.
        const value = param?.time
          ? (param.seriesData.get(series) as LineData<Time> | undefined)?.value
          : last === undefined
            ? undefined
            : valueAt(drawn.output[key] ?? [], last);
        values.push({ color: settings.color, value });
      }
      out.set(instance.id, values);
    }
    return out;
  }

  private changed(): void {
    if (this.symbol) saveInstances(this.symbol.assetClass, this.symbol.symbol, this.instances);
    this.onChange?.();
  }

  private undraw(id: string): void {
    const drawn = this.drawn.get(id);
    if (!drawn) return;
    for (const series of drawn.lines.values()) this.chart.removeSeries(series);
    if (drawn.cloud) this.candles.detachPrimitive(drawn.cloud);
    this.drawn.delete(id);
  }

  private drawAll(): void {
    this.resolved = resolveLines(this.instances);
    for (const instance of this.instances) this.draw(instance);
  }

  /** Create the instance's series if needed, then restyle and recompute them. */
  private draw(instance: Instance): void {
    const def = defOf(instance.type)!;
    let drawn = this.drawn.get(instance.id);
    if (!drawn) {
      drawn = { lines: new Map(), output: {} };
      for (const line of def.lines) {
        drawn.lines.set(line.key, this.chart.addSeries(LineSeries));
      }
      if (def.cloud) {
        drawn.cloud = new CloudPrimitive();
        this.candles.attachPrimitive(drawn.cloud);
      }
      this.drawn.set(instance.id, drawn);
    }

    try {
      drawn.output = def.compute(this.bars, instance.inputs, this.step);
    } catch (error) {
      console.error(`${def.name}: could not compute`, error); // a library error: draw nothing
      drawn.output = {};
    }
    const precision = this.precision;
    for (const [key, series] of drawn.lines) {
      const settings = this.resolved.get(instance.id)![key]!;
      series.applyOptions({
        color: settings.color,
        lineWidth: settings.width,
        lineStyle: STYLES[settings.style],
        visible: instance.visible && settings.visible,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: {
          type: 'custom',
          minMove: 10 ** -precision,
          formatter: (price: number) => formatPrice(price, precision),
        },
      });
      series.setData(
        (drawn.output[key] ?? []).map((point) =>
          Number.isNaN(point.value)
            ? { time: point.time as UTCTimestamp } // a gap
            : { time: point.time as UTCTimestamp, value: point.value },
        ),
      );
    }
    if (drawn.cloud && def.cloud) {
      const [a, b] = def.cloud;
      drawn.cloud.setData(drawn.output[a] ?? [], drawn.output[b] ?? [], instance.visible);
    }
  }
}
