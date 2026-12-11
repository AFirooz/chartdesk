// The list of indicators at the top-left of the chart: name, values under the
// crosshair, and hide / settings / remove buttons. An indicator in a pane below
// has its row at that pane's top-left instead.

import type { IndicatorLayer, LegendValue } from '../indicators/layer';
import { defOf, type Instance } from '../indicators/store';
import { iconButton } from './icons';

interface Row {
  key: string; // what the row shows apart from its values; a new key builds a new row
  element: HTMLElement;
  values: HTMLElement;
}

const TOP = 6; // px from the top of a pane

export class Legend {
  private readonly element: HTMLElement; // the price pane's rows
  private readonly boxes = new Map<string, HTMLElement>(); // a pane indicator's row, by id
  private rows = new Map<string, Row>();

  constructor(
    private readonly container: HTMLElement,
    private readonly layer: IndicatorLayer,
    private readonly openSettings: (id: string) => void,
  ) {
    this.element = this.box();
    new ResizeObserver(() => this.place()).observe(container);
  }

  /** Move the pane rows to their panes' tops, e.g. after a pane was resized. */
  place(): void {
    const top = this.container.getBoundingClientRect().top;
    for (const [id, box] of this.boxes) {
      const pane = this.layer.paneOf(id)?.getHTMLElement();
      if (pane) box.style.top = `${pane.getBoundingClientRect().top - top + TOP}px`;
    }
  }

  private box(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'legend';
    box.addEventListener('mouseleave', () => {
      for (const row of this.rows.values()) row.values.style.minWidth = '';
      this.setValues(this.layer.valuesAt());
    });
    this.container.append(box);
    return box;
  }

  private hovered(): boolean {
    return this.element.matches(':hover') || [...this.boxes.values()].some((box) => box.matches(':hover'));
  }

  /**
   * Bring the rows up to date. Called on every live trade, so a row that has not
   * changed is kept as it is: rebuilding it would drop a click in progress and
   * the hover that shows its buttons.
   */
  render(): void {
    const rows = new Map<string, Row>();
    const built = new Map<string, Row>();
    for (const instance of this.layer.list()) {
      const key = rowKey(instance);
      const old = this.rows.get(instance.id);
      const row = old?.key === key ? old : this.build(instance, key);
      rows.set(instance.id, row);
      if (row !== old) built.set(instance.id, row);
      // A changed row (hidden: no values) keeps the old values' width, so its buttons
      // stay under the mouse; the width is let go when the mouse leaves the legend.
      if (old && row !== old) {
        row.values.style.minWidth = `${old.values.getBoundingClientRect().width}px`;
      }
    }
    // Rows go where their indicator is drawn; a row's box is replaced only when it changed.
    const priceRows: HTMLElement[] = [];
    for (const [id, row] of rows) {
      if (!this.layer.paneOf(id)) {
        priceRows.push(row.element);
        continue;
      }
      let box = this.boxes.get(id);
      if (!box) this.boxes.set(id, (box = this.box()));
      if (box.firstChild !== row.element) box.replaceChildren(row.element);
    }
    for (const [id, box] of this.boxes) {
      if (rows.has(id) && this.layer.paneOf(id)) continue;
      box.remove();
      this.boxes.delete(id);
    }
    const current = [...this.element.children];
    if (priceRows.length !== current.length || priceRows.some((element, i) => element !== current[i])) {
      this.element.replaceChildren(...priceRows);
    }
    this.rows = rows;
    this.place();
    // The chart lays out a new pane in its own next frame, which can run after ours.
    requestAnimationFrame(() => requestAnimationFrame(() => this.place()));
    const values = this.layer.valuesAt();
    this.paint(built, values); // a new row gets values even under the mouse
    this.setValues(values);
  }

  /**
   * Show these values. Not while the mouse is over the legend: the values would
   * change width and move the buttons from under it. They catch up when it leaves.
   */
  setValues(values: Map<string, LegendValue[]>): void {
    if (!this.hovered()) this.paint(this.rows, values);
  }

  private paint(rows: Map<string, Row>, values: Map<string, LegendValue[]>): void {
    for (const [id, row] of rows) {
      row.values.replaceChildren(
        ...(values.get(id) ?? []).map(({ color, text }) => {
          const span = document.createElement('span');
          span.style.color = color;
          span.textContent = text;
          return span;
        }),
      );
    }
  }

  private build(instance: Instance, key: string): Row {
    const row = document.createElement('div');
    row.className = 'legend-row';
    row.classList.toggle('off', !instance.visible);

    const title = document.createElement('span');
    title.className = 'legend-title';
    title.textContent = defOf(instance.type)!.title(instance.inputs);
    title.title = 'Double-click for settings';
    title.addEventListener('dblclick', () => this.openSettings(instance.id));

    const values = document.createElement('span');
    values.className = 'legend-values';

    // The instance as it is when clicked: its pane height may have changed since.
    const current = (): Instance => this.layer.list().find((item) => item.id === instance.id) ?? instance;
    row.append(
      title,
      values,
      iconButton(instance.visible ? 'eye' : 'eyeOff', instance.visible ? 'Hide' : 'Show', () =>
        this.layer.update({ ...current(), visible: !instance.visible }),
      ),
      iconButton('settings', 'Settings', () => this.openSettings(instance.id)),
      iconButton('close', 'Remove', () => this.layer.remove(instance.id)),
    );
    return { key, element: row, values };
  }
}

/** Everything a row's title and buttons show (not the pane height). */
function rowKey(instance: Instance): string {
  return JSON.stringify({ ...instance, height: undefined });
}
