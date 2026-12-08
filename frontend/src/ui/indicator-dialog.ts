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

export function openIndicatorSettings(
  initial: Instance,
  def: IndicatorDef,
  onChange: (next: Instance) => void,
): void {
  let instance = structuredClone(initial);
  const dialog = document.createElement('dialog');
  dialog.className = 'settings';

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
    for (const line of def.lines) {
      style.append(
        lineRow(line.label, instance.lines[line.key]!, (settings) => {
          instance.lines[line.key] = settings;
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
  dialog.addEventListener('close', () => dialog.remove());
  // Clicking the backdrop closes, like Escape.
  dialog.addEventListener('mousedown', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}

function section(title: string): HTMLElement {
  const element = document.createElement('section');
  const heading = document.createElement('h4');
  heading.textContent = title;
  element.append(heading);
  return element;
}

function labelled(text: string, control: HTMLElement): HTMLElement {
  const label = document.createElement('label');
  label.className = 'field';
  const span = document.createElement('span');
  span.textContent = text;
  label.append(span, control);
  return label;
}

function select<T extends string | number>(
  options: readonly T[],
  value: T,
  onPick: (value: T) => void,
  text: (option: T) => string = String,
): HTMLSelectElement {
  const element = document.createElement('select');
  options.forEach((option, index) => {
    const item = document.createElement('option');
    item.value = String(index);
    item.textContent = text(option);
    item.selected = option === value;
    element.append(item);
  });
  element.addEventListener('change', () => onPick(options[Number(element.value)]!));
  return element;
}

function inputControl(
  def: InputDef,
  value: InputValue,
  onChange: (value: InputValue) => void,
): HTMLElement {
  if (def.kind === 'source') return select(SOURCES, value as (typeof SOURCES)[number], onChange);
  const element = document.createElement('input');
  element.type = 'number';
  element.min = String(def.min);
  element.max = String(def.max);
  element.step = '1';
  element.value = String(value);
  // On change, not on every keystroke: "200" should not compute 2, then 20, then 200.
  element.addEventListener('change', () => {
    const typed = Math.round(Number(element.value));
    const next = Number.isFinite(typed) ? Math.min(def.max, Math.max(def.min, typed)) : def.default;
    element.value = String(next);
    onChange(next);
  });
  return element;
}

function lineRow(
  label: string,
  settings: LineSettings,
  onChange: (settings: LineSettings) => void,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'line-row';
  let current = settings;
  const set = (patch: Partial<LineSettings>): void => {
    current = { ...current, ...patch };
    onChange(current);
  };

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
  row.append(toggle, color, width, style);
  return row;
}
