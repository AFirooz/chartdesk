// The drawing toolbar down the left side: the tools, then hide all / show all,
// delete all and the drawing list for the current symbol.

import type { ToolName } from '../drawings/layer';
import { iconButton, setIcon, type IconName } from './icons';

const TOOLS: { tool: ToolName; icon: IconName; title: string }[] = [
  { tool: 'select', icon: 'select', title: 'Select (Esc)' },
  { tool: 'line', icon: 'line', title: 'Trend line: click two points' },
  { tool: 'hline', icon: 'hline', title: 'Horizontal line: click once' },
  { tool: 'box', icon: 'box', title: 'Box: click two corners' },
  { tool: 'frvp', icon: 'frvp', title: 'Volume profile (fixed range): click the start, then the end' },
];

export interface DrawbarHandlers {
  onPick(tool: ToolName): void;
  onToggleHidden(): void;
  onDeleteAll(): void;
  onList(): void;
}

export class Drawbar {
  private readonly buttons = new Map<ToolName, HTMLButtonElement>();
  private readonly hideButton: HTMLButtonElement;
  private readonly deleteButton: HTMLButtonElement;

  constructor(root: HTMLElement, handlers: DrawbarHandlers) {
    for (const { tool, icon, title } of TOOLS) {
      const button = iconButton(icon, title, () => handlers.onPick(tool));
      button.dataset.tool = tool;
      this.buttons.set(tool, button);
      root.append(button);
    }
    const separator = document.createElement('hr');
    this.hideButton = iconButton('eye', 'Hide all drawings', handlers.onToggleHidden);
    this.deleteButton = iconButton('trash', 'Delete all drawings on this symbol', handlers.onDeleteAll);
    const list = iconButton('list', 'Drawing list', handlers.onList);
    root.append(separator, this.hideButton, this.deleteButton, list);
    this.setTool('select');
  }

  setTool(active: ToolName): void {
    for (const [tool, button] of this.buttons) button.classList.toggle('active', tool === active);
  }

  setAllHidden(hidden: boolean): void {
    setIcon(this.hideButton, hidden ? 'eyeOff' : 'eye');
    this.hideButton.title = hidden ? 'Show all drawings' : 'Hide all drawings';
    this.hideButton.classList.toggle('active', hidden);
  }

  /** Delete all is off when there is nothing it would delete. */
  setDeletable(count: number): void {
    this.deleteButton.disabled = count === 0;
  }
}
