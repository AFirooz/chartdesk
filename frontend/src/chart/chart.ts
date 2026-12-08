// Chart setup, the scale toggle and history loading.

import {
  CandlestickSeries,
  CrosshairMode,
  PriceScaleMode,
  TickMarkType,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchBars, type AssetClass, type Bar, type Instrument, type Timeframe } from '../api/client';
import { formatCrosshair, formatTick, type TickKind } from './time';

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

export class Chart {
  private readonly chart: IChartApi;
  private readonly series: ISeriesApi<'Candlestick'>;
  private bars: Bar[] = [];
  private hasMore = false;
  private loadingOlder = false;
  private dateOnly = false;
  // Bumped on every show(); responses from an earlier symbol or timeframe are dropped.
  private generation = 0;
  private current?: { assetClass: AssetClass; symbol: string; timeframe: Timeframe };

  constructor(container: HTMLElement) {
    this.chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { color: '#131722' },
        textColor: '#d1d4dc',
        fontSize: 11,
        attributionLogo: true, // required by the library's licence; keep on
      },
      grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#2a2e39' },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 8,
        tickMarkFormatter: (time: Time, type: TickMarkType) =>
          formatTick(time as number, TICK_KINDS[type]),
      },
      localization: {
        timeFormatter: (time: Time) => formatCrosshair(time as number, this.dateOnly),
      },
    });
    this.series = this.chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
      borderVisible: false,
    });
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return;
      const info = this.series.barsInLogicalRange(range);
      if (info && info.barsBefore < LOAD_MORE_WHEN_BARS_LEFT) void this.loadOlder();
    });
  }

  /** Load and display a symbol. Rejects with ApiError; the previous chart stays on failure. */
  async show(assetClass: AssetClass, symbol: string, timeframe: Timeframe): Promise<Instrument> {
    const generation = ++this.generation;
    const response = await fetchBars(assetClass, symbol, timeframe);
    if (generation !== this.generation) return response.instrument;

    this.current = { assetClass, symbol: response.instrument.symbol, timeframe };
    this.bars = response.bars;
    this.hasMore = response.has_more;
    this.dateOnly = timeframe === '1d' || timeframe === '1w';
    const precision = response.instrument.price_precision;
    this.series.applyOptions({
      priceFormat: { type: 'price', precision, minMove: 10 ** -precision },
    });
    this.series.setData(this.bars.map(toCandle));
    const count = this.bars.length;
    this.chart.timeScale().setVisibleLogicalRange({
      from: count - INITIAL_VISIBLE_BARS,
      to: count + 8,
    });
    return response.instrument;
  }

  setLogScale(on: boolean): void {
    this.chart.priceScale('right').applyOptions({
      mode: on ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    });
  }

  private async loadOlder(): Promise<void> {
    const oldest = this.bars[0];
    if (!this.current || !oldest || !this.hasMore || this.loadingOlder) return;
    const generation = this.generation;
    const { assetClass, symbol, timeframe } = this.current;
    this.loadingOlder = true;
    try {
      const response = await fetchBars(assetClass, symbol, timeframe, oldest.time);
      if (generation !== this.generation) return;
      this.hasMore = response.has_more && response.bars.length > 0;
      if (response.bars.length > 0) {
        this.bars = [...response.bars, ...this.bars];
        this.series.setData(this.bars.map(toCandle)); // the visible range stays put
      }
    } catch {
      // Scrolling again retries; the bars already shown stay.
    } finally {
      this.loadingOlder = false;
    }
  }
}
