// Form controls shared by the settings dialogs and the drawing bar.

export function section(title: string): HTMLElement {
  const element = document.createElement('section');
  const heading = document.createElement('h4');
  heading.textContent = title;
  element.append(heading);
  return element;
}

export function labelled(text: string, control: HTMLElement): HTMLElement {
  const label = document.createElement('label');
  label.className = 'field';
  const span = document.createElement('span');
  span.textContent = text;
  label.append(span, control);
  return label;
}

export function select<T extends string | number>(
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

/** Point a select made by `select` at a value without firing its handler. */
export function setSelected<T>(element: HTMLSelectElement, options: readonly T[], value: T): void {
  element.value = String(options.indexOf(value));
}

/** A whole-number input, clamped to [min, max] when it changes (not on each keystroke). */
export function integerInput(
  value: number,
  min: number,
  max: number,
  onChange: (value: number) => void,
): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'number';
  element.min = String(min);
  element.max = String(max);
  element.step = '1';
  element.value = String(value);
  element.addEventListener('change', () => {
    const typed = Math.round(Number(element.value));
    const next = Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value;
    element.value = String(next);
    onChange(next);
  });
  return element;
}

/** A decimal input, clamped to [min, max] when it changes. */
export function numberInput(
  value: number,
  min: number,
  max: number,
  step: number,
  onChange: (value: number) => void,
): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'number';
  element.min = String(min);
  element.max = String(max);
  element.step = String(step);
  element.value = String(value);
  element.addEventListener('change', () => {
    const typed = Number(element.value);
    const next = element.value !== '' && Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value;
    element.value = String(next);
    onChange(next);
  });
  return element;
}

export function colorInput(value: string, onChange: (value: string) => void): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'color';
  element.value = value;
  element.title = 'Colour';
  element.addEventListener('input', () => onChange(element.value));
  return element;
}

export function checkbox(checked: boolean, onChange: (checked: boolean) => void): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'checkbox';
  element.checked = checked;
  element.addEventListener('change', () => onChange(element.checked));
  return element;
}

/** A modal dialog that removes itself when closed; a click on the backdrop closes it. */
export function modal(className = 'settings'): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = className;
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('mousedown', (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

/** Ask a yes/no question in a dialog. Resolves true only for the confirming button. */
export function confirmDialog(message: string, confirm: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = modal();
    const text = document.createElement('p');
    text.textContent = message;
    const footer = document.createElement('footer');
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => dialog.close());
    const ok = document.createElement('button');
    ok.textContent = confirm;
    ok.className = 'danger';
    let confirmed = false;
    ok.addEventListener('click', () => {
      confirmed = true;
      dialog.close();
    });
    footer.append(cancel, ok);
    dialog.append(text, footer);
    dialog.addEventListener('close', () => resolve(confirmed));
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus(); // Enter does not delete by accident
  });
}
