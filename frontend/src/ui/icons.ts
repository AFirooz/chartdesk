// Small line icons drawn for this app, 18 x 18, in the current text colour.

const PATHS = {
  select: '<path d="M9 2v5.5M9 10.5V16M2 9h5.5M10.5 9H16"/>', // a cross, like the pointer on the chart
  line: '<path d="M4 14L14 4"/><circle cx="3.5" cy="14.5" r="1.5"/><circle cx="14.5" cy="3.5" r="1.5"/>',
  hline: '<path d="M1.5 9h15"/><circle cx="9" cy="9" r="1.5"/>',
  ray: '<path d="M5 9h11.5"/><circle cx="3.5" cy="9" r="1.5"/>',
  box: '<rect x="2.5" y="4.5" width="13" height="9" rx=".5"/>',
  frvp: '<path d="M2.5 2v14M2.5 4h7M2.5 7h11M2.5 10h8M2.5 13h5"/>',
  eye: '<path d="M1.5 9s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z"/><circle cx="9" cy="9" r="2.2"/>',
  eyeOff:
    '<path d="M1.5 9s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z"/><circle cx="9" cy="9" r="2.2"/><path d="M3 3l12 12"/>',
  trash: '<path d="M3 5h12M7 5V3.5h4V5M4.8 5l.8 10h6.8l.8-10M7.5 7.5v5M10.5 7.5v5"/>',
  list: '<path d="M6.5 5h9M6.5 9h9M6.5 13h9M3 5h.5M3 9h.5M3 13h.5"/>',
  lock: '<rect x="4" y="8" width="10" height="7.5" rx="1"/><path d="M6 8V6a3 3 0 0 1 6 0v2"/>',
  unlock: '<rect x="4" y="8" width="10" height="7.5" rx="1"/><path d="M6 8V6a3 3 0 0 1 5.8-1.1"/>',
  flag: '<path d="M4.5 16V2.5M4.5 3h9l-2.2 3.5 2.2 3.5h-9"/>',
  plus: '<path d="M9 3.5v11M3.5 9h11"/>',
  clock: '<circle cx="9" cy="9" r="6.5"/><path d="M9 5.5V9l2.4 1.6"/>',
  close: '<path d="M5 5l8 8M13 5l-8 8"/>',
  chevronLeft: '<path d="M11 4L6 9l5 5"/>',
  chevronRight: '<path d="M7 4l5 5-5 5"/>',
  pencil: '<path d="M3 15l.8-3.2L12.5 3a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2L6.2 14.2z"/><path d="M11 4.5l2.5 2.5"/>',
  transparent: '<rect x="3" y="3" width="12" height="12" rx="1"/><path d="M3.5 14.5l11-11"/>',
  expand: '<path d="M10.5 2.5h5v5M15.5 2.5l-5 5M7.5 15.5h-5v-5M2.5 15.5l5-5"/>',
  collapse: '<path d="M15.5 7.5h-5v-5M10.5 7.5l5-5M2.5 10.5h5v5M7.5 10.5l-5 5"/>',
  settings:
    '<path d="M14.3 7.3L16.1 7.4L16.1 10.6L14.3 10.7L14 11.5L15.1 12.9L12.9 15.1L11.5 14L10.7 14.3L10.6 16.1L7.4 16.1L7.3 14.3L6.5 14L5.1 15.1L2.9 12.9L4 11.5L3.7 10.7L1.9 10.6L1.9 7.4L3.7 7.3L4 6.5L2.9 5.1L5.1 2.9L6.5 4L7.3 3.7L7.4 1.9L10.6 1.9L10.7 3.7L11.5 4L12.9 2.9L15.1 5.1L14 6.5z"/><circle cx="9" cy="9" r="2.3"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const holder = document.createElement('span');
  holder.innerHTML =
    `<svg class="icon" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor"` +
    ` stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
    `${PATHS[name]}</svg>`;
  return holder.firstElementChild as SVGSVGElement;
}

/**
 * A button showing only an icon, with its name as the tooltip. The title is also
 * its accessible name, so changing the title later renames it for screen readers.
 */
export function iconButton(name: IconName, title: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'icon-button';
  button.title = title;
  button.append(icon(name));
  button.addEventListener('click', onClick);
  return button;
}

export function setIcon(button: HTMLButtonElement, name: IconName): void {
  button.replaceChildren(icon(name));
}
