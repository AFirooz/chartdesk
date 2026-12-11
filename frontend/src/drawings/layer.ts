// Draws the drawings on the chart and handles the mouse and keyboard for them:
// placing a new one, selecting, moving it whole or by a handle, Delete and Escape.
// Settings open from the drawing bar's settings button only, not by double-click.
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
import type { AssetClass, Bar, Session, Timeframe } from '../api/client';
import { formatPrice } from '../chart/price';
import { fixedStep, type Step } from '../chart/step';
import { crosshairKind, formatCrosshair } from '../chart/time';
import { startDrawing } from '../defaults';
import { textOn, theme } from '../theme';
import { boxTool } from './box';
import { ProfileCache, createFrvpTool, pinShift } from './frvp';
import { indexToTime, timeToIndex, type Pixel, type Tool, type View } from './geometry';
import { hlineTool } from './hline';
import { lineTool } from './line';
import { moveDrawing, priceShift } from './move';
import {
  loadAllHidden,
  loadDrawings,
  loadLastStyles,
  saveAllHidden,
  saveDrawings,
  saveLastStyle,
  shownOnScale,
  type Anchor,
  type Drawing,
  type DrawingKind,
} from './store';
import { resolveStyle } from './style';

export type ToolName = 'select' | DrawingKind;

type Tools = { [K in DrawingKind]: Tool<Extract<Drawing, { kind: K }>> };

type Drag =
  | { mode: 'handle'; id: string; handle: number }
  // Moving the whole drawing: where the mouse went down, and the drawing then.
  | { mode: 'move'; id: string; logical: number; price: number; original: Drawing };

const HANDLE_RADIUS = 4;
const HANDLE_GRAB = 8;
const NO_STEP = fixedStep(60); // before the first bars arrive

export interface DrawingContext {
  assetClass: AssetClass;
  symbol: string;
  bars: Bar[];
  step: Step; // moves by the chart's bars
  timeframe: Timeframe;
  session: Session; // the volume profile counts the same trading hours as the bars
  precision: number;
}

export class DrawingLayer implements ISeriesPrimitive<Time> {
  /** Called when the active tool changes (also back to 'select' after a drawing is placed). */
  onToolChange?: (tool: ToolName) => void;
  /** Called when the drawings, the selection or "hide all" change. */
  onChange?: () => void;

