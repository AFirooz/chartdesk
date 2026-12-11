// Small line icons drawn for this app, 18 x 18, in the current text colour.

const PATHS = {
  select: '<path d="M5 2.5v12l3.2-3 2.3 5 2-.9-2.3-5H14z"/>',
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
  plus: '<path d="M9 3.5v11M3.5 9h11"/>',
  close: '<path d="M5 5l8 8M13 5l-8 8"/>',
  chevronLeft: '<path d="M11 4L6 9l5 5"/>',
  chevronRight: '<path d="M7 4l5 5-5 5"/>',
  settings:
    '<circle cx="9" cy="9" r="2.3"/><path d="M9 1.8v2.4M9 13.8v2.4M1.8 9h2.4M13.8 9h2.4M3.9 3.9l1.7 1.7M12.4 12.4l1.7 1.7M3.9 14.1l1.7-1.7M12.4 5.6l1.7-1.7"/>',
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
