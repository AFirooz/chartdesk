// The drawing toolbar down the left side.

import type { ToolName } from '../drawings/layer';

const TOOLS: { tool: ToolName; icon: string; title: string }[] = [
  { tool: 'select', icon: '↖', title: 'Select (Esc)' },
  { tool: 'line', icon: '╱', title: 'Trend line: click two points' },
  { tool: 'hline', icon: '─', title: 'Horizontal line: click once' },
  { tool: 'box', icon: '▭', title: 'Box: click two corners' },
  { tool: 'frvp', icon: '▤', title: 'Volume profile (fixed range): click the start, then the end' },
];

export class Drawbar {
  private readonly buttons = new Map<ToolName, HTMLButtonElement>();

  constructor(root: HTMLElement, onPick: (tool: ToolName) => void) {
    for (const { tool, icon, title } of TOOLS) {
      const button = document.createElement('button');
      button.textContent = icon;
      button.title = title;
      button.dataset.tool = tool;
      button.addEventListener('click', () => onPick(tool));
      this.buttons.set(tool, button);
      root.append(button);
    }
    this.setTool('select');
  }

  setTool(active: ToolName): void {
    for (const [tool, button] of this.buttons) button.classList.toggle('active', tool === active);
  }
}
