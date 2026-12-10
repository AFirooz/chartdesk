// Chart setup, the scale toggle and history loading.

import {
  CandlestickSeries,
  CrosshairMode,
  PriceScaleMode,
  TickMarkType,
  createChart,
  type AutoscaleInfo,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchBars, type AssetClass, type Bar, type Instrument, type Timeframe } from '../api/client';
import { fitWithoutSpikes } from './autoscale';
import { LiveFeed, mergeBar, type LiveMode } from './live';
import { formatPrice } from './price';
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

export interface ChartData {
  assetClass: AssetClass;
  bars: Bar[];
  timeframe: Timeframe;
  instrument: Instrument;
}

export class Chart {
  /** The library objects, for layers that draw on the chart (indicators, drawings). */
  readonly api: IChartApi;
  readonly candles: ISeriesApi<'Candlestick'>;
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
  // Bumped on every show(); responses from an earlier symbol or timeframe are dropped.
  private generation = 0;
  private current?: { assetClass: AssetClass; symbol: string; timeframe: Timeframe };

  constructor(container: HTMLElement) {
    this.api = createChart(container, {
      autoSize: true,
      layout: {
        background: { color: '#131722' },
        textColor: '#d1d4dc',
        fontSize: 11,
        attributionLogo: true, // required by the library's licence; keep on
      },
      grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
      crosshair: { mode: CrosshairMode.Normal },
      // A fixed minimum width, so the chart does not shift sideways when the
      // price labels get shorter or longer as history loads.
      rightPriceScale: { borderColor: '#2a2e39', minimumWidth: 92 },
      timeScale: {
        borderColor: '#2a2e39',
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
    this.candles = this.api.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
      borderVisible: false,
      // Fit the axis without bad-print wicks; the bars themselves are never changed.
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original();
        const range = this.api.timeScale().getVisibleLogicalRange();
        if (!info?.priceRange || !range) return info;
        const fit = fitWithoutSpikes(this.bars, Math.floor(range.from), Math.ceil(range.to));
        if (!fit) return info;
        return { ...info, priceRange: { minValue: fit.min, maxValue: fit.max } };
      },
    });
    this.api.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return;
      const info = this.candles.barsInLogicalRange(range);
      // Lines that need `leadBars` of history would otherwise stop short on screen.
      if (info && info.barsBefore < LOAD_MORE_WHEN_BARS_LEFT + this.leadBars) {
        void this.loadOlder();
      }
    });
  }

  /** Load and display a symbol. Rejects with ApiError; the previous chart stays on failure. */
  async show(assetClass: AssetClass, symbol: string, timeframe: Timeframe): Promise<Instrument> {
    const generation = ++this.generation;
    const response = await fetchBars(assetClass, symbol, timeframe, undefined, this.minBars);
    if (generation !== this.generation) return response.instrument;

    this.current = { assetClass, symbol: response.instrument.symbol, timeframe };
    this.bars = response.bars;
    this.hasMore = response.has_more;
    this.crosshair = crosshairKind(timeframe);
    const precision = response.instrument.price_precision;
    this.candles.applyOptions({
      priceFormat: {
        type: 'custom',
        minMove: 10 ** -precision,
        formatter: (price: number) => formatPrice(price, precision),
      },
    });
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
    return response.instrument;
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

  setLogScale(on: boolean): void {
    this.api.priceScale('right').applyOptions({
      mode: on ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    });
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
        this.candles.update(toCandle(bar), merge === 'history');
        this.emit();
      },
      (mode, detail) => this.onLive?.(mode, detail),
    );
  }

  private publish(): void {
    this.candles.setData(this.bars.map(toCandle));
    this.emit();
  }

  /** Tell the layers (indicators, drawings) the bars changed. */
  private emit(): void {
    if (this.current && this.instrument) {
      this.onData?.({
        assetClass: this.current.assetClass,
        bars: this.bars,
        timeframe: this.current.timeframe,
        instrument: this.instrument,
      });
    }
  }

  private async loadOlder(): Promise<void> {
    const oldest = this.bars[0];
    if (!this.current || !oldest || !this.hasMore || this.loadingOlder) return;
    const generation = this.generation;
    const { assetClass, symbol, timeframe } = this.current;
    this.loadingOlder = true;
    let loaded = false;
    try {
      const response = await fetchBars(assetClass, symbol, timeframe, oldest.time);
      if (generation !== this.generation) return;
      this.hasMore = response.has_more && response.bars.length > 0;
      if (response.bars.length > 0) {
        loaded = true;
        this.bars = [...response.bars, ...this.bars];
        this.publish(); // the visible range stays put
      }
    } catch {
      // Scrolling again retries; the bars already shown stay.
    } finally {
      this.loadingOlder = false;
    }
    if (loaded) this.ensureMinBars();
  }
}
