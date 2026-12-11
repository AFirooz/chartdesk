// The list of indicators at the top-left of the chart: name, values under the
// crosshair, and hide / settings / remove buttons.

import { formatPrice } from '../chart/price';
import type { IndicatorLayer, LegendValue } from '../indicators/layer';
import { defOf, type Instance } from '../indicators/store';
import { iconButton } from './icons';

interface Row {
  key: string; // what the row shows apart from its values; a new key builds a new row
  element: HTMLElement;
  values: HTMLElement;
}

export class Legend {
  private readonly element = document.createElement('div');
  private rows = new Map<string, Row>();

  constructor(
    container: HTMLElement,
    private readonly layer: IndicatorLayer,
    private readonly openSettings: (id: string) => void,
  ) {
    this.element.className = 'legend';
    container.append(this.element);
    this.element.addEventListener('mouseleave', () => {
      for (const row of this.rows.values()) row.values.style.minWidth = '';
      this.setValues(this.layer.valuesAt());
    });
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
    const elements = [...rows.values()].map((row) => row.element);
    const current = [...this.element.children];
    if (elements.length !== current.length || elements.some((element, i) => element !== current[i])) {
      this.element.replaceChildren(...elements);
    }
    this.rows = rows;
    const values = this.layer.valuesAt();
    this.paint(built, values); // a new row gets values even under the mouse
    this.setValues(values);
  }

  /**
   * Show these values. Not while the mouse is over the legend: the values would
   * change width and move the buttons from under it. They catch up when it leaves.
   */
  setValues(values: Map<string, LegendValue[]>): void {
    if (!this.element.matches(':hover')) this.paint(this.rows, values);
  }

  private paint(rows: Map<string, Row>, values: Map<string, LegendValue[]>): void {
    for (const [id, row] of rows) {
      row.values.replaceChildren(
        ...(values.get(id) ?? []).map(({ color, value }) => {
          const span = document.createElement('span');
          span.style.color = color;
          span.textContent = value === undefined ? '–' : formatPrice(value, this.layer.precision);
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

    row.append(
      title,
      values,
      iconButton(instance.visible ? 'eye' : 'eyeOff', instance.visible ? 'Hide' : 'Show', () =>
        this.layer.update({ ...instance, visible: !instance.visible }),
      ),
      iconButton('settings', 'Settings', () => this.openSettings(instance.id)),
      iconButton('close', 'Remove', () => this.layer.remove(instance.id)),
    );
    return { key, element: row, values };
  }
}

/** Everything a row's buttons and title depend on (the handlers close over the instance). */
function rowKey(instance: Instance): string {
  return JSON.stringify(instance);
}
