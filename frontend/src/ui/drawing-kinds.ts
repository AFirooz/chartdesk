// The controls each kind of drawing adds for its own options: rows in the settings
// dialog and controls in the drawing bar. What every kind shares (colour, width,
// line style, fill, show on, lock) is built by the dialog and the bar themselves.

import {
  EXTENDS,
  PROFILE_FILLS,
  type Drawing,
  type DrawingKind,
  type Extend,
  type ProfileFill,
} from '../drawings/store';
import { isProfileClear, withProfileClear } from '../drawings/style';
import { checkbox, integerInput, labelled, select, setSelected } from './controls';
import { iconButton } from './icons';

/** A control in the drawing bar, kept in step with the selected drawing. */
export interface BarControl<D> {
  element: HTMLElement;
  sync(drawing: D): void;
}

/** `get` gives the drawing as it is now; the controls outlive the value they were built with. */
export interface KindControls<D> {
  /** Rows for the Options section of the settings dialog. */
  dialogRows(get: () => D, set: (next: D) => void): HTMLElement[];
  /** Controls for the drawing bar, after the style ones. */
  barControls(get: () => D, update: (next: D) => void): BarControl<D>[];
}

const EXTEND_LABELS: Record<Extend, string> = {
  none: "Don't extend",
  left: 'Extend left',
  right: 'Extend right',
  both: 'Extend both ways',
};

const PROFILE_FILL_LABELS: Record<ProfileFill, string> = {
  box: 'Transparent box',
  outside: 'Transparent rows outside the value area',
  valueArea: 'Transparent value area rows',
};

const CONTROLS: { [K in DrawingKind]: KindControls<Extract<Drawing, { kind: K }>> } = {
  line: {
    dialogRows: (get, set) => [
      labelled(
        'Extend',
        select(EXTENDS, get().extend ?? 'none', (extend) => set({ ...get(), extend }), (e) => EXTEND_LABELS[e]),
      ),
    ],
    barControls: (get, update) => {
      const extend = select(
        EXTENDS,
        get().extend ?? 'none',
        (value) => update({ ...get(), extend: value === 'none' ? undefined : value }),
        (e) => EXTEND_LABELS[e],
      );
      extend.title = 'Extend';
      return [{ element: extend, sync: (line) => setSelected(extend, EXTENDS, line.extend ?? 'none') }];
    },
  },

  hline: {
    dialogRows: (get, set) => {
      const price = document.createElement('input');
      price.type = 'number';
      price.step = 'any';
      price.value = String(get().price);
      price.addEventListener('change', () => {
        const value = Number(price.value);
        if (Number.isFinite(value) && price.value !== '') set({ ...get(), price: value });
        else price.value = String(get().price);
      });
      return [
        labelled('Price', price),
        labelled(
          'Ray to the right',
          checkbox(get().extend === 'right', (on) => set({ ...get(), extend: on ? 'right' : undefined })),
        ),
      ];
    },
    barControls: (get, update) => {
      const ray = iconButton('ray', 'Ray to the right', () =>
        update({ ...get(), extend: get().extend === 'right' ? undefined : 'right' }),
      );
      return [{ element: ray, sync: (line) => ray.classList.toggle('active', line.extend === 'right') }];
    },
  },

  box: { dialogRows: () => [], barControls: () => [] },

  frvp: {
    dialogRows: (get, set) => [
      labelled('Rows', integerInput(get().rows, 1, 500, (rows) => set({ ...get(), rows }))),
      labelled(
        'Value area (%)',
        integerInput(Math.round(get().valueArea * 100), 1, 100, (percent) =>
          set({ ...get(), valueArea: percent / 100 }),
        ),
      ),
      ...PROFILE_FILLS.map((fill) =>
        labelled(
          PROFILE_FILL_LABELS[fill],
          checkbox(!!get().clear?.includes(fill), (on) => set(withProfileClear(get(), fill, on))),
        ),
      ),
      labelled(
        'Dates on the time axis',
        checkbox(!!get().dates, (on) => set({ ...get(), dates: on || undefined })),
      ),
    ],
    barControls: (get, update) => {
      const clear = iconButton('transparent', '', () =>
        update({ ...get(), clear: isProfileClear(get()) ? undefined : [...PROFILE_FILLS] }),
      );
      const sync = (profile: ReturnType<typeof get>): void => {
        const on = isProfileClear(profile);
        clear.classList.toggle('active', on);
        clear.title = on ? 'Show the fills' : 'Transparent: box and rows (the levels stay)';
      };
      return [{ element: clear, sync }];
    },
  },
};

/** The controls of a kind known only at run time. Give them drawings of that kind only. */
export function controlsOf(kind: DrawingKind): KindControls<Drawing> {
  return CONTROLS[kind] as unknown as KindControls<Drawing>;
}
