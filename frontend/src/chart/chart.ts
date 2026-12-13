// Chart setup, the theme, the price scale (auto, log), the bar countdown and history loading.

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
import {
  fetchBars,
  type AssetClass,
  type Bar,
  type BarsKey,
  type BarsResponse,
  type Instrument,
  type Session,
  type Timeframe,
} from '../api/client';
import type { Theme } from '../theme';
import { fitWithoutSpikes } from './autoscale';
import { BarCache, withFresh } from './bar-cache';
import { LiveFeed, mergeBar, type LiveMode } from './live';
import { formatPrice } from './price';
import { CountdownLabel, closeTime } from './countdown';
import { CrosshairLines } from './crosshair';
import { crosshairKind, formatCrosshair, formatTick, type CrosshairKind, type TickKind } from './time';

const LOAD_MORE_WHEN_BARS_LEFT = 150; // fetch older bars when this few remain off-screen
const INITIAL_VISIBLE_BARS = 200;
const DEFAULT_BARS = 1000;
const MAX_BARS_PER_REQUEST = 5000; // the API's limit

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

export interface ChartData {
  assetClass: AssetClass;
  bars: Bar[];
  timeframe: Timeframe;
  session: Session;
  instrument: Instrument;
}

export class Chart {
  /** The library objects, for layers that draw on the chart (indicators, drawings). */
  readonly api: IChartApi;
  /** The price bars: candles or OHLC bars, by theme. Replaced on a theme switch. */
  series: ISeriesApi<SeriesType>;
  /** Called after a theme switch replaced `series`, for layers attached to it. */
  onSeriesChange?: (series: ISeriesApi<SeriesType>) => void;
  /** Called whenever the bars change: a new symbol or timeframe, or older history arriving. */
  onData?: (data: ChartData) => void;
  /** Called when live updates connect, run, or fall back to polling. */
  onLive?: (mode: LiveMode, detail?: string) => void;
  private live?: LiveFeed;
  private instrument?: Instrument;
  private minBars = DEFAULT_BARS;
  private leadBars = 0;
  private futureBars = 0;
  private bars: Bar[] = [];
  private hasMore = false;
  private loadingOlder = false;
  private crosshair: CrosshairKind = 'time';
  private readonly crosshairLines: CrosshairLines;
  private readonly countdown: CountdownLabel;
  private countdownOn = false;
  private theme: Theme;
  private priceFormat?: PriceFormat;
  private lastPrice?: IPriceLine;
  // Bumped on every show(); responses from an earlier symbol or timeframe are dropped.
  private generation = 0;
  private current?: BarsKey;
  private readonly cache = new BarCache();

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
      const bar = this.bars.at(-1);
      if (!bar || !this.current) return undefined;
      const { assetClass, timeframe, session } = this.current;
      const color = bar.close >= bar.open ? this.theme.lastUp : this.theme.lastDown;
      return { price: bar.close, close: closeTime(assetClass, timeframe, bar.time, session), color };
    });
    this.series = this.addPriceSeries();
    this.api.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return;
      const info = this.series.barsInLogicalRange(range);
      // Lines that need `leadBars` of history would otherwise stop short on screen.
      if (info && info.barsBefore < LOAD_MORE_WHEN_BARS_LEFT + this.leadBars) {
        void this.loadOlder();
      }
    });
  }

  /**
   * Load and display a symbol. `session`: regular hours only, or with extended hours
   * (stocks). Rejects with ApiError; the previous chart stays on failure, live updates
   * included. Bars kept for a listed symbol draw at once, and the newest bars are fetched
   * and merged in after.
   */
  async show(key: BarsKey): Promise<Instrument> {
    const generation = ++this.generation;
    this.remember();
    const kept = this.cache.get(key);
    if (kept) {
      this.display(key, kept);
      void this.refresh(generation);
      return kept.instrument;
    }
    let response: BarsResponse;
    try {
      response = await fetchBars(key, { limit: this.minBars });
    } catch (error) {
      // The chart on screen stays. Its live feed stopped counting when this load began
      // (a new generation), so it starts again.
      if (generation === this.generation) this.startLive();
      throw error;
    }
    if (generation !== this.generation) return response.instrument;
    this.display(key, response);
    return response.instrument;
  }

  /** Tell the layers the bars again (`onData`), for one that dropped them. */
  resend(): void {
    this.emit();
  }

  /** Keep the bars of these symbols in the page (the owner's list), fetched ahead. */
  keepBars(keys: readonly BarsKey[]): void {
    this.cache.want(keys);
    this.remember(); // the chart's own bars, so they are not fetched again
    void this.cache.fill();
  }

  /** Keep the chart's bars, with live and older history, if its symbol is listed. */
  private remember(): void {
    if (!this.current || !this.instrument) return;
    const { instrument, bars, hasMore } = this;
    this.cache.put(this.current, { instrument, timeframe: this.current.timeframe, bars, has_more: hasMore });
  }

  /** The newest bars for kept ones just drawn; the chart stays as it is if this fails. */
  private async refresh(generation: number): Promise<void> {
    if (!this.current) return;
    try {
      const fresh = await fetchBars(this.current, { limit: this.minBars });
      const first = fresh.bars[0];
      if (generation !== this.generation || !first) return;
      this.bars = withFresh(this.bars, fresh.bars);
      if (this.bars[0] === first) this.hasMore = fresh.has_more; // no older kept bars before it
      this.publish();
    } catch {
      // The live feed reports a lost connection; the kept bars stay.
    }
  }

  private display(key: BarsKey, response: BarsResponse): void {
    const { timeframe } = key;
    this.current = { ...key, symbol: response.instrument.symbol };
    this.bars = [...response.bars]; // the live feed changes these; not the kept copy
    this.hasMore = response.has_more;
    this.crosshair = crosshairKind(timeframe);
    const precision = response.instrument.price_precision;
    this.priceFormat = {
      type: 'custom',
      minMove: 10 ** -precision,
      formatter: (price: number) => formatPrice(price, precision),
    };
    this.series.applyOptions({ priceFormat: this.priceFormat });
    this.instrument = response.instrument;
    this.startLive();
    // A price scale dragged by hand on the last chart would not fit this one.
    this.api.priceScale('right').applyOptions({ autoScale: true });
    this.publish();
    const count = this.bars.length;
    this.api.timeScale().setVisibleLogicalRange({
      from: count - INITIAL_VISIBLE_BARS,
      to: count + this.futureBars + 8,
    });
  }

  /**
   * What the layers drawn on the chart need from it:
   * - `minBars`: keep at least this many bars loaded when history allows
   *   (recursive indicators need bars before the visible range to settle);
   * - `lead`: bars a line needs before its first value, so history loads that much earlier;
   * - `future`: bars drawn past the last candle, kept in view on load.
   */
  setNeeds(needs: { minBars: number; lead: number; future: number }): void {
    this.minBars = Math.min(Math.max(needs.minBars, DEFAULT_BARS), MAX_BARS_PER_REQUEST);
    this.leadBars = needs.lead;
    this.futureBars = needs.future;
    this.ensureMinBars();
  }

  private ensureMinBars(): void {
    if (this.bars.length > 0 && this.bars.length < this.minBars) void this.loadOlder();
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
    this.series.setData(this.bars.map(toCandle));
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
        const fit = fitWithoutSpikes(this.bars, Math.floor(range.from), Math.ceil(range.to));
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
    const bar = this.bars.at(-1);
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

  private startLive(): void {
    this.live?.stop();
    if (!this.current) return;
    const generation = this.generation;
    this.live = new LiveFeed(
      this.current,
      () => this.bars.at(-1)?.time,
      (bar) => {
        if (generation !== this.generation) return;
        const merge = mergeBar(this.bars, bar);
        if (merge === 'ignore') return;
        // A new bar scrolls the chart along when its right edge is in view.
        this.series.update(toCandle(bar), merge === 'history');
        this.updateLastPrice();
        this.emit();
      },
      (mode, detail) => this.onLive?.(mode, detail),
    );
  }

  private publish(): void {
    this.series.setData(this.bars.map(toCandle));
    this.updateLastPrice();
    this.emit();
  }

  /** Tell the layers (indicators, drawings) the bars changed. */
  private emit(): void {
    if (this.current && this.instrument) {
      this.onData?.({
        assetClass: this.current.assetClass,
        bars: this.bars,
        timeframe: this.current.timeframe,
        session: this.current.session,
        instrument: this.instrument,
      });
    }
  }

  private async loadOlder(): Promise<void> {
    const oldest = this.bars[0];
    if (!this.current || !oldest || !this.hasMore || this.loadingOlder) return;
    const generation = this.generation;
    const current = this.current;
    this.loadingOlder = true;
    let loaded = false;
    try {
      const response = await fetchBars(current, { end: oldest.time });
      // Not when another chart was asked for or drawn meanwhile. `generation` alone
      // cannot tell: a request sent while a load was under way carries that load's
      // number, but asked for the bars of the chart that was still on screen.
      if (generation !== this.generation || current !== this.current) return;
      // Only bars before the first one: fresh bars merged in meanwhile may reach further back.
      const first = this.bars[0]?.time ?? Infinity;
      const older = response.bars.filter((bar) => bar.time < first);
      this.hasMore = response.has_more && response.bars.length > 0;
      if (older.length > 0) {
        loaded = true;
        this.bars = [...older, ...this.bars];
        this.publish(); // the visible range stays put
      }
    } catch {
      // Scrolling again retries; the bars already shown stay.
    } finally {
      this.loadingOlder = false;
    }
    // A chart drawn meanwhile could not ask for its own older bars until now.
    if (loaded || current !== this.current) this.ensureMinBars();
  }
}
