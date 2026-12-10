// The drawing toolbar down the left side: the tools, then hide all / show all and
// the drawing list for the current symbol. "Delete all" is inside the list, so it
// is never one click away.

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
  onList(): void;
}

export class Drawbar {
  private readonly buttons = new Map<ToolName, HTMLButtonElement>();
  private readonly hideButton: HTMLButtonElement;

  constructor(root: HTMLElement, handlers: DrawbarHandlers) {
    for (const { tool, icon, title } of TOOLS) {
      const button = iconButton(icon, title, () => handlers.onPick(tool));
      button.dataset.tool = tool;
      this.buttons.set(tool, button);
      root.append(button);
    }
    const separator = document.createElement('hr');
    this.hideButton = iconButton('eye', 'Hide all drawings on this symbol', handlers.onToggleHidden);
    const list = iconButton('list', 'Drawing list', handlers.onList);
    root.append(separator, this.hideButton, list);
    this.setTool('select');
  }

  setTool(active: ToolName): void {
    for (const [tool, button] of this.buttons) button.classList.toggle('active', tool === active);
  }

  setAllHidden(hidden: boolean): void {
    setIcon(this.hideButton, hidden ? 'eyeOff' : 'eye');
    this.hideButton.title = hidden
      ? 'Show all drawings on this symbol'
      : 'Hide all drawings on this symbol';
    this.hideButton.classList.toggle('active', hidden);
  }
}
