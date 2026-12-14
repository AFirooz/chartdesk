// Chart setup, the theme, the price scale (auto, log) and the bar countdown. Which bars
// are on screen is decided in shown-bars.ts; this file draws them.

import {
  BarSeries,
  CandlestickSeries,
  CrosshairMode,
  PriceScaleMode,
  TickMarkType,
  createChart,
  type AutoscaleInfo,
  type CandlestickData,
  type ChartOptions,
  type DeepPartial,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type PriceFormat,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { AssetClass, Bar, BarsKey, Instrument, Session, Timeframe } from '../api/client';
import type { Theme } from '../theme';
import { fitWithoutSpikes } from './autoscale';
import type { LiveMode } from './live';
import { formatPrice } from './price';
import { CountdownLabel, closeTime } from './countdown';
import { CrosshairLines } from './crosshair';
import { ShownBars, type BarsChange } from './shown-bars';
import { stepOf, type Step } from './step';
import { crosshairKind, formatCrosshair, formatTick, type CrosshairKind, type TickKind } from './time';

const LOAD_MORE_WHEN_BARS_LEFT = 150; // fetch older bars when this few remain off-screen
const INITIAL_VISIBLE_BARS = 200;

const TICK_KINDS: Record<TickMarkType, TickKind> = {
  [TickMarkType.Year]: 'year',
  [TickMarkType.Month]: 'month',
  [TickMarkType.DayOfMonth]: 'day',
  [TickMarkType.Time]: 'time',
  [TickMarkType.TimeWithSeconds]: 'time',
};

function toCandle(bar: Bar): CandlestickData<Time> {
  return {
    time: bar.time as UTCTimestamp,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
  };
}

/** The chart's own colours in a theme: background, text, axes, crosshair, no grid. */
function chartColors(theme: Theme): DeepPartial<ChartOptions> {
  const { background, text, border, crosshair, crosshairLabel } = theme.chart;
  // The lines are drawn behind the chart by CrosshairLines; the library keeps the labels.
  const line = { color: crosshair, visible: false, labelBackgroundColor: crosshairLabel } as const;
  return {
    layout: { background: { color: background }, textColor: text },
    grid: { vertLines: { visible: false }, horzLines: { visible: false } },
    crosshair: { vertLine: line, horzLine: line },
    rightPriceScale: { borderColor: border },
    timeScale: { borderColor: border },
  };
}

/**
 * The chart on screen, as the layers drawn on it (indicators, drawings) are told it:
 * the symbol and its bars always together.
 */
export interface ChartContext {
  assetClass: AssetClass;
  symbol: string; // as the provider spells it
  bars: Bar[];
  step: Step; // moves by the chart's bars
  timeframe: Timeframe;
  session: Session;
  precision: number; // decimals of a price
}

export class Chart {
  /** The library objects, for layers that draw on the chart (indicators, drawings). */
  readonly api: IChartApi;
  /** The price bars: candles or OHLC bars, by theme. Replaced on a theme switch. */
  series: ISeriesApi<SeriesType>;
  /** Called after a theme switch replaced `series`, for layers attached to it. */
  onSeriesChange?: (series: ISeriesApi<SeriesType>) => void;
  /**
   * Called whenever the chart on screen changes: another symbol, timeframe or session,
   * older history arriving, or a live bar. While another chart is loading, and after a
   * load that failed, the last chart is still the one on screen.
   */
  onContext?: (context: ChartContext) => void;
  /** Called when live updates connect, run, or fall back to polling. */
  onLive?: (mode: LiveMode, detail?: string) => void;
  /**
   * Called with the error when the newest bars of the chart on screen could not be
   * fetched (it is tried again every 5 s), and with nothing once it worked.
   */
  onStale?: (error?: unknown) => void;
  private readonly shown = new ShownBars();
  private leadBars = 0;
  private futureBars = 0;
  private crosshair: CrosshairKind = 'time';
  private readonly crosshairLines: CrosshairLines;
  private readonly countdown: CountdownLabel;
  private countdownOn = false;
  private theme: Theme;
  private priceFormat?: PriceFormat;
  private lastPrice?: IPriceLine;

  constructor(container: HTMLElement, theme: Theme) {
    this.theme = theme;
    const colors = chartColors(theme);
    this.api = createChart(container, {
      ...colors,
      autoSize: true,
      layout: {
        ...colors.layout,
        fontSize: 11,
        attributionLogo: true, // required by the library's licence; keep on
      },
      crosshair: { ...colors.crosshair, mode: CrosshairMode.Normal },
      // A fixed minimum width, so the chart does not shift sideways when the
      // price labels get shorter or longer as history loads.
      rightPriceScale: { ...colors.rightPriceScale, minimumWidth: 92 },
      timeScale: {
        ...colors.timeScale,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        // Zoom out far enough to see a long range on a fine timeframe, e.g. a
        // 140-day volume profile on 1h (3,360 bars). The library's default is 0.5.
        minBarSpacing: 0.1,
        tickMarkFormatter: (time: Time, type: TickMarkType) =>
          formatTick(time as number, TICK_KINDS[type]),
      },
      localization: {
        timeFormatter: (time: Time) => formatCrosshair(time as number, this.crosshair),
      },
    });
    this.crosshairLines = new CrosshairLines(this.api, () => this.theme.chart.crosshair);
    this.countdown = new CountdownLabel(() => {
      const bar = this.shown.bars.at(-1);
      const key = this.shown.key;
      if (!bar || !key) return undefined;
      const { assetClass, timeframe, session } = key;
      const color = bar.close >= bar.open ? this.theme.lastUp : this.theme.lastDown;
      return { price: bar.close, close: closeTime(assetClass, timeframe, bar.time, session), color };
    });
    this.series = this.addPriceSeries();
    this.shown.onChange = (change) => this.draw(change);
    this.shown.onLive = (mode, detail) => this.onLive?.(mode, detail);
    this.shown.onStale = (error) => this.onStale?.(error);
    this.api.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return;
      const info = this.series.barsInLogicalRange(range);
      // Lines that need `leadBars` of history would otherwise stop short on screen.
      if (info && info.barsBefore < LOAD_MORE_WHEN_BARS_LEFT + this.leadBars) {
        void this.shown.older();
      }
    });
  }

  /**
   * Load and display a symbol. `session`: regular hours only, or with extended hours
   * (stocks). Bars kept for a listed symbol draw at once, and the newest bars are fetched
   * and merged in after.
   * `minBars`: how many bars this chart needs loaded (`setNeeds` says it for the chart
   * on screen; this one is not on screen yet).
   * Resolves to `undefined` when a later `show` took over before this one ended.
   * Rejects with ApiError when the load failed; the previous chart then stays.
   */
  show(key: BarsKey, minBars: number): Promise<Instrument | undefined> {
    return this.shown.show(key, minBars);
  }

  /** Keep the bars of these symbols in the page (the owner's list), fetched ahead. */
  keepBars(keys: readonly BarsKey[]): void {
    this.shown.keep(keys);
  }

  private draw(change: BarsChange): void {
    if (change.kind === 'bar') {
      // A new bar scrolls the chart along when its right edge is in view.
      this.series.update(toCandle(change.bar), change.past);
      this.updateLastPrice();
      this.emit();
      return;
    }
    if (change.kind === 'bars') {
      this.publish(); // the visible range stays put
      return;
    }
    const { key, instrument, bars } = this.shown;
    if (!key || !instrument) return;
    this.crosshair = crosshairKind(key.timeframe);
    const precision = instrument.price_precision;
    this.priceFormat = {
      type: 'custom',
      minMove: 10 ** -precision,
      formatter: (price: number) => formatPrice(price, precision),
    };
    this.series.applyOptions({ priceFormat: this.priceFormat });
    // A price scale dragged by hand on the last chart would not fit this one.
    this.api.priceScale('right').applyOptions({ autoScale: true });
    this.publish();
    this.api.timeScale().setVisibleLogicalRange({
      from: bars.length - INITIAL_VISIBLE_BARS,
      to: bars.length + this.futureBars + 8,
    });
  }

  /**
   * What the layers drawn on the chart on screen need from it:
   * - `minBars`: keep at least this many bars loaded when history allows
   *   (recursive indicators need bars before the visible range to settle);
   * - `lead`: bars a line needs before its first value, so history loads that much earlier;
   * - `future`: bars drawn past the last candle, kept in view on load.
   */
  setNeeds(needs: { minBars: number; lead: number; future: number }): void {
    this.leadBars = needs.lead;
    this.futureBars = needs.future;
    this.shown.setMinBars(needs.minBars);
  }

  /**
   * Restyle in another theme without moving the view. A theme with other price
   * bars (candles or OHLC bars) replaces the series; `onSeriesChange` follows.
   */
  setTheme(theme: Theme): void {
    const previous = this.theme;
    this.theme = theme;
    this.api.applyOptions(chartColors(theme));
    if (theme.priceBars === previous.priceBars) {
      this.series.applyOptions(this.seriesColors());
      this.updateLastPrice();
      return;
    }
    const old = this.series;
    old.detachPrimitive(this.crosshairLines); // before the new series takes it
    if (this.countdownOn) old.detachPrimitive(this.countdown);
    const range = this.api.timeScale().getVisibleLogicalRange();
    this.lastPrice = undefined;
    this.series = this.addPriceSeries();
    this.series.setData(this.shown.bars.map(toCandle));
    this.series.setSeriesOrder(0); // under the indicator lines, as before
    this.onSeriesChange?.(this.series); // the crosshair lines stay first, under the clouds
    this.api.removeSeries(old);
    if (range) this.api.timeScale().setVisibleLogicalRange(range);
    this.updateLastPrice();
  }

  private addPriceSeries(): ISeriesApi<SeriesType> {
    const common = {
      ...this.seriesColors(),
      ...(this.priceFormat ? { priceFormat: this.priceFormat } : {}),
      // The last-price label is a price line, so it keeps its colours in every theme.
      lastValueVisible: false,
      priceLineVisible: false,
      // Fit the axis without bad-print wicks; the bars themselves are never changed.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        const range = this.api.timeScale().getVisibleLogicalRange();
        if (!info?.priceRange || !range) return info;
        const fit = fitWithoutSpikes(this.shown.bars, Math.floor(range.from), Math.ceil(range.to));
        if (!fit) return info;
        return { ...info, priceRange: { minValue: fit.min, maxValue: fit.max } };
      },
    };
    const series =
      this.theme.priceBars === 'bars'
        ? this.api.addSeries(BarSeries, { ...common, openVisible: true, thinBars: true })
        : this.api.addSeries(CandlestickSeries, common);
    series.attachPrimitive(this.crosshairLines); // first, so under every other primitive
    if (this.countdownOn) series.attachPrimitive(this.countdown);
    return series;
  }

  private seriesColors(): Record<string, string | boolean> {
    const { up, down } = this.theme;
    return this.theme.priceBars === 'bars'
      ? { upColor: up, downColor: down }
      : { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false };
  }

  /** The last-price label on the axis (no line across the chart), by the last bar's direction. */
  private updateLastPrice(): void {
    const bar = this.shown.bars.at(-1);
    if (!bar) return;
    const options = {
      price: bar.close,
      color: bar.close >= bar.open ? this.theme.lastUp : this.theme.lastDown,
      lineVisible: false,
      axisLabelVisible: true,
    } as const;
    if (this.lastPrice) this.lastPrice.applyOptions(options);
    else this.lastPrice = this.series.createPriceLine(options);
  }

  setLogScale(on: boolean): void {
    this.api.priceScale('right').applyOptions({
      mode: on ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    });
  }

  /** Fit the price axis to the visible bars; off when the axis was dragged by hand. */
  get autoScale(): boolean {
    return this.api.priceScale('right').options().autoScale;
  }

  setAutoScale(on: boolean): void {
    this.api.priceScale('right').applyOptions({ autoScale: on });
  }

  /** The time left in the current bar, under the last-price label. */
  setCountdown(on: boolean): void {
    if (on === this.countdownOn) return;
    this.countdownOn = on;
    if (on) this.series.attachPrimitive(this.countdown);
    else this.series.detachPrimitive(this.countdown);
  }

  private publish(): void {
    this.series.setData(this.shown.bars.map(toCandle));
    this.updateLastPrice();
    this.emit();
  }

  /** Tell the layers (indicators, drawings) the chart on screen changed. */
  private emit(): void {
    const { key, instrument, bars } = this.shown;
    if (!key || !instrument) return;
    const { assetClass, symbol, timeframe, session } = key;
    const step = stepOf(timeframe);
    this.onContext?.({ assetClass, symbol, bars, step, timeframe, session, precision: instrument.price_precision });
  }
}