  private tool: ToolName = 'select';
  private drawings: Drawing[] = [];
  private selected?: string;
  private pending: Anchor[] = []; // anchors already clicked for the drawing being placed
  private hover?: Anchor; // where the mouse is while placing
  private drag?: Drag;
  private hiddenAll = false;
  private context?: DrawingContext;
  private requestUpdate?: () => void;
  private readonly paneView: IPrimitivePaneView;
  private readonly profiles = new ProfileCache(
    () => this.context,
    () => this.requestUpdate?.(),
  );
  private readonly tools: Tools = {
    line: lineTool,
    hline: hlineTool,
    box: boxTool,
    frvp: createFrvpTool(this.profiles, () => this.context?.bars ?? []),
  };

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
    candles.attachPrimitive(this);
    container.addEventListener('mousedown', (event) => this.onMouseDown(event), true);
    window.addEventListener('mousemove', (event) => this.onMouseMove(event));
    window.addEventListener('mouseup', () => this.onMouseUp());
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
  }

  // --- public ----------------------------------------------------------------

  /** New bars, or a new symbol. Drawings are stored per asset class and symbol. */
  setContext(next: DrawingContext): void {
    const previous = this.context;
    this.context = next;
    if (previous?.assetClass !== next.assetClass || previous.symbol !== next.symbol) {
      this.drawings = loadDrawings(next.assetClass, next.symbol);
      this.hiddenAll = loadAllHidden(next.assetClass, next.symbol);
      this.profiles.clear();
      this.selected = this.drag = undefined;
      this.pending = [];
      this.changed(false);
    }
    this.requestUpdate?.();
  }

  list(): readonly Drawing[] {
    return this.drawings;
  }

  /** The chart replaced its price series (a theme with other price bars): follow it. */
  moveTo(series: ISeriesApi<SeriesType>): void {
    this.candles.detachPrimitive(this);
    this.candles = series;
    series.attachPrimitive(this);
  }

  /** Redraw in the current theme, and tell the bar and list to refresh their colours. */
  restyle(): void {
    this.changed(false);
  }

  /** After the log toggle: drawings shown on one scale only appear or go (a gone one is deselected). */
  scaleChanged(): void {
    this.changed(false);
  }

  /** The selected drawing, when it is on screen. */
  current(): Drawing | undefined {
    return this.selectedDrawing();
  }

  get allHidden(): boolean {
    return this.hiddenAll;
  }

  /** Replace a drawing (same id), e.g. after its settings were edited. */
  update(next: Drawing): void {
    const previous = this.drawings.find((drawing) => drawing.id === next.id);
    if (!previous) return;
    if (next.kind === 'hline' && next.extend === 'right' && next.time === undefined) {
      next = { ...next, time: this.middleTime() }; // drawn before rays existed
    }
    if (JSON.stringify(previous.style) !== JSON.stringify(next.style)) {
      saveLastStyle(next.kind, next.style);
    }
    this.drawings = this.drawings.map((drawing) => (drawing.id === next.id ? next : drawing));
    this.changed();
  }

  select(id: string): void {
    const drawing = this.drawings.find((item) => item.id === id);
    if (!drawing || !this.isVisible(drawing)) return;
    this.setTool('select');
    this.selected = id;
    this.changed(false);
  }

  /** Delete one drawing, unless it is locked. */
  remove(id: string): void {
    const drawing = this.drawings.find((item) => item.id === id);
    if (!drawing || drawing.locked) return;
    this.drawings = this.drawings.filter((item) => item.id !== id);
    if (this.selected === id) this.selected = this.drag = undefined;
    this.changed();
  }

  /** How many drawings "delete all" would remove: every one that is not locked. */
  deletableCount(): number {
    return this.drawings.filter((drawing) => !drawing.locked).length;
  }

  /** Delete every drawing on this symbol except the locked ones. */
  removeAll(): void {
    this.drawings = this.drawings.filter((drawing) => drawing.locked);
    if (!this.selectedDrawing()) this.selected = this.drag = undefined;
    this.changed();
  }

  /** "Hide all" on this symbol: hides its drawings without touching each one's own hidden setting. */
  setAllHidden(on: boolean): void {
    this.hiddenAll = on;
    if (this.context) saveAllHidden(this.context.assetClass, this.context.symbol, on);
    if (on) this.selected = this.drag = undefined;
    this.changed(false);
  }

  setTool(tool: ToolName): void {
    this.tool = tool;
    this.pending = [];
    this.hover = undefined;
    if (tool !== 'select') {
      this.selected = undefined;
      if (this.hiddenAll) this.setAllHidden(false); // a new drawing must be seen
    }
    this.onToolChange?.(tool);
    this.changed(false);
  }

  /** Short detail for lists: a horizontal line's price, a volume profile's dates. */
  describe(drawing: Drawing): string {
    if (drawing.kind === 'hline') return formatPrice(drawing.price, this.context?.precision ?? 2);
    if (drawing.kind === 'frvp') {
      const date = (time: number): string => new Date(time * 1000).toISOString().slice(0, 10);
      return `${date(drawing.start)} to ${date(drawing.end - 1)}`;
    }
    return '';
  }

  // --- series primitive ------------------------------------------------------

  attached(param: SeriesAttachedParameter<Time>): void {
    this.requestUpdate = param.requestUpdate;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  /** Price labels on the axis for horizontal lines. */
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const precision = this.context?.precision ?? 2;
    return this.drawings.flatMap((drawing) => {
      if (drawing.kind !== 'hline' || !this.isVisible(drawing)) return [];
      const y = this.candles.priceToCoordinate(drawing.price);
      if (y === null) return [];
      const color = resolveStyle(drawing).color;
      return [
        {
          coordinate: () => y,
          text: () => formatPrice(drawing.price, precision),
          textColor: () => textOn(color),
          backColor: () => color,
        },
      ];
    });
  }

  /** Date labels on the time axis for volume profiles that ask for them: first and last bar. */
  timeAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const context = this.context;
    if (!context) return [];
    const view = this.view();
    const kind = crosshairKind(context.timeframe);
    return this.drawings.flatMap((drawing) => {
      if (drawing.kind !== 'frvp' || !drawing.dates || !this.isVisible(drawing)) return [];
      return [drawing.start, context.step.add(drawing.end, -1)].flatMap((time) => {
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
      log: this.isLog(),
    };
  }

  private toolOf(kind: DrawingKind): Tool<Drawing> {
    return this.tools[kind] as unknown as Tool<Drawing>;
  }

  private get step(): Step {
    return this.context?.step ?? NO_STEP;
  }

  private isVisible(drawing: Drawing): boolean {
    return !this.hiddenAll && !drawing.hidden && shownOnScale(drawing, this.isLog());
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

  private selectedDrawing(): Drawing | undefined {
    const drawing = this.drawings.find((item) => item.id === this.selected);
    return drawing && this.isVisible(drawing) ? drawing : undefined;
  }

  /** Index of the selected drawing's handle under the point, or -1. Locked: none. */
  private handleAt(at: Pixel): number {
    const drawing = this.selectedDrawing();
    if (!drawing || drawing.locked) return -1;
    return this.toolOf(drawing.kind)
      .handles(drawing, this.view())
      .findIndex((handle) => Math.hypot(handle.x - at.x, handle.y - at.y) <= HANDLE_GRAB);
  }

  /** The topmost visible drawing under the point. */
  private drawingAt(at: Pixel): Drawing | undefined {
    const view = this.view();
    return this.drawings.findLast(
      (drawing) => this.isVisible(drawing) && this.toolOf(drawing.kind).hit(drawing, view, at),
    );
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
        const created = this.toolOf(this.tool).create(crypto.randomUUID(), this.pending, this.step);
        const drawing = withLastStyles(created);
        this.drawings.push(drawing);
        this.setTool('select');
        this.selected = drawing.id;
        this.changed();
      }
      this.requestUpdate?.();
      return;
    }

    const handle = this.handleAt(at);
    const hit = handle >= 0 ? this.selectedDrawing() : this.drawingAt(at);
    this.selected = hit?.id; // empty space deselects
    if (hit && !hit.locked) {
      if (handle >= 0) this.drag = { mode: 'handle', id: hit.id, handle };
      else {
        const point = this.logicalAt(at);
        if (point) this.drag = { mode: 'move', id: hit.id, ...point, original: hit };
      }
    }
    if (this.drag) {
      // Only a drag is kept from the chart; otherwise it pans as usual (also on a
      // locked drawing).
      event.stopPropagation();
      event.preventDefault(); // no text selection while dragging
    }
    this.changed(false);
  }

  private onMouseMove(event: MouseEvent): void {
    if (!this.drag && this.tool === 'select') return;
    const at = this.position(event);
    const drag = this.drag;
    if (drag?.mode === 'handle') {
      const anchor = this.anchorAt(at);
      if (anchor) {
        this.replace(drag.id, (drawing) =>
          this.toolOf(drawing.kind).moveHandle(drawing, drag.handle, anchor, this.step),
        );
      }
    } else if (drag?.mode === 'move') {
      const point = this.logicalAt(at);
      if (point && this.context) {
        const { bars, step } = this.context;
        const moved = Math.round(point.logical - drag.logical);
        // A volume profile stays on the loaded bars.
        const shift =
          drag.original.kind === 'frvp' ? pinShift(drag.original, bars, step, moved) : moved;
        const shiftTime =
          shift === 0
            ? null
            : (time: number): number => indexToTime(bars, step, timeToIndex(bars, step, time) + shift);
        const shiftPrice = priceShift(this.isLog() ? 'log' : 'linear', drag.price, point.price);
        this.replace(drag.id, () => moveDrawing(drag.original, shiftTime, shiftPrice, step));
      }
    } else {
      this.hover = this.inPane(at) ? (this.anchorAt(at) ?? undefined) : undefined;
    }
    this.requestUpdate?.();
  }

  private onMouseUp(): void {
    if (!this.drag) return;
    this.drag = undefined;
    this.changed();
  }

  private onKeyDown(event: KeyboardEvent): void {
    const target = event.target as Element;
    // A dialog handles its own keys. In a text field only Escape is ours, so one
    // press both leaves the field and cancels the drawing; Delete edits the text.
    if (target.closest('dialog')) return;
    if (target.closest('input, select, textarea') && event.key !== 'Escape') return;
    if (event.key === 'Escape') {
      if (this.tool !== 'select') this.setTool('select'); // cancels a drawing in progress
      else {
        this.selected = undefined;
        this.changed(false);
      }
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && this.selected) {
      this.remove(this.selected);
    }
  }

  private replace(id: string, change: (drawing: Drawing) => Drawing): void {
    this.drawings = this.drawings.map((drawing) => (drawing.id === id ? change(drawing) : drawing));
    this.onChange?.();
  }

  /** After any change: save (unless only the view changed), redraw, tell listeners. */
  private changed(save = true): void {
    if (save && this.context) saveDrawings(this.context.assetClass, this.context.symbol, this.drawings);
    if (this.selected && !this.selectedDrawing()) this.selected = undefined;
    this.requestUpdate?.();
    this.onChange?.();
  }

  // --- rendering -------------------------------------------------------------

  private render(context: CanvasRenderingContext2D): void {
    const view = this.view();
    for (const drawing of this.drawings) {
      if (this.isVisible(drawing)) this.toolOf(drawing.kind).draw(context, drawing, view);
    }

    // The drawing being placed follows the mouse.
    if (this.tool !== 'select' && this.hover) {
      const tool = this.toolOf(this.tool);
      const anchors = [...this.pending, this.hover];
      if (anchors.length === tool.clicks) {
        const preview = tool.create('preview', anchors, this.step);
        context.globalAlpha = 0.6;
        tool.draw(context, withLastStyles(preview), view);
        context.globalAlpha = 1;
      }
    }

    const selected = this.selectedDrawing();
    if (!selected) return;
    if (selected.locked) return; // no handles, and no lock mark (owner's choice)
    const handles = this.toolOf(selected.kind).handles(selected, view);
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
