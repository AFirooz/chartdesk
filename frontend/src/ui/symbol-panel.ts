// The right panel: the owner's symbol list. Add the current symbol with "+",
// remove, flag, drag to reorder, click to load. Each row shows the last price and
// the change since the previous daily close, refreshed while the panel is open
// and the page is visible (quote-poller.ts). Below it, the current symbol's notes
// (notes-editor.ts). Collapses to the handle on its left edge; open or closed is
// remembered.

import {
  symbolKey,
  type AssetClass,
  type AssetClassInfo,
} from "../api/client";
import { formatPrice } from "../chart/price";
import {
  addSymbol,
  loadList,
  loadPanelOpen,
  moveSymbol,
  removeSymbol,
  sameSymbol,
  saveList,
  savePanelOpen,
  toggleFlag,
  type ListedSymbol,
} from "../watchlist";
import { iconButton, setIcon } from "./icons";
import { NotesEditor } from "./notes-editor";
import { QuotePoller } from "./quote-poller";

interface QuoteCells {
  last: HTMLElement;
  change: HTMLElement;
  percent: HTMLElement;
}

/** "+1,234.50", "-0.00012"; "" when there is no previous close. */
function signed(value: number | null, precision: number, suffix = ""): string {
  if (value === null) return "";
  const text = formatPrice(Math.abs(value), precision);
  if (Number(text.replace(/,/g, "")) === 0)
    return `${formatPrice(0, precision)}${suffix}`;
  return `${value > 0 ? "+" : "-"}${text}${suffix}`;
}

export class SymbolPanel {
  private list = loadList();
  private current?: ListedSymbol;
  private classes: AssetClassInfo[] = [];
  private readonly handle: HTMLButtonElement;
  private readonly addButton: HTMLButtonElement;
  private readonly rows = document.createElement("ul");
  private dragFrom = -1;
  private readonly cells = new Map<string, QuoteCells>();
  private readonly quotes: QuotePoller;
  private readonly notes = new NotesEditor(() => this.render()); // the rows' note marks

  constructor(
    private readonly root: HTMLElement,
    private readonly onPick: (item: ListedSymbol) => void,
  ) {
    this.handle = iconButton("chevronRight", "", () =>
      this.setOpen(!this.isOpen),
    );
    this.handle.classList.add("panel-handle");

    const heading = document.createElement("h4");
    heading.textContent = "Symbols";
    this.addButton = iconButton("plus", "", () => {
      if (this.current) this.add(this.current);
    });
    const header = document.createElement("header");
    header.append(heading, this.addButton);
    const columns = document.createElement("div");
    columns.className = "symbol-columns";
    for (const label of ["", "Symbol", "Last", "Chg", "Chg%"]) {
      const cell = document.createElement("span");
      cell.textContent = label;
      columns.append(cell);
    }

    this.rows.className = "symbol-list";
    const body = document.createElement("div");
    body.className = "panel-body";
    body.append(header, columns, this.rows, this.notes.element);
    root.append(this.handle, body);
    this.quotes = new QuotePoller(
      () => (this.isOpen && this.classes.length > 0 ? this.enabledList() : []),
      (items) => items.forEach((item) => this.paintQuote(item)),
    );
    this.setOpen(loadPanelOpen());
  }

  /** Called after the owner changes the list. */
  onListChange?: () => void;

  get symbols(): readonly ListedSymbol[] {
    return this.list;
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("closed");
  }

  setAssetClasses(classes: AssetClassInfo[]): void {
    this.classes = classes;
    this.render();
    this.quotes.refresh();
  }

  /** The symbol on the chart: outlined in the list, and what "+" adds. */
  setCurrent(item: ListedSymbol): void {
    const changed = !this.current || !sameSymbol(this.current, item);
    this.current = item;
    if (changed) this.notes.show(item);
    this.render();
  }

  private setOpen(open: boolean): void {
    this.root.classList.toggle("closed", !open);
    setIcon(this.handle, open ? "chevronRight" : "chevronLeft");
    this.handle.title = open ? "Hide the symbol list" : "Show the symbol list";
    savePanelOpen(open);
    this.quotes.refresh();
  }

  private paintQuote(item: ListedSymbol): void {
    const cells = this.cells.get(symbolKey(item));
    if (!cells) return;
    const quote = this.quotes.get(item);
    const ok = quote && !quote.error ? quote : undefined;
    cells.last.textContent = ok
      ? formatPrice(ok.last, ok.price_precision)
      : "—";
    cells.last.title = quote?.error ? quote.error.message : "";
    cells.change.textContent = ok ? signed(ok.change, ok.price_precision) : "";
    cells.percent.textContent = ok ? signed(ok.change_pct, 2, "%") : "";
    const direction = !ok || !ok.change ? "" : ok.change > 0 ? "up" : "down";
    for (const cell of [cells.change, cells.percent]) {
      cell.classList.toggle("up", direction === "up");
      cell.classList.toggle("down", direction === "down");
    }
  }

