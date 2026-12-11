// Full settings for one drawing, opened by the drawing bar's settings button.
// Changes apply to the chart as they are made.

import { LINE_STYLES } from '../indicators/common';
import {
  EXTENDS,
  LINE_WIDTHS,
  SHOW_ON,
  type Drawing,
  type Extend,
  type ProfileFill,
  type ShowOn,
} from '../drawings/store';
import {
  DEFAULT_FILL_OPACITY,
  LINE_STYLE_LABELS,
  resolveStyle,
  withProfileClear,
  withStyle,
} from '../drawings/style';
import {
  drawingDefault,
  drawingSettings,
  resetDrawing,
  saveDrawingDefault,
} from '../defaults';
import { checkbox, colorInput, defaultButtons, integerInput, labelled, modal, section, select } from './controls';

export const KIND_NAMES: Record<Drawing['kind'], string> = {
  line: 'Trend line',
  hline: 'Horizontal line',
  box: 'Box',
  frvp: 'Volume profile (fixed range)',
};

export const EXTEND_LABELS: Record<Extend, string> = {
  none: "Don't extend",
  left: 'Extend left',
  right: 'Extend right',
  both: 'Extend both ways',
};

export const SHOW_ON_LABELS: Record<ShowOn, string> = {
  both: 'Log and linear scale',
  log: 'Log scale only',
  linear: 'Linear scale only',
};

export function openDrawingSettings(initial: Drawing, onChange: (next: Drawing) => void): void {
  let drawing = initial;
  const set = (next: Drawing): void => {
    drawing = next;
    onChange(drawing);
  };
  const dialog = modal();
  const heading = document.createElement('h3');
  heading.textContent = KIND_NAMES[drawing.kind];
  dialog.append(heading);

  if (drawing.kind !== 'frvp') {
    const style = resolveStyle(drawing);
    const part = section('Style');
    part.append(
      labelled('Colour', colorInput(style.color, (color) => set(withStyle(drawing, { color })))),
      labelled(
        'Width',
        select(LINE_WIDTHS, style.width, (width) => set(withStyle(drawing, { width })), (w) => `${w} px`),
      ),
      labelled(
        'Line',
        select(LINE_STYLES, style.line, (line) => set(withStyle(drawing, { line })), (l) => LINE_STYLE_LABELS[l]),
      ),
    );
    if (drawing.kind === 'box') {
      // Transparent is opacity 0; the box keeps the opacity it had to come back to.
      let shown = style.fillOpacity > 0 ? style.fillOpacity : DEFAULT_FILL_OPACITY;
      const opacity = integerInput(Math.round(style.fillOpacity * 100), 0, 100, (percent) => {
        if (percent > 0) shown = percent / 100;
        transparent.checked = percent === 0;
        set(withStyle(drawing, { fillOpacity: percent / 100 }));
      });
      const transparent = checkbox(style.fillOpacity === 0, (on) => {
        opacity.value = String(on ? 0 : Math.round(shown * 100));
        set(withStyle(drawing, { fillOpacity: on ? 0 : shown }));
      });
      part.append(
        labelled('Fill', colorInput(style.fill, (fill) => set(withStyle(drawing, { fill })))),
        labelled('Fill opacity (%)', opacity),
        labelled('Transparent fill', transparent),
      );
    }
    dialog.append(part);
  }

  const options = section('Options');
  if (drawing.kind === 'line') {
    const line = drawing;
    options.append(
      labelled(
        'Extend',
        select(EXTENDS, line.extend ?? 'none', (extend) => set({ ...(drawing as typeof line), extend }),
          (e) => EXTEND_LABELS[e]),
      ),
    );
  } else if (drawing.kind === 'hline') {
    const line = drawing;
    const price = document.createElement('input');
    price.type = 'number';
    price.step = 'any';
    price.value = String(line.price);
    price.addEventListener('change', () => {
      const value = Number(price.value);
      if (Number.isFinite(value) && price.value !== '') set({ ...(drawing as typeof line), price: value });
      else price.value = String((drawing as typeof line).price);
    });
    options.append(
      labelled('Price', price),
      labelled(
        'Ray to the right',
        checkbox(line.extend === 'right', (on) => {
          const current = drawing as typeof line;
          set({ ...current, extend: on ? 'right' : undefined });
        }),
      ),
    );
  } else if (drawing.kind === 'frvp') {
    const frvp = drawing;
    options.append(
      labelled('Rows', integerInput(frvp.rows, 1, 500, (rows) => set({ ...(drawing as typeof frvp), rows }))),
      labelled(
        'Value area (%)',
        integerInput(Math.round(frvp.valueArea * 100), 1, 100, (percent) =>
          set({ ...(drawing as typeof frvp), valueArea: percent / 100 }),
        ),
      ),
      ...(
        [
          ['box', 'Transparent box'],
          ['outside', 'Transparent rows outside the value area'],
          ['valueArea', 'Transparent value area rows'],
        ] as [ProfileFill, string][]
      ).map(([fill, label]) =>
        labelled(
          label,
          checkbox(!!frvp.clear?.includes(fill), (on) =>
            set(withProfileClear(drawing as typeof frvp, fill, on)),
          ),
        ),
      ),
      labelled(
        'Dates on the time axis',
        checkbox(!!frvp.dates, (on) => set({ ...(drawing as typeof frvp), dates: on || undefined })),
      ),
    );
  }
  options.append(
    labelled(
      'Show on',
      select(SHOW_ON, drawing.showOn ?? 'both', (showOn) =>
        set({ ...drawing, showOn: showOn === 'both' ? undefined : showOn }),
        (option) => SHOW_ON_LABELS[option]),
    ),
    labelled('Locked', checkbox(!!drawing.locked, (locked) => set({ ...drawing, locked: locked || undefined }))),
  );
  dialog.append(options);

  const footer = document.createElement('footer');
  const buttons = defaultButtons({
    saved: () => drawingDefault(drawing.kind) !== undefined,
    reset: () => {
      set(resetDrawing(drawing));
      dialog.close();
      openDrawingSettings(drawing, onChange); // the controls show the reset values
    },
    save: () => saveDrawingDefault(drawing.kind, drawingSettings(drawing)),
    forget: () => saveDrawingDefault(drawing.kind, undefined),
  });
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.className = 'active';
  close.addEventListener('click', () => dialog.close());
  footer.append(buttons, close);
  dialog.append(footer);
  document.body.append(dialog);
  dialog.showModal();
}
