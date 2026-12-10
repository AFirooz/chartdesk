// Draws the indicator instances on the chart: one line series per line, plus the
// cloud. Recomputes when the bars or an instance's settings change.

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
import type { Bar } from '../api/client';
import { formatPrice } from '../chart/price';
import { fixedStep, type Step } from '../chart/step';
import { theme } from '../theme';
import { CloudPrimitive } from './cloud';
import type { LineSettings, LineStyleName, Point } from './common';
import {
  createInstance,
  defOf,
  loadInstances,
  resolveLines,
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

  private instances: Instance[] = loadInstances();
  private readonly drawn = new Map<string, Drawn>();
  private bars: Bar[] = [];
  private step: Step = fixedStep(60);
  private resolved = new Map<string, Record<string, LineSettings>>();

  constructor(
    private readonly chart: IChartApi,
    private candles: ISeriesApi<SeriesType>,
  ) {
    this.drawAll();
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
    this.resolved = resolveLines(this.instances, theme().name);
    this.draw(instance);
    this.changed();
  }

  remove(id: string): void {
    const drawn = this.drawn.get(id);
    if (drawn) {
      for (const series of drawn.lines.values()) this.chart.removeSeries(series);
      if (drawn.cloud) this.candles.detachPrimitive(drawn.cloud);
      this.drawn.delete(id);
    }
    this.instances = this.instances.filter((instance) => instance.id !== id);
    this.resolved = resolveLines(this.instances, theme().name);
    this.changed();
  }

  /** Replace an instance's settings (same id). */
  update(next: Instance): void {
    const index = this.instances.findIndex((instance) => instance.id === next.id);
    if (index < 0) return;
    this.instances[index] = next;
    this.resolved = resolveLines(this.instances, theme().name);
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

  /** Values under the crosshair, or the latest values when it is off the chart. */
  valuesAt(param?: MouseEventParams<Time>): Map<string, LegendValue[]> {
    const out = new Map<string, LegendValue[]>();
    for (const instance of this.instances) {
      const drawn = this.drawn.get(instance.id);
      if (!drawn || !instance.visible) continue;
      const values: LegendValue[] = [];
      for (const [key, series] of drawn.lines) {
        const settings = this.resolved.get(instance.id)![key]!;
        if (!settings.visible) continue;
        const point = param?.time
          ? (param.seriesData.get(series) as LineData<Time> | undefined)
          : drawn.output[key]?.at(-1);
        values.push({ color: settings.color, value: point?.value });
      }
      out.set(instance.id, values);
    }
    return out;
  }

  private changed(): void {
    saveInstances(this.instances);
    this.onChange?.();
  }

  private drawAll(): void {
    this.resolved = resolveLines(this.instances, theme().name);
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

    drawn.output = def.compute(this.bars, instance.inputs, this.step);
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
        (drawn.output[key] ?? []).map((point) => ({
          time: point.time as UTCTimestamp,
          value: point.value,
        })),
      );
    }
    if (drawn.cloud && def.cloud) {
      const [a, b] = def.cloud;
      drawn.cloud.setData(drawn.output[a] ?? [], drawn.output[b] ?? [], instance.visible);
    }
  }
}
