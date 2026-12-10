// Shaded area between two lines (the Ichimoku cloud): green where the first line
// is above the second, red where it is below. The same in every theme. A series primitive, because the
// library has no fill-between-lines series.

import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
  UTCTimestamp,
} from 'lightweight-charts';
import type { Point } from './common';

const ABOVE = 'rgba(76, 175, 80, 0.14)';
const BELOW = 'rgba(244, 67, 54, 0.14)';

interface Pair {
  time: number;
  a: number;
  b: number;
}

// Pixel positions of one pair. y grows downwards, so "a above b" means ya < yb.
interface Pixel {
  x: number;
  ya: number;
  yb: number;
}

export class CloudPrimitive implements ISeriesPrimitive<Time> {
  private pairs: Pair[] = [];
  private pixels: (Pixel | null)[] = [];
  private visible = true;
  private chart?: IChartApi;
  private series?: ISeriesApi<SeriesType>;
  private requestUpdate?: () => void;
  private readonly view: IPrimitivePaneView;

  constructor() {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.draw(context, mediaSize.width);
        });
      },
    };
    this.view = { zOrder: () => 'bottom', renderer: () => renderer };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = this.series = this.requestUpdate = undefined;
  }

  /** Both lines must use the same times where they overlap. */
  setData(a: Point[], b: Point[], visible: boolean): void {
    const other = new Map(b.map((point) => [point.time, point.value]));
    this.pairs = [];
    for (const point of a) {
      const value = other.get(point.time);
      if (value !== undefined) this.pairs.push({ time: point.time, a: point.value, b: value });
    }
    this.visible = visible;
    this.requestUpdate?.();
  }

  updateAllViews(): void {
    const { chart, series } = this;
    if (!chart || !series) return;
    const timeScale = chart.timeScale();
    this.pixels = this.pairs.map((pair) => {
      const x = timeScale.timeToCoordinate(pair.time as UTCTimestamp);
      const ya = series.priceToCoordinate(pair.a);
      const yb = series.priceToCoordinate(pair.b);
      return x === null || ya === null || yb === null ? null : { x, ya, yb };
    });
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.visible ? [this.view] : [];
  }

  private draw(context: CanvasRenderingContext2D, width: number): void {
    const above = new Path2D();
    const below = new Path2D();
    for (let i = 1; i < this.pixels.length; i++) {
      const p = this.pixels[i - 1];
      const q = this.pixels[i];
      if (!p || !q || q.x < 0 || p.x > width) continue;
      const dp = p.ya - p.yb;
      const dq = q.ya - q.yb;
      if (dp * dq >= 0) {
        quad(dp + dq <= 0 ? above : below, p.x, p.ya, p.yb, q.x, q.ya, q.yb);
      } else {
        // The lines cross inside this step: split at the crossing point.
        const t = dp / (dp - dq);
        const x = p.x + t * (q.x - p.x);
        const y = p.ya + t * (q.ya - p.ya);
        quad(dp < 0 ? above : below, p.x, p.ya, p.yb, x, y, y);
        quad(dq < 0 ? above : below, x, y, y, q.x, q.ya, q.yb);
      }
    }
    context.fillStyle = ABOVE;
    context.fill(above);
    context.fillStyle = BELOW;
    context.fill(below);
  }
}

function quad(
  path: Path2D,
  x0: number,
  a0: number,
  b0: number,
  x1: number,
  a1: number,
  b1: number,
): void {
  path.moveTo(x0, a0);
  path.lineTo(x1, a1);
  path.lineTo(x1, b1);
  path.lineTo(x0, b0);
  path.closePath();
}
