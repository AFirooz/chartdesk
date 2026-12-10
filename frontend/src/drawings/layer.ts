// Draws the drawings on the chart and handles the mouse and keyboard for them:
// placing a new one, selecting, dragging a handle, Delete and Escape.
//
// One series primitive renders every drawing. Mouse events are taken in the capture
// phase on the chart container, so the chart does not pan while a drawing is being
// placed or dragged.

import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  Logical,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import type { AssetClass, Bar } from '../api/client';
import { formatPrice } from '../chart/price';
import { fixedStep, type Step } from '../chart/step';
import { boxTool } from './box';
import { ProfileCache, createFrvpTool } from './frvp';
import { COLOR, indexToTime, timeToIndex, type Pixel, type Tool, type View } from './geometry';
import { hlineTool } from './hline';
import { lineTool } from './line';
import {
  loadDrawings,
  saveDrawings,
  type Anchor,
  type Drawing,
  type DrawingKind,
} from './store';

export type ToolName = 'select' | DrawingKind;

type Tools = { [K in DrawingKind]: Tool<Extract<Drawing, { kind: K }>> };

const HANDLE_RADIUS = 4;
const NO_STEP = fixedStep(60); // before the first bars arrive
const HANDLE_GRAB = 8;

export interface DrawingContext {
  assetClass: AssetClass;
  symbol: string;
  bars: Bar[];
  step: Step; // moves by the chart's bars
  precision: number;
}

export class DrawingLayer implements ISeriesPrimitive<Time> {
  /** Called when the active tool changes (also back to 'select' after a drawing is placed). */
  onToolChange?: (tool: ToolName) => void;
  /** Called when a drawing is double-clicked. */
  onEdit?: (drawing: Drawing) => void;

