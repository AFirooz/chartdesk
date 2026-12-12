// Settings dialog for one indicator: its inputs, and colour / width / style for
// each line (named only when there are several). Changes apply to the chart as they are made. The footer
// saves them as the type's default for new ones (defaults.ts), or resets to it.

import {
  LINE_STYLES,
  LINE_WIDTHS,
  SOURCES,
  type IndicatorDef,
  type InputDef,
  type InputValue,
  type LineSettings,
} from '../indicators/common';
import { indicatorDefault, saveIndicatorDefault } from '../defaults';
import { createInstance, type Instance } from '../indicators/store';
import { defaultButtons, integerInput, labelled, modal, numberInput, section, select } from './controls';

export function openIndicatorSettings(
  initial: Instance,
  def: IndicatorDef,
  /** The lines as drawn now: the owner's choices over the indicator's defaults. */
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
        lineRow(def.lines.length > 1 ? line.label : '', current, line.kind === 'histogram', (patch) => {
          instance.lines[line.key] = { ...instance.lines[line.key]!, ...patch };
          apply();
        }),
      );
    }

    const footer = document.createElement('footer');
    const buttons = defaultButtons({
      saved: () => indicatorDefault(def.type) !== undefined,
      reset: () => {
        // Its settings only: it stays the same indicator, shown or hidden, in a pane as tall.
        const { id, visible, height } = instance;
        instance = { ...createInstance(def), id, visible, ...(height === undefined ? {} : { height }) };
        apply();
        render();
      },
      save: () => saveIndicatorDefault(def.type, { inputs: instance.inputs, lines: instance.lines }),
      forget: () => saveIndicatorDefault(def.type, undefined),
    });
    const close = document.createElement('button');
    close.textContent = 'Close';
    close.className = 'active';
    close.addEventListener('click', () => dialog.close());
    footer.append(buttons, close);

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

  const name = document.createElement('span');
  name.className = 'line-name';
  name.textContent = label;

  const color = document.createElement('input');
  color.type = 'color';
  color.value = settings.color;
  color.title = 'Colour';
  color.addEventListener('input', () => set({ color: color.value }));

  const width = select(LINE_WIDTHS, settings.width, (value) => set({ width: value }),
    (value) => `${value} px`);
  width.title = 'Line width';
  const style = select(LINE_STYLES, settings.style, (value) => set({ style: value }));
  style.title = 'Line style';

  if (label) row.append(name, color);
  else {
    row.classList.add('unnamed'); // one line: the section says what it is
    row.append(color);
  }
  if (!histogram) row.append(width, style); // columns have neither
  return row;
}
