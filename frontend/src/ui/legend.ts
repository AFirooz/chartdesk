// The list of indicators at the top-left of the chart: name, values under the
// crosshair, and hide / settings / remove buttons.

import { formatPrice } from '../chart/price';
import type { IndicatorLayer, LegendValue } from '../indicators/layer';
import { defOf } from '../indicators/store';

export class Legend {
  private readonly element = document.createElement('div');
  private readonly valueCells = new Map<string, HTMLElement>();

  constructor(
    container: HTMLElement,
    private readonly layer: IndicatorLayer,
    private readonly openSettings: (id: string) => void,
  ) {
    this.element.className = 'legend';
    container.append(this.element);
  }

  /** Rebuild the rows. Call when indicators are added, removed or changed. */
  render(): void {
    this.valueCells.clear();
    this.element.replaceChildren(
      ...this.layer.list().map((instance) => {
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
        this.valueCells.set(instance.id, values);

        row.append(
          title,
          values,
          button(instance.visible ? '◉' : '○', instance.visible ? 'Hide' : 'Show', () =>
            this.layer.update({ ...instance, visible: !instance.visible }),
          ),
          button('⚙', 'Settings', () => this.openSettings(instance.id)),
          button('✕', 'Remove', () => this.layer.remove(instance.id)),
        );
        return row;
      }),
    );
    this.setValues(this.layer.valuesAt());
  }

  setValues(values: Map<string, LegendValue[]>): void {
    for (const [id, cell] of this.valueCells) {
      cell.replaceChildren(
        ...(values.get(id) ?? []).map(({ color, value }) => {
          const span = document.createElement('span');
          span.style.color = color;
          span.textContent = value === undefined ? '–' : formatPrice(value, this.layer.precision);
          return span;
        }),
      );
    }
  }
}

function button(text: string, title: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.textContent = text;
  element.title = title;
  element.addEventListener('click', onClick);
  return element;
}
