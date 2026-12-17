// The keys dialog (Workspace → Provider keys…): the keys each data provider needs, typed
// here and saved by the backend (backend/services/keys.py), which also lists the providers
// and their fields. A secret key's value never comes back: its box shows only that one is
// saved, and typing replaces it. A key set in the environment wins and is shown locked.

import {
  ASSET_CLASS_LABELS,
  fetchKeys,
  saveKeys,
  type KeyInfo,
  type KeySource,
} from '../api/client';
import { confirmDialog, labelled, modal, noticeDialog, section, select } from './controls';

const LOCKED = 'Set in the environment, which wins. Change it there.';
const GUIDE = 'https://github.com/AFirooz/monkcharts/blob/main/docs/guide.md#provider-setup';

/** What to save: only what was typed or changed. Null removes a saved value. */
export function keyChanges(
  sources: readonly KeySource[],
  typed: ReadonlyMap<string, string>,
): Record<string, string | null> {
  const changes: Record<string, string | null> = {};
  for (const key of sources.flatMap((source) => source.keys)) {
    const text = typed.get(key.name)?.trim();
    if (text === undefined || key.from === 'environment') continue;
    if (key.secret) {
      if (text) changes[key.name] = text; // an empty box keeps the saved key
    } else if (text !== (key.value ?? '')) {
      changes[key.name] = text || null;
    }
  }
  return changes;
}

/** Removes every key of the source that was saved in the app. */
export function removals(source: KeySource): Record<string, null> {
  return Object.fromEntries(source.keys.filter((key) => key.from === 'saved').map((key) => [key.name, null]));
}

export async function openKeysDialog(): Promise<void> {
  let sources: KeySource[];
  try {
    sources = await fetchKeys();
  } catch (error) {
    noticeDialog(`Provider keys cannot be set here: ${(error as Error).message}`);
    return;
  }
  const dialog = modal('settings keys');
  const typed = new Map<string, string>();

  const heading = document.createElement('h3');
  heading.textContent = 'Provider keys';

  const problem = document.createElement('p');
  problem.className = 'problem';
  problem.hidden = true;

  /** Save, then load the page again: the asset classes, the symbol list and the live
   *  streams all depend on which providers run. */
  const send = async (changes: Record<string, string | null>): Promise<void> => {
    if (Object.keys(changes).length === 0) {
      dialog.close();
      return;
    }
    try {
      await saveKeys(changes);
      location.reload();
    } catch (error) {
      problem.textContent = (error as Error).message;
      problem.hidden = false;
    }
  };

  const sections = sources.map((source) => {
    const classes = source.asset_classes.map((name) => ASSET_CLASS_LABELS[name]).join(', ');
    const element = section(`${source.source} · ${classes}`);
    const state = document.createElement('span');
    state.className = source.enabled ? 'state on' : 'state';
    state.textContent = source.enabled ? 'On' : 'Off';
    element.querySelector('h4')!.append(state);
    if (source.keys.length === 0) {
      const none = document.createElement('p');
      none.textContent = 'Needs no keys.';
      element.append(none);
    }
    for (const key of source.keys) {
      element.append(labelled(key.label, keyControl(key, (text) => typed.set(key.name, text))));
    }
    if (source.keys.some((key) => key.from === 'saved')) {
      const remove = document.createElement('button');
      remove.textContent = 'Remove saved keys';
      remove.addEventListener('click', async () => {
        if (await confirmDialog(`Remove the saved ${source.source} keys?`, 'Remove')) {
          await send(removals(source));
        }
      });
      element.append(remove);
    }
    return element;
  });

  const note = document.createElement('p');
  note.className = 'note';
  const guide = document.createElement('a');
  guide.href = GUIDE;
  guide.target = '_blank';
  guide.rel = 'noopener';
  guide.textContent = 'How to get the keys, and where they are kept';
  note.append(
    'Saved on this machine only, apart from your charts, and never shown again. ' +
      'They are sent to their provider and nowhere else. ',
    guide,
    '.',
  );

  const footer = document.createElement('footer');
  const cancel = document.createElement('button');
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', () => dialog.close());
  const save = document.createElement('button');
  save.textContent = 'Save';
  save.className = 'active';
  save.addEventListener('click', () => void send(keyChanges(sources, typed)));
  footer.append(cancel, save);

  dialog.append(heading, ...sections, note, problem, footer);
  document.body.append(dialog);
  dialog.showModal();
}

/** The box or list for one key. Locked when the environment sets it. */
function keyControl(key: KeyInfo, onType: (text: string) => void): HTMLElement {
  const locked = key.from === 'environment';
  if (key.choices.length > 0) {
    const choices = ['', ...key.choices];
    const list = select(choices, key.value ?? '', onType, (choice) => choice || '(default)');
    list.disabled = locked;
    if (locked) list.title = LOCKED;
    return list;
  }
  const box = document.createElement('input');
  box.type = key.secret ? 'password' : 'text';
  box.autocomplete = key.secret ? 'new-password' : 'off'; // not the browser's saved logins
  box.spellcheck = false;
  box.value = key.secret ? '' : (key.value ?? '');
  box.disabled = locked;
  if (locked) {
    box.title = LOCKED;
    if (key.secret) box.placeholder = 'Set in the environment';
  } else if (key.secret && key.set) {
    box.placeholder = 'Saved. Type to replace.';
  }
  box.addEventListener('input', () => onType(box.value));
  return box;
}
