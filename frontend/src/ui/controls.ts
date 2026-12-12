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

export interface NumberRange {
  min: number;
  max: number;
  /** Round what is typed to a whole number. */
  whole: boolean;
}

/**
 * The number a field's text stands for, clamped to the range. Undefined when the
 * field is empty or is not a number: an emptied field is not a typed zero.
 */
export function typedNumber(text: string, { min, max, whole }: NumberRange): number | undefined {
  if (text.trim() === '') return undefined;
  const typed = whole ? Math.round(Number(text)) : Number(text);
  return Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : undefined;
}

/**
 * A number input, clamped to its range when it changes (not on each keystroke).
 * Emptied or left with something that is not a number, it goes back to the value
 * it showed before the edit and nothing changes.
 */
function rangeInput(
  value: number,
  range: NumberRange,
  step: number,
  onChange: (value: number) => void,
): HTMLInputElement {
  const element = document.createElement('input');
  element.type = 'number';
  element.min = String(range.min);
  element.max = String(range.max);
  element.step = String(step);
  element.value = String(value);
  let shown = value;
  // Other code may set the field (a checkbox that zeroes it), so read it when an edit starts.
  element.addEventListener('focus', () => (shown = typedNumber(element.value, range) ?? shown));
  element.addEventListener('change', () => {
    const next = typedNumber(element.value, range);
    if (next === undefined) {
      element.value = String(shown);
      return;
    }
    shown = next;
    element.value = String(next);
    onChange(next);
  });
  return element;
}

/** A whole-number input in [min, max]. */
export function integerInput(
  value: number,
  min: number,
  max: number,
  onChange: (value: number) => void,
): HTMLInputElement {
  return rangeInput(value, { min, max, whole: true }, 1, onChange);
}

/** A decimal input in [min, max]. */
export function numberInput(
  value: number,
  min: number,
  max: number,
  step: number,
  onChange: (value: number) => void,
): HTMLInputElement {
  return rangeInput(value, { min, max, whole: false }, step, onChange);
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

/** Something the owner has to know before going on; one button closes it. */
export function noticeDialog(message: string): void {
  const dialog = modal();
  const text = document.createElement('p');
  text.textContent = message;
  const footer = document.createElement('footer');
  const ok = document.createElement('button');
  ok.textContent = 'OK';
  ok.addEventListener('click', () => dialog.close());
  footer.append(ok);
  dialog.append(text, footer);
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * The footer buttons for a saved default: Reset (to the saved default, or the
 * built-in settings when none is saved), Save as default, and Forget default
 * (shown while one is saved).
 */
export function defaultButtons(actions: {
  saved(): boolean;
  reset(): void;
  save(): void;
  forget(): void;
}): HTMLElement {
  const group = document.createElement('span');
  const button = (text: string, title: string): HTMLButtonElement => {
    const element = document.createElement('button');
    element.textContent = text;
    element.title = title;
    group.append(element);
    return element;
  };
  const reset = button('Reset', '');
  const save = button('Save as default', 'New ones start with these settings, on every symbol');
  const forget = button('Forget default', 'New ones start with the built-in settings again; this one stays as it is');
  const sync = (): void => {
    forget.hidden = !actions.saved();
    reset.title = actions.saved() ? 'Back to your saved default' : 'Back to the built-in settings';
  };
  let timer = 0;
  reset.addEventListener('click', () => actions.reset());
  save.addEventListener('click', () => {
    actions.save();
    sync();
    save.textContent = 'Saved';
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (save.textContent = 'Save as default'), 1200);
  });
  forget.addEventListener('click', () => {
    actions.forget();
    sync();
  });
  sync();
  return group;
}
