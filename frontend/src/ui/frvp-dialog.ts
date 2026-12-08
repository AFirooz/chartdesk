// Options for one volume profile: number of rows and the value-area share.

import type { Frvp } from '../drawings/frvp';

export function openFrvpSettings(initial: Frvp, onChange: (next: Frvp) => void): void {
  let drawing = initial;
  const dialog = document.createElement('dialog');
  dialog.className = 'settings';

  const heading = document.createElement('h3');
  heading.textContent = 'Volume profile (fixed range)';

  const field = (
    label: string,
    value: number,
    min: number,
    max: number,
    apply: (value: number) => Frvp,
  ): HTMLElement => {
    const row = document.createElement('label');
    row.className = 'field';
    const text = document.createElement('span');
    text.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = '1';
    input.value = String(value);
    input.addEventListener('change', () => {
      const typed = Math.round(Number(input.value));
      const next = Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value;
      input.value = String(next);
      drawing = apply(next);
      onChange(drawing);
    });
    row.append(text, input);
    return row;
  };

  const footer = document.createElement('footer');
  const spacer = document.createElement('span');
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.className = 'active';
  close.addEventListener('click', () => dialog.close());
  footer.append(spacer, close);

  dialog.append(
    heading,
    field('Rows', drawing.rows, 1, 500, (rows) => ({ ...drawing, rows })),
    field('Value area (%)', Math.round(drawing.valueArea * 100), 1, 100, (percent) => ({
      ...drawing,
      valueArea: percent / 100,
    })),
    footer,
  );
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('mousedown', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}
