// Draws the drawings on the chart and handles the mouse and keyboard for them:
// placing a new one, selecting, moving it whole or by a handle, Delete and Escape.
// Settings open from the drawing bar's settings button only, not by double-click.
// Which drawings there are, the selection and "hide all" are the set's (set.ts).
//
// One series primitive renders every drawing. Mouse events are taken in the capture
// phase on the chart container, so the chart does not pan while a drawing is being
// placed or dragged.

import {
  PriceScaleMode,
  type IChartApi,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesPrimitive,
  type ISeriesPrimitiveAxisView,
  type Logical,
  type PrimitiveHoveredItem,
  type SeriesAttachedParameter,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import type { ChartContext } from '../chart/chart';
import { formatPrice } from '../chart/price';
import { fixedStep, type Step } from '../chart/step';
import { crosshairKind, formatCrosshair } from '../chart/time';
import { startDrawing } from '../defaults';
import { textOn, theme } from '../theme';
import { PREVIEW_ID, indexToTime, timeToIndex, type Pixel, type Tool, type View } from './geometry';
import type { ToolHost } from './kind';
import { DRAWING_KINDS, kindOf } from './kinds';
import { moveDrawing, priceShift } from './move';
import { DrawingSet } from './set';
import { loadLastStyles, type Anchor, type Drawing, type DrawingKind } from './store';
import { resolveStyle } from './style';

export type ToolName = 'select' | DrawingKind;

/** `original`: the drawing when the mouse went down, which Escape puts back. */
type Drag = { id: string; original: Drawing } & (
  | { mode: 'handle'; handle: number }
  | { mode: 'move'; logical: number; price: number } // the whole drawing; where the mouse went down
);

const HANDLE_RADIUS = 4;
const HANDLE_GRAB = 8;
const NO_STEP = fixedStep(60); // before the first bars arrive

export class DrawingLayer implements ISeriesPrimitive<Time> {
  /** Called when the active tool changes (also back to 'select' after a drawing is placed). */
  onToolChange?: (tool: ToolName) => void;
  /** Called when the drawings, the selection or "hide all" change. */
  onChange?: () => void;

  private tool: ToolName = 'select';
  private readonly set = new DrawingSet(() => this.isLog());
  private pending: Anchor[] = []; // anchors already clicked for the drawing being placed
  private hover?: Anchor; // where the mouse is while placing
  private drag?: Drag;
  private context?: ChartContext;
  private requestUpdate?: () => void;
  private readonly paneView: IPrimitivePaneView;
  /** Each kind's tool; give one only drawings of its own kind. */
  private readonly tools: Record<DrawingKind, Tool<Drawing>>;

  constructor(
    private readonly container: HTMLElement,
    private readonly chart: IChartApi,
    private candles: ISeriesApi<SeriesType>,
  ) {
    this.paneView = {
      zOrder: () => 'top',
      renderer: () => ({
        draw: (target) => {
          target.useMediaCoordinateSpace(({ context }) => this.render(context));
        },
      }),
    };
    const host: ToolHost = { context: () => this.context, redraw: () => this.requestUpdate?.() };
    this.tools = Object.fromEntries(
      DRAWING_KINDS.map((kind) => [kind, kindOf(kind).tool(host)]),
    ) as Record<DrawingKind, Tool<Drawing>>;
    this.set.onChange = () => this.announce();
    candles.attachPrimitive(this);
    container.addEventListener('mousedown', (event) => this.onMouseDown(event), true);
    window.addEventListener('mousemove', (event) => this.onMouseMove(event));
    window.addEventListener('mouseup', () => this.onMouseUp());
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
  }

  // --- public ----------------------------------------------------------------

  /** The chart changed: new bars, or another symbol. Drawings are stored per asset class and symbol. */
  setContext(next: ChartContext): void {
    const previous = this.context;
    this.context = next;
    if (previous?.assetClass !== next.assetClass || previous.symbol !== next.symbol) {
      for (const tool of Object.values(this.tools)) tool.reset?.();
      this.drag = undefined;
      this.pending = [];
      this.set.open(next);
    }
    this.requestUpdate?.();
  }

  list(): readonly Drawing[] {
    return this.set.list();
  }

  /** The chart replaced its price series (a theme with other price bars): follow it. */
  moveTo(series: ISeriesApi<SeriesType>): void {
    this.candles.detachPrimitive(this);
    this.candles = series;
    series.attachPrimitive(this);
  }

  /**
   * The theme or the price scale changed: redraw, and tell the bar and the list. After
   * the log toggle, drawings shown on one scale only appear or go (a gone one is deselected).
   */
  refresh(): void {
    this.set.refresh();
  }

  /** The selected drawing, when it is on screen. */
  current(): Drawing | undefined {
    return this.set.current();
  }

  get allHidden(): boolean {
    return this.set.allHidden;
  }

  /** Replace a drawing (same id), e.g. after its settings were edited. */
  update(next: Drawing): void {
    this.set.update(next, () => this.middleTime());
  }

  /** Select a drawing that is on screen, e.g. from the list: the tool goes back to select. */
  select(id: string): void {
    const drawing = this.set.list().find((item) => item.id === id);
    if (!drawing || !this.set.isVisible(drawing)) return;
    this.setTool('select');
    this.set.select(id);
  }

  /** Delete one drawing, unless it is locked. */
  remove(id: string): void {
    this.set.remove(id);
    this.endDragIfGone();
  }

  /** How many drawings "delete all" would remove: every one that is not locked. */
  deletableCount(): number {
    return this.set.deletableCount();
  }

  /** Delete every drawing on this symbol except the locked ones. */
  removeAll(): void {
    this.set.removeAll();
    this.endDragIfGone();
  }

  /** "Hide all" on this symbol: hides its drawings without touching each one's own hidden setting. */
  setAllHidden(on: boolean): void {
    this.set.setAllHidden(on);
    this.endDragIfGone();
  }

  setTool(tool: ToolName): void {
    this.tool = tool;
    this.pending = [];
    this.hover = undefined;
    if (tool !== 'select') {
      this.set.select(undefined);
      if (this.set.allHidden) this.setAllHidden(false); // a new drawing must be seen
    }
    this.onToolChange?.(tool);
    this.announce();
  }

  /** Short detail for lists: a horizontal line's price, a volume profile's dates. */
  describe(drawing: Drawing): string {
    return kindOf(drawing.kind).describe?.(drawing, this.context?.precision ?? 2) ?? '';
  }

  // --- series primitive ------------------------------------------------------

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdate = param.requestUpdate;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  /** Price labels on the axis, for the kinds that have one (horizontal lines). */
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const precision = this.context?.precision ?? 2;
    return this.set.list().flatMap((drawing) => {
      const price = this.set.isVisible(drawing) ? kindOf(drawing.kind).priceLabel?.(drawing) : undefined;
      if (price === undefined) return [];
      const y = this.candles.priceToCoordinate(price);
      if (y === null) return [];
      const color = resolveStyle(drawing).color;
      return [
        {
          coordinate: () => y,
          text: () => formatPrice(price, precision),
          textColor: () => textOn(color),
          backColor: () => color,
        },
      ];
    });
  }

  /** Date labels on the time axis, for the kinds that have them (volume profiles that ask for dates). */
  timeAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const context = this.context;
    if (!context) return [];
    const view = this.view();
    const kind = crosshairKind(context.timeframe);
    return this.set.list().flatMap((drawing) => {
      if (!this.set.isVisible(drawing)) return [];
      const times = kindOf(drawing.kind).timeLabels?.(drawing, context.step) ?? [];
      return times.flatMap((time) => {
        const x = view.x(time);
        // Off-screen: no label (the axis would pin it to the edge).
        if (x === null || x < 0 || x > view.width) return [];
        return [
          {
            coordinate: () => x,
            text: () => formatCrosshair(time, kind),
            // Quiet, like the crosshair's own date label.
            textColor: () => theme().chart.text,
            backColor: () => theme().chart.crosshairLabel,
          },
        ];
      });
    });
  }

  /** Tells the chart which cursor to show. */
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const at = { x, y };
    const item = (cursorStyle: string): PrimitiveHoveredItem => ({
      cursorStyle,
      externalId: 'drawing',
      zOrder: 'top',
    });
    if (this.tool !== 'select') return item('var(--cross-cursor), crosshair'); // F9: the plot's own cross
    if (this.drag) return item('grabbing');
    if (this.handleAt(at) >= 0) return item('grab');
    const hit = this.drawingAt(at);
    if (!hit) return null;
    return item(hit.locked ? 'pointer' : 'move');
  }

  // --- geometry --------------------------------------------------------------

  private isLog(): boolean {
    return this.chart.priceScale('right').options().mode === PriceScaleMode.Logarithmic;
  }

  private view(): View {
    const timeScale = this.chart.timeScale();
    const { bars, step } = this.context ?? { bars: [], step: NO_STEP };
    return {
      x: (time) => timeScale.logicalToCoordinate(timeToIndex(bars, step, time) as Logical),
      y: (price) => this.candles.priceToCoordinate(price),
      width: timeScale.width(),
      height: this.chart.panes()[0]?.getHeight() ?? this.container.clientHeight - timeScale.height(),
      barWidth: timeScale.options().barSpacing,
    };
  }

  private get step(): Step {
    return this.context?.step ?? NO_STEP;
  }

  /** The open time of the bar in the middle of the screen. */
  private middleTime(): number {
    const range = this.chart.timeScale().getVisibleLogicalRange();
    const bars = this.context?.bars ?? [];
    if (!range || bars.length === 0) return 0;
    return indexToTime(bars, this.step, (range.from + range.to) / 2);
  }

  private position(event: MouseEvent): Pixel {
    const rect = this.container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** Events on the legend or the drawing bar belong to them. */
  private isOverlay(event: MouseEvent): boolean {
    return !!(event.target as Element).closest('.legend, .drawing-bar');
  }

  private inPane(at: Pixel): boolean {
    const view = this.view();
    return at.x >= 0 && at.x < view.width && at.y >= 0 && at.y < view.height;
  }

  /** Fractional bar index and price under a point. */
  private logicalAt(at: Pixel): { logical: number; price: number } | null {
    const logical = this.chart.timeScale().coordinateToLogical(at.x);
    const price = this.candles.coordinateToPrice(at.y);
    return logical === null || price === null ? null : { logical, price };
  }

  private anchorAt(at: Pixel): Anchor | null {
    if (!this.context || this.context.bars.length === 0) return null;
    const point = this.logicalAt(at);
    if (!point) return null;
    return { time: indexToTime(this.context.bars, this.context.step, point.logical), price: point.price };
  }

  /** Index of the selected drawing's handle under the point, or -1. Locked: none. */
  private handleAt(at: Pixel): number {
    const drawing = this.set.current();
    if (!drawing || drawing.locked) return -1;
    return this.tools[drawing.kind]
      .handles(drawing, this.view())
      .findIndex((handle) => Math.hypot(handle.x - at.x, handle.y - at.y) <= HANDLE_GRAB);
  }

  /** The topmost visible drawing under the point. */
  private drawingAt(at: Pixel): Drawing | undefined {
    const view = this.view();
    return this.set
      .list()
      .findLast((drawing) => this.set.isVisible(drawing) && this.tools[drawing.kind].hit(drawing, view, at));
  }

  // --- events ----------------------------------------------------------------

  private onMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || this.isOverlay(event)) return;
    const at = this.position(event);
    if (!this.inPane(at)) return; // the axes keep their own behaviour
    // A click on the chart leaves a text field (the notes, the search), which
    // preventDefault below would not, so Delete then deletes the drawing.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches('input, textarea, select')) focused.blur();

    if (this.tool !== 'select') {
      event.stopPropagation();
      const anchor = this.anchorAt(at);
      if (!anchor) return;
      this.pending.push(anchor);
      if (this.pending.length === this.tools[this.tool].clicks) {
        const created = this.tools[this.tool].create(crypto.randomUUID(), this.pending, this.step);
        this.setTool('select');
        this.set.add(withLastStyles(created));
      }
      this.requestUpdate?.();
      return;
    }

    const handle = this.handleAt(at);
    const hit = handle >= 0 ? this.set.current() : this.drawingAt(at);
    if (hit && !hit.locked) {
      if (handle >= 0) this.drag = { mode: 'handle', id: hit.id, original: hit, handle };
      else {
        const point = this.logicalAt(at);
        if (point) this.drag = { mode: 'move', id: hit.id, original: hit, ...point };
      }
    }
    if (this.drag) {
      // Only a drag is kept from the chart; otherwise it pans as usual (also on a
      // locked drawing).
      event.stopPropagation();
      event.preventDefault(); // no text selection while dragging
    }
    this.set.select(hit?.id); // empty space deselects
  }

  private onMouseMove(event: MouseEvent): void {
    if (!this.drag && this.tool === 'select') return;
    const at = this.position(event);
    const drag = this.drag;
    if (drag?.mode === 'handle') {
      const anchor = this.anchorAt(at);
      if (anchor) {
        this.set.move(drag.id, (drawing) =>
          this.tools[drawing.kind].moveHandle(drawing, drag.handle, anchor, this.step),
        );
      }
    } else if (drag?.mode === 'move') {
      const point = this.logicalAt(at);
      if (point && this.context) {
        const { bars, step } = this.context;
        const moved = Math.round(point.logical - drag.logical);
        const { original } = drag;
        const shift = kindOf(original.kind).limitShift?.(original, bars, step, moved) ?? moved;
        const shiftTime =
          shift === 0
            ? null
            : (time: number): number => indexToTime(bars, step, timeToIndex(bars, step, time) + shift);
        const shiftPrice = priceShift(this.isLog() ? 'log' : 'linear', drag.price, point.price);
        this.set.move(drag.id, () => moveDrawing(drag.original, shiftTime, shiftPrice, step));
      }
    } else {
      this.hover = this.inPane(at) ? (this.anchorAt(at) ?? undefined) : undefined;
    }
    this.requestUpdate?.();
  }

  private onMouseUp(): void {
    if (!this.drag) return;
    this.drag = undefined;
    this.set.save();
  }

  private onKeyDown(event: KeyboardEvent): void {
    const target = event.target as Element;
    // A dialog handles its own keys. In a text field only Escape is ours, so one
    // press both leaves the field and cancels the drawing; Delete edits the text.
    if (target.closest('dialog')) return;
    if (target.closest('input, select, textarea') && event.key !== 'Escape') return;
    if (event.key === 'Escape') {
      if (this.drag) this.cancelDrag();
      else if (this.tool !== 'select') this.setTool('select'); // cancels a drawing in progress
      else this.set.select(undefined);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      const selected = this.set.current();
      if (selected) this.remove(selected.id);
    }
  }

  /** The drawing goes back to where the drag began and stays selected. Nothing is saved. */
  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    this.set.move(drag.id, () => drag.original);
  }

  /** A drag ends when its drawing is no longer the selected one on screen (deleted, or hidden). */
  private endDragIfGone(): void {
    if (this.drag && this.set.current()?.id !== this.drag.id) this.drag = undefined;
  }

  /** The set or the tool changed: redraw, tell listeners. */
  private announce(): void {
    this.requestUpdate?.();
    this.onChange?.();
  }

  // --- rendering -------------------------------------------------------------

  private render(context: CanvasRenderingContext2D): void {
    const view = this.view();
    for (const drawing of this.set.list()) {
      if (this.set.isVisible(drawing)) this.tools[drawing.kind].draw(context, drawing, view);
    }

    // The drawing being placed follows the mouse.
    if (this.tool !== 'select' && this.hover) {
      const tool = this.tools[this.tool];
      const anchors = [...this.pending, this.hover];
      if (anchors.length === tool.clicks) {
        const preview = tool.create(PREVIEW_ID, anchors, this.step);
        context.globalAlpha = 0.6;
        tool.draw(context, withLastStyles(preview), view);
        context.globalAlpha = 1;
      }
    }

    const selected = this.set.current();
    if (!selected) return;
    if (selected.locked) return; // no handles, and no lock mark (owner's choice)
    const handles = this.tools[selected.kind].handles(selected, view);
    context.fillStyle = theme().chart.background;
    context.strokeStyle = theme().handle;
    context.lineWidth = 1.5;
    for (const handle of handles) {
      context.beginPath();
      context.arc(handle.x, handle.y, HANDLE_RADIUS, 0, 2 * Math.PI);
      context.fill();
      context.stroke();
    }
  }
}

/** A new drawing: the tool's saved default, else the theme's colour with its last width and line style. */
function withLastStyles(drawing: Drawing): Drawing {
  return startDrawing(drawing, loadLastStyles()[drawing.kind]);
}
