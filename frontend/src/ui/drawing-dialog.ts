// Full settings for one drawing, opened by the drawing bar's settings button.
// Changes apply to the chart as they are made.

import { LINE_STYLES } from '../indicators/common';
import { kindOf } from '../drawings/kinds';
import { LINE_WIDTHS, SHOW_ON, type Drawing, type ShowOn } from '../drawings/store';
import { DEFAULT_FILL_OPACITY, LINE_STYLE_LABELS, LOOKS, resolveStyle, withStyle } from '../drawings/style';
import {
  drawingDefault,
  drawingSettings,
  resetDrawing,
  saveDrawingDefault,
} from '../defaults';
import { checkbox, colorInput, defaultButtons, integerInput, labelled, modal, section, select } from './controls';
import { controlsOf } from './drawing-kinds';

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
  heading.textContent = kindOf(drawing.kind).name;
  dialog.append(heading);

  const { look } = LOOKS[drawing.kind];
  if (look !== 'own') {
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
    if (look === 'filled') {
      // Transparent is opacity 0; the fill keeps the opacity it had to come back to.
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
  options.append(...controlsOf(drawing.kind).dialogRows(() => drawing, set));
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