  private tool: ToolName = 'select';
  private drawings: Drawing[] = [];
  private selected?: string;
  private pending: Anchor[] = []; // anchors already clicked for the drawing being placed
  private hover?: Anchor; // where the mouse is while placing
  private drag?: { id: string; handle: number };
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
    frvp: createFrvpTool(this.profiles),
  };

  constructor(
    private readonly container: HTMLElement,
    private readonly chart: IChartApi,
    private readonly candles: ISeriesApi<'Candlestick'>,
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
    container.addEventListener('dblclick', (event) => {
      const hit = this.drawingAt(this.position(event));
      if (hit) this.onEdit?.(hit);
    });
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
      this.profiles.clear();
      this.selected = this.drag = undefined;
      this.pending = [];
    }
    this.requestUpdate?.();
  }

  /** Replace a drawing (same id), e.g. after its options were edited. */
  update(next: Drawing): void {
    this.drawings = this.drawings.map((drawing) => (drawing.id === next.id ? next : drawing));
    this.save();
    this.requestUpdate?.();
  }

  setTool(tool: ToolName): void {
    this.tool = tool;
    this.pending = [];
    this.hover = undefined;
    if (tool !== 'select') this.selected = undefined;
    this.onToolChange?.(tool);
    this.requestUpdate?.();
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
      if (drawing.kind !== 'hline') return [];
      const y = this.candles.priceToCoordinate(drawing.price);
      if (y === null) return [];
      return [
        {
          coordinate: () => y,
          text: () => formatPrice(drawing.price, precision),
          textColor: () => '#ffffff',
          backColor: () => COLOR,
        },
      ];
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
    if (this.tool !== 'select') return item('crosshair');
    if (this.drag || this.handleAt(at) >= 0) return item('grabbing');
    return this.drawingAt(at) ? item('pointer') : null;
  }

  // --- geometry --------------------------------------------------------------

  private view(): View {
    const timeScale = this.chart.timeScale();
    const { bars, step } = this.context ?? { bars: [], step: NO_STEP };
    return {
      x: (time) => timeScale.logicalToCoordinate(timeToIndex(bars, step, time) as Logical),
      y: (price) => this.candles.priceToCoordinate(price),
      width: timeScale.width(),
      height: this.container.clientHeight - timeScale.height(),
      barWidth: timeScale.options().barSpacing,
    };
  }

  private toolOf(kind: DrawingKind): Tool<Drawing> {
    return this.tools[kind] as unknown as Tool<Drawing>;
  }

  private get step(): Step {
    return this.context?.step ?? NO_STEP;
  }

  private position(event: MouseEvent): Pixel {
    const rect = this.container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private inPane(at: Pixel): boolean {
    const view = this.view();
    return at.x >= 0 && at.x < view.width && at.y >= 0 && at.y < view.height;
  }

  private anchorAt(at: Pixel): Anchor | null {
    if (!this.context || this.context.bars.length === 0) return null;
    const logical = this.chart.timeScale().coordinateToLogical(at.x);
    const price = this.candles.coordinateToPrice(at.y);
    if (logical === null || price === null) return null;
    return { time: indexToTime(this.context.bars, this.context.step, logical), price };
  }

  private selectedDrawing(): Drawing | undefined {
    return this.drawings.find((drawing) => drawing.id === this.selected);
  }

  /** Index of the selected drawing's handle under the point, or -1. */
  private handleAt(at: Pixel): number {
    const drawing = this.selectedDrawing();
    if (!drawing) return -1;
    return this.toolOf(drawing.kind)
      .handles(drawing, this.view())
      .findIndex((handle) => Math.hypot(handle.x - at.x, handle.y - at.y) <= HANDLE_GRAB);
  }

  /** The topmost drawing under the point. */
  private drawingAt(at: Pixel): Drawing | undefined {
    const view = this.view();
    return this.drawings.findLast((drawing) => this.toolOf(drawing.kind).hit(drawing, view, at));
  }

  // --- events ----------------------------------------------------------------

  private onMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || (event.target as Element).closest('.legend')) return;
    const at = this.position(event);
    if (!this.inPane(at)) return; // the axes keep their own behaviour

    if (this.tool !== 'select') {
      event.stopPropagation();
      const anchor = this.anchorAt(at);
      if (!anchor) return;
      this.pending.push(anchor);
      if (this.pending.length === this.tools[this.tool].clicks) {
        const drawing = this.toolOf(this.tool).create(crypto.randomUUID(), this.pending, this.step);
        this.drawings.push(drawing);
        this.save();
        this.setTool('select');
        this.selected = drawing.id;
      }
      this.requestUpdate?.();
      return;
    }

    const handle = this.handleAt(at);
    const hit = handle >= 0 ? this.selectedDrawing() : this.drawingAt(at);
    this.selected = hit?.id; // empty space deselects
    // A horizontal line has a single value, so it drags from anywhere along it.
    if (hit && handle >= 0) this.drag = { id: hit.id, handle };
    else if (hit?.kind === 'hline') this.drag = { id: hit.id, handle: 0 };
    if (this.drag) {
      // Only a drag is kept from the chart; otherwise it pans as usual.
      event.stopPropagation();
      event.preventDefault(); // no text selection while dragging
    }
    this.requestUpdate?.();
  }

  private onMouseMove(event: MouseEvent): void {
    if (!this.drag && this.tool === 'select') return;
    const at = this.position(event);
    if (this.drag) {
      const { id, handle } = this.drag;
      const anchor = this.anchorAt(at);
      if (anchor) {
        this.drawings = this.drawings.map((drawing) =>
          drawing.id === id ? this.toolOf(drawing.kind).moveHandle(drawing, handle, anchor, this.step) : drawing,
        );
      }
    } else {
      this.hover = this.inPane(at) ? (this.anchorAt(at) ?? undefined) : undefined;
    }
    this.requestUpdate?.();
  }

  private onMouseUp(): void {
    if (!this.drag) return;
    this.drag = undefined;
    this.save();
  }

  private onKeyDown(event: KeyboardEvent): void {
    const target = event.target as Element;
    // A dialog handles its own keys. In a text field only Escape is ours, so one
    // press both leaves the field and cancels the drawing; Delete edits the text.
    if (target.closest('dialog')) return;
    if (target.closest('input, select, textarea') && event.key !== 'Escape') return;
    if (event.key === 'Escape') {
      if (this.tool !== 'select') this.setTool('select'); // cancels a drawing in progress
      else this.selected = undefined;
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && this.selected) {
      this.drawings = this.drawings.filter((drawing) => drawing.id !== this.selected);
      this.selected = this.drag = undefined;
      this.save();
    } else {
      return;
    }
    this.requestUpdate?.();
  }

  private save(): void {
    if (this.context) saveDrawings(this.context.assetClass, this.context.symbol, this.drawings);
  }

  // --- rendering -------------------------------------------------------------

  private render(context: CanvasRenderingContext2D): void {
    const view = this.view();
    for (const drawing of this.drawings) this.toolOf(drawing.kind).draw(context, drawing, view);

    // The drawing being placed follows the mouse.
    if (this.tool !== 'select' && this.hover) {
      const tool = this.toolOf(this.tool);
      const anchors = [...this.pending, this.hover];
      if (anchors.length === tool.clicks) {
        context.globalAlpha = 0.6;
        tool.draw(context, tool.create('preview', anchors, this.step), view);
        context.globalAlpha = 1;
      }
    }

    const selected = this.selectedDrawing();
    if (selected) {
      context.fillStyle = '#ffffff';
      context.strokeStyle = COLOR;
      context.lineWidth = 1.5;
      for (const handle of this.toolOf(selected.kind).handles(selected, view)) {
        context.beginPath();
        context.arc(handle.x, handle.y, HANDLE_RADIUS, 0, 2 * Math.PI);
        context.fill();
        context.stroke();
      }
    }
  }
}