  private enabled(assetClass: AssetClass): boolean {
    return (
      this.classes.find((info) => info.asset_class === assetClass)?.enabled ??
      true
    );
  }

  private enabledList(): ListedSymbol[] {
    return this.list.filter((item) => this.enabled(item.assetClass));
  }

  private add(item: ListedSymbol): void {
    this.setList(addSymbol(this.list, item));
    this.quotes.refresh();
  }

  private setList(list: ListedSymbol[]): void {
    this.list = list;
    saveList(list);
    this.render();
    this.onListChange?.();
  }

  private render(): void {
    const current = this.current;
    const listed =
      !!current && this.list.some((entry) => sameSymbol(entry, current));
    this.addButton.disabled = !current || listed;
    this.addButton.title = !current
      ? "Add the current symbol"
      : listed
        ? `${current.symbol} is in the list`
        : `Add ${current.symbol}`;

    this.cells.clear();
    if (this.list.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "No symbols yet. Add this one with +.";
      this.rows.replaceChildren(empty);
      return;
    }
    this.rows.replaceChildren(
      ...this.list.map((item, index) => this.row(item, index)),
    );
  }

  private row(item: ListedSymbol, index: number): HTMLLIElement {
    const row = document.createElement("li");
    row.className = "symbol-row";
    row.draggable = true;
    const enabled = this.enabled(item.assetClass);
    row.classList.toggle(
      "current",
      !!this.current && sameSymbol(item, this.current),
    );
    row.classList.toggle("disabled", !enabled);
    row.title = enabled
      ? `Show ${item.symbol}. Drag to reorder.`
      : "No data provider is set up for this asset class.";

    const flag = iconButton(
      "flag",
      item.flagged ? "Remove the flag" : "Flag",
      () => this.setList(toggleFlag(this.list, item)),
    );
    flag.classList.add("flag");
    flag.classList.toggle("on", !!item.flagged);
    const name = document.createElement("span");
    name.className = "symbol";
    const symbol = document.createElement("span");
    symbol.textContent = item.symbol;
    name.append(symbol);
    if (this.notes.has(item)) {
      const mark = document.createElement("span");
      mark.className = "note-mark";
      mark.title = "Has notes";
      name.append(mark);
    }
    const cells: QuoteCells = {
      last: document.createElement("span"),
      change: document.createElement("span"),
      percent: document.createElement("span"),
    };
    for (const cell of Object.values(cells)) cell.className = "quote";
    const remove = iconButton("close", "Remove from the list", () =>
      this.setList(removeSymbol(this.list, item)),
    );
    remove.classList.add("remove");
    for (const button of [flag, remove]) {
      button.addEventListener("click", (event) => event.stopPropagation());
      button.draggable = false;
    }
    row.append(flag, name, cells.last, cells.change, cells.percent, remove);
    this.cells.set(symbolKey(item), cells);
    this.paintQuote(item);

    row.addEventListener("click", () => {
      if (enabled) this.onPick(item);
    });
    row.addEventListener("dragstart", (event) => {
      this.dragFrom = index;
      event.dataTransfer?.setData("text/plain", item.symbol);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      row.classList.add("dragging");
    });
    row.addEventListener("dragover", (event) => {
      if (this.dragFrom < 0) return;
      event.preventDefault();
      const after = this.isLowerHalf(row, event);
      this.clearDropMarks();
      row.classList.add(after ? "drop-after" : "drop-before");
    });
    row.addEventListener("drop", (event) => {
      if (this.dragFrom < 0) return;
      event.preventDefault();
      let to = index + (this.isLowerHalf(row, event) ? 1 : 0);
      if (this.dragFrom < to) to -= 1;
      const from = this.dragFrom;
      this.dragFrom = -1;
      this.setList(moveSymbol(this.list, from, to));
    });
    row.addEventListener("dragend", () => {
      this.dragFrom = -1;
      this.clearDropMarks();
      row.classList.remove("dragging");
    });
    return row;
  }

  private isLowerHalf(row: HTMLElement, event: DragEvent): boolean {
    const box = row.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2;
  }

  private clearDropMarks(): void {
    for (const row of this.rows.children)
      row.classList.remove("drop-before", "drop-after");
  }
}
