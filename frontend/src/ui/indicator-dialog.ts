// Settings dialog for one indicator: its inputs, and colour / width / style /
// visibility for each line. Changes apply to the chart as they are made.

import {
  LINE_STYLES,
  SOURCES,
  type IndicatorDef,
  type InputDef,
  type InputValue,
  type LineSettings,
} from '../indicators/common';
import { createInstance, type Instance } from '../indicators/store';
import { integerInput, labelled, modal, numberInput, section, select } from './controls';

export function openIndicatorSettings(
  initial: Instance,
  def: IndicatorDef,
  /** The lines as drawn now, the theme's defaults filled in. */
  shown: () => Record<string, LineSettings> | undefined,
  onChange: (next: Instance) => void,
): void {
  let instance = structuredClone(initial);
  const dialog = modal();

  const apply = (): void => onChange(structuredClone(instance));

  const render = (): void => {
    const heading = document.createElement('h3');
    heading.textContent = def.name;

    const inputs = section('Inputs');
    for (const input of def.inputs) {
      inputs.append(
        labelled(
          input.label,
          inputControl(input, instance.inputs[input.key]!, (value) => {
            instance.inputs[input.key] = value;
            apply();
          }),
        ),
      );
    }

    const style = section('Style');
    const settings = shown();
    for (const line of def.lines) {
      const current = settings?.[line.key];
      if (!current) continue;
      style.append(
        lineRow(line.label, current, line.kind === 'histogram', (patch) => {
          instance.lines[line.key] = { ...instance.lines[line.key]!, ...patch };
          apply();
        }),
      );
    }

    const footer = document.createElement('footer');
    const defaults = document.createElement('button');
    defaults.textContent = 'Defaults';
    defaults.addEventListener('click', () => {
      instance = { ...createInstance(def), id: instance.id, visible: instance.visible };
      apply();
      render();
    });
    const close = document.createElement('button');
    close.textContent = 'Close';
    close.className = 'active';
    close.addEventListener('click', () => dialog.close());
    footer.append(defaults, close);

    dialog.replaceChildren(heading, inputs, style, footer);
  };

  render();
  document.body.append(dialog);
  dialog.showModal();
}

function inputControl(
  def: InputDef,
  value: InputValue,
  onChange: (value: InputValue) => void,
): HTMLElement {
  if (def.kind === 'source') return select(SOURCES, value as (typeof SOURCES)[number], onChange);
  if (def.kind === 'float') return numberInput(value as number, def.min, def.max, def.step, onChange);
  return integerInput(value as number, def.min, def.max, onChange);
}

function lineRow(
  label: string,
  settings: LineSettings,
  histogram: boolean,
  set: (patch: Partial<LineSettings>) => void,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'line-row';

  const visible = document.createElement('input');
  visible.type = 'checkbox';
  visible.checked = settings.visible;
  visible.title = 'Show this line';
  visible.addEventListener('change', () => set({ visible: visible.checked }));

  const name = document.createElement('span');
  name.textContent = label;

  const color = document.createElement('input');
  color.type = 'color';
  color.value = settings.color;
  color.title = 'Colour';
  color.addEventListener('input', () => set({ color: color.value }));

  const width = select([1, 2, 3, 4] as const, settings.width, (value) => set({ width: value }),
    (value) => `${value} px`);
  width.title = 'Line width';
  const style = select(LINE_STYLES, settings.style, (value) => set({ style: value }));
  style.title = 'Line style';

  const toggle = document.createElement('label');
  toggle.append(visible, name);
  row.append(toggle, color);
  if (!histogram) row.append(width, style); // columns have neither
  return row;
}
