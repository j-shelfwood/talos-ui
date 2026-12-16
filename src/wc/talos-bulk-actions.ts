/**
 * <talos-bulk-actions> — the bar a selection raises. It watches the row
 * checkboxes of a `.talos-table` or list, shows while one or more is checked,
 * states the count, holds the actions and clears the selection.
 *
 *   <table id="runs" class="talos-table">
 *     <thead><tr><th><input type="checkbox" class="talos-checkbox" data-select-all aria-label="Select all runs"></th>…</tr></thead>
 *     <tbody><tr><td><input type="checkbox" class="talos-checkbox" value="42" aria-label="Select run 42"></td>…</tr></tbody>
 *   </table>
 *   <talos-bulk-actions for="runs">
 *     <button class="talos-button talos-button--sm">Archive</button>
 *     <button class="talos-button talos-button--ghost talos-button--sm" data-clear>Clear selection</button>
 *   </talos-bulk-actions>
 *
 * The bar is the host (it takes the `.talos-bulk-actions` class and the
 * chamfer); the count goes in its `[data-count]` child, created when absent.
 * A `[data-select-all]` checkbox in the target checks or clears every row and
 * shows checked or mixed (indeterminate) for the rows. `[data-clear]` (or
 * `clear()`) unchecks them all and puts focus on the select-all checkbox,
 * else the first row checkbox, so focus never drops with the bar. Each count
 * change and the clear are announced through a polite live region. A checked
 * row is tinted by talos-list.css (`.talos-table` rows, `.talos-list-row`).
 *
 * Attributes:
 *   for            id of the table or list holding the checkboxes (default: the parent)
 *   select         selector of the row checkboxes inside it
 *                  (default `input[type="checkbox"]:not([data-select-all])`)
 *   count-label    count text, `{count}` filled (default "{count} selected")
 *   cleared-label  announced on clear (default "Selection cleared")
 *   label          accessible name of the bar (default "Bulk actions")
 *
 * Properties: el.count (number), el.selected (the checked inputs),
 *             el.values (their `value`s).
 * Methods:    el.clear(); el.refresh() — recount after checking rows from code
 *             (rows added or removed are recounted on their own).
 * Events:     talos:select — detail = { count, values } — on a user change of
 *             the selection (a row, select-all, clear). Composed, bubbling.
 */
import { announce, liveRegion } from "./control";
import { elementBase } from "./base";
import { formatPlain } from "./format";

export interface BulkSelectDetail {
  count: number;
  values: string[];
}

const ROWS = 'input[type="checkbox"]:not([data-select-all])';

export class TalosBulkActions extends elementBase() {
  static get observedAttributes() {
    return ["for", "select", "count-label", "label"];
  }

  private watched: Element | null = null;
  private observer: MutationObserver | null = null;
  private lastCount = -1;

  connectedCallback(): void {
    this.classList.add("talos-bulk-actions");
    if (!this.hasAttribute("role")) this.setAttribute("role", "group");
    liveRegion(this);
    document.addEventListener("change", this.onChange, true);
    this.addEventListener("click", this.onClick);
    this.refresh();
  }

  disconnectedCallback(): void {
    document.removeEventListener("change", this.onChange, true);
    this.removeEventListener("click", this.onClick);
    this.observer?.disconnect();
    this.watched = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.refresh();
  }

  /** The element holding the checkboxes: the `for` target, else the parent. */
  get target(): Element | null {
    const id = this.getAttribute("for");
    return id ? (this.getRootNode() as Document | ShadowRoot).getElementById?.(id) ?? document.getElementById(id) : this.parentElement;
  }

  get selected(): HTMLInputElement[] {
    return this.rows().filter((c) => c.checked);
  }

  get values(): string[] {
    return this.selected.map((c) => c.value);
  }

  get count(): number {
    return this.selected.length;
  }

  /** Uncheck every row, announce it, and keep focus in the table. */
  clear(): void {
    const had = this.count > 0;
    for (const c of this.rows()) c.checked = false;
    this.render(false);
    this.home()?.focus();
    announce(this, this.getAttribute("cleared-label") ?? "Selection cleared");
    if (had) this.emit();
  }

  /** Recount after the selection changed without a change event. */
  refresh(): void {
    this.render(false);
  }

  private rows(): HTMLInputElement[] {
    const t = this.target;
    if (!t) return [];
    return [...t.querySelectorAll<HTMLInputElement>(this.getAttribute("select") || ROWS)].filter((c) => !this.contains(c));
  }

  private selectAll(): HTMLInputElement | null {
    return this.target?.querySelector<HTMLInputElement>("input[type=checkbox][data-select-all]") ?? null;
  }

  /** Where focus goes when the bar goes away: select-all, else the first row checkbox. */
  private home(): HTMLInputElement | null {
    return this.selectAll() ?? this.rows()[0] ?? null;
  }

  private onChange = (e: Event): void => {
    const input = e.target;
    const t = this.target;
    if (!(input instanceof HTMLInputElement) || !t?.contains(input)) return;
    if (input.matches("[data-select-all]")) {
      for (const c of this.rows()) c.checked = input.checked;
    } else if (!this.rows().includes(input)) return;
    this.render(true);
    this.emit();
  };

  private onClick = (e: MouseEvent): void => {
    const clear = e.target instanceof Element ? e.target.closest("[data-clear]") : null;
    if (clear && this.contains(clear)) this.clear();
  };

  private emit(): void {
    this.dispatchEvent(new CustomEvent<BulkSelectDetail>("talos:select", { detail: { count: this.count, values: this.values }, bubbles: true, composed: true }));
  }

  private countText(n: number): string {
    return (this.getAttribute("count-label") ?? "{count} selected").replace("{count}", formatPlain(this, n));
  }

  private render(announceCount: boolean): void {
    this.watch();
    const rows = this.rows();
    const n = rows.filter((c) => c.checked).length;
    const all = this.selectAll();
    if (all) {
      all.checked = n > 0 && n === rows.length;
      all.indeterminate = n > 0 && n < rows.length;
    }
    let counter = this.querySelector<HTMLElement>("[data-count]");
    if (!counter) {
      counter = document.createElement("span");
      counter.className = "talos-bulk-actions__count";
      counter.setAttribute("data-count", "");
      this.prepend(counter);
    }
    const text = this.countText(n);
    if (counter.textContent !== text) counter.textContent = text;
    this.toggleAttribute("data-empty", n === 0);
    this.setAttribute("aria-label", this.getAttribute("label") || "Bulk actions");
    // The bar is going away under the focus (an action removed the rows): keep focus in the table.
    if (n === 0 && this.contains(document.activeElement) && document.activeElement !== this) this.home()?.focus();
    if (announceCount && n !== this.lastCount && n > 0) announce(this, text);
    this.lastCount = n;
  }

  /** Recount when rows are added to or removed from the target. */
  private watch(): void {
    const t = this.target;
    if (t === this.watched) return;
    this.observer?.disconnect();
    this.watched = t;
    if (!t) return;
    this.observer ??= new MutationObserver(() => this.render(false));
    this.observer.observe(t, { childList: true, subtree: true });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-bulk-actions": TalosBulkActions;
  }
}
