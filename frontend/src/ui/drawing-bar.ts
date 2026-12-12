// The small bar shown at the top of the chart while a drawing is selected: colour,
// width, line style, extend, lock, hide, settings, delete.
//
// Controls are built once per selected drawing and then only synced, so a colour
// picker stays open while its changes are applied.

import { LINE_STYLES } from '../indicators/common';
import {
  LINE_STYLE_LABELS,
  LOOKS,
  isFillClear,
  resolveStyle,
  withFillClear,
  withStyle,
} from '../drawings/style';
import { LINE_WIDTHS, type Drawing } from '../drawings/store';
import { colorInput, select, setSelected } from './controls';
import { controlsOf } from './drawing-kinds';
import { iconButton, setIcon } from './icons';

export interface DrawingBarActions {
  update(next: Drawing): void;
  remove(id: string): void;
  settings(drawing: Drawing): void;
}

export class DrawingBar {
  readonly element = document.createElement('div');
  private drawing?: Drawing;
  private syncs: ((drawing: Drawing) => void)[] = [];

  constructor(private readonly actions: DrawingBarActions) {
    this.element.className = 'drawing-bar';
    this.element.hidden = true;
  }

  /** Show the bar for this drawing, or hide it. */
  show(drawing: Drawing | undefined): void {
    if (!drawing) {
      this.element.hidden = true;
      this.drawing = undefined;
      return;
    }
    const other = drawing.id !== this.drawing?.id || drawing.kind !== this.drawing.kind;
    this.drawing = drawing; // first: the controls read it as they are built
    if (other) this.build(drawing);
    for (const sync of this.syncs) sync(drawing);
    this.element.hidden = false;
  }

  private get current(): Drawing {
    return this.drawing!;
  }

  private build(drawing: Drawing): void {
    this.syncs = [];
    const items: HTMLElement[] = [];
    const update = (next: Drawing): void => this.actions.update(next);

    const { look } = LOOKS[drawing.kind];
    if (look !== 'own') {
      const color = colorInput(resolveStyle(drawing).color, (value) =>
        update(withStyle(this.current, { color: value })),
      );
      color.title = look === 'filled' ? 'Border colour' : 'Colour';
      this.syncs.push((d) => (color.value = resolveStyle(d).color));
      items.push(color);
      if (look === 'filled') {
        const fill = colorInput(resolveStyle(drawing).fill, (value) =>
          update(withStyle(this.current, { fill: value })),
        );
        fill.title = 'Fill colour';
        this.syncs.push((d) => (fill.value = resolveStyle(d).fill));
        const clear = iconButton('transparent', '', () =>
          update(withFillClear(this.current, !isFillClear(this.current))),
        );
        this.syncs.push((d) => {
          clear.classList.toggle('active', isFillClear(d));
          clear.title = isFillClear(d) ? 'Show the fill' : 'Transparent fill';
        });
        items.push(fill, clear);
      }
      const width = select(LINE_WIDTHS, resolveStyle(drawing).width,
        (value) => update(withStyle(this.current, { width: value })), (w) => `${w}px`);
      width.title = 'Line width';
      this.syncs.push((d) => setSelected(width, LINE_WIDTHS, resolveStyle(d).width));
      const line = select(LINE_STYLES, resolveStyle(drawing).line,
        (value) => update(withStyle(this.current, { line: value })), (l) => LINE_STYLE_LABELS[l]);
      line.title = 'Line style';
      this.syncs.push((d) => setSelected(line, LINE_STYLES, resolveStyle(d).line));
      items.push(width, line);
    }

    for (const control of controlsOf(drawing.kind).barControls(() => this.current, update)) {
      this.syncs.push(control.sync);
      items.push(control.element);
    }

    const lock = iconButton('unlock', 'Lock', () =>
      update({ ...this.current, locked: this.current.locked ? undefined : true }),
    );
    this.syncs.push((d) => {
      setIcon(lock, d.locked ? 'lock' : 'unlock');
      lock.title = d.locked ? 'Unlock' : 'Lock: no moving, resizing or deleting';
      lock.classList.toggle('active', !!d.locked);
    });
    const hide = iconButton('eyeOff', 'Hide (show it again from the drawing list)', () =>
      update({ ...this.current, hidden: true }),
    );
    const settings = iconButton('settings', 'Settings', () => this.actions.settings(this.current));
    const remove = iconButton('trash', 'Delete', () => this.actions.remove(this.current.id));
    this.syncs.push((d) => {
      remove.disabled = !!d.locked;
      remove.title = d.locked ? 'Locked: unlock to delete' : 'Delete';
    });
    items.push(lock, hide, settings, remove);

    const separator = document.createElement('span');
    separator.className = 'separator';
    if (items.length > 4) items.splice(items.length - 4, 0, separator);
    this.element.replaceChildren(...items);
  }
}
