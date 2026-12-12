// The crosshair's lines, drawn behind everything else on the chart (the library
// draws its own on top, over the candles, lines and drawings). The library still
// tracks the mouse and draws the price and time labels on the axes; only its lines
// are turned off.
//
// One per pane, attached to a series in it: the vertical line crosses every pane,
// the horizontal one only the pane under the mouse.

import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  MouseEventParams,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';

const DASH = [5, 6]; // px on, px off at 1x: the owner's TradingView layout (PLAN.md, Target look)

export class CrosshairLines implements ISeriesPrimitive<Time> {
  private at?: { x: number; y?: number };
  private series?: ISeriesApi<SeriesType>;
  private requestUpdate?: () => void;
  private readonly view: IPrimitivePaneView;

  constructor(
    private readonly chart: IChartApi,
    private readonly color: () => string,
  ) {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const at = this.at;
        if (!at) return;
        target.useBitmapCoordinateSpace(({ context, bitmapSize, horizontalPixelRatio, verticalPixelRatio }) => {
          // Whole device pixels, one wide, so the lines stay sharp.
          const x = Math.round(at.x * horizontalPixelRatio) + 0.5;
          context.strokeStyle = this.color();
          context.lineWidth = 1;
          context.setLineDash(DASH.map((dash) => dash * horizontalPixelRatio));
          context.beginPath();
          context.moveTo(x, 0);
          context.lineTo(x, bitmapSize.height);
          if (at.y !== undefined) {
            const y = Math.round(at.y * verticalPixelRatio) + 0.5;
            context.moveTo(0, y);
            context.lineTo(bitmapSize.width, y);
          }
          context.stroke();
          context.setLineDash([]);
        });
      },
    };
    // 'bottom': under the price bars, the indicator lines and every drawing.
    this.view = { zOrder: () => 'bottom', renderer: () => renderer };
  }

  attached({ series, requestUpdate }: SeriesAttachedParameter<Time>): void {
    this.series = series;
    this.requestUpdate = requestUpdate;
    this.chart.subscribeCrosshairMove(this.move);
  }

  detached(): void {
    this.chart.unsubscribeCrosshairMove(this.move);
    this.series = this.requestUpdate = undefined;
    this.at = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  private readonly move = (param: MouseEventParams<Time>): void => {
    if (!this.series) return;
    const { point, logical, paneIndex } = param;
    // Like the library's own line: on the centre of the bar under the mouse.
    const x =
      logical === undefined ? null : this.chart.timeScale().logicalToCoordinate(Math.round(logical) as Logical);
    let here = false;
    try {
      here = paneIndex === this.series.getPane().paneIndex();
    } catch {
      return; // the series was removed: a listener must never throw, or the chart's later ones do not run
    }
    this.at = point && x !== null ? { x, y: here ? point.y : undefined } : undefined;
    this.requestUpdate?.();
  };
}
