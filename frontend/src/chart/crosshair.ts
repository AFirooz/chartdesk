// The crosshair's lines, drawn behind everything else on the chart (the library
// draws its own on top, over the candles, lines and drawings). The library still
// tracks the mouse and draws the price and time labels on the axes; only its lines
// are turned off.

import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  Logical,
  MouseEventParams,
  Time,
} from "lightweight-charts";

const DASH = [6, 6]; // the library's large dashes, in pixels at 1x

export class CrosshairLines implements ISeriesPrimitive<Time> {
  private at?: { x: number; y: number };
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
        target.useBitmapCoordinateSpace(
          ({
            context,
            bitmapSize,
            horizontalPixelRatio,
            verticalPixelRatio,
          }) => {
            // Whole device pixels, one wide, so the lines stay sharp.
            const x = Math.round(at.x * horizontalPixelRatio) + 0.5;
            const y = Math.round(at.y * verticalPixelRatio) + 0.5;
            context.strokeStyle = this.color();
            context.lineWidth = 1;
            context.setLineDash(
              DASH.map((dash) => dash * horizontalPixelRatio),
            );
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x, bitmapSize.height);
            context.moveTo(0, y);
            context.lineTo(bitmapSize.width, y);
            context.stroke();
            context.setLineDash([]);
          },
        );
      },
    };
    // 'bottom': under the price bars, the indicator lines and every drawing.
    this.view = { zOrder: () => "bottom", renderer: () => renderer };
    chart.subscribeCrosshairMove((param) => this.move(param));
  }

  attached({ requestUpdate }: { requestUpdate: () => void }): void {
    this.requestUpdate = requestUpdate;
  }

  detached(): void {
    this.requestUpdate = undefined;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }

  private move(param: MouseEventParams<Time>): void {
    const { point, logical } = param;
    // Like the library's own line: on the centre of the bar under the mouse.
    const x =
      logical === undefined
        ? null
        : this.chart
            .timeScale()
            .logicalToCoordinate(Math.round(logical) as Logical);
    this.at = point && x !== null ? { x, y: point.y } : undefined;
    this.requestUpdate?.();
  }
}
