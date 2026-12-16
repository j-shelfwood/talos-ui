/**
 * <talos-filter-toolbar> — narrow a list with filters. It wires server-rendered
 * markup: a `.talos-toolbar` of `.talos-chip` filter toggles (each with its
 * count in `__meta`), a summary of the active filters and a clear-all button.
 *
 *   <talos-filter-toolbar name="status" label="Filter runs">
 *     <div class="talos-toolbar">
 *       <button class="talos-chip" data-filter="failed">
 *         <span class="talos-chip__title">Failed</span><span class="talos-chip__meta">3</span></button>
 *       <button class="talos-chip" data-filter="running">
 *         <span class="talos-chip__title">Running</span><span class="talos-chip__meta">12</span></button>
 *       <span class="talos-toolbar__spacer"></span>
 *       <span class="talos-filter-toolbar__summary" data-summary></span>
 *       <button class="talos-button talos-button--ghost talos-button--sm talos-filter-toolbar__clear" data-clear>Clear all</button>
 *     </div>
 *   </talos-filter-toolbar>
 *
 * Filters: every `[data-filter]` button inside; a press flips its
 * `aria-pressed` (the chip's toggle look). The clear button (`[data-clear]`)
 * releases them all, is disabled while none is on, and hands focus to the
 * first filter. The summary (`[data-summary]`) reads the active filters, and
 * every change is announced through a polite live region.
 *
 * Attributes:
 *   value        the active filters, comma-separated in markup order (reflects);
 *                absent at first connect = the chips marked aria-pressed="true"
 *   name         form field name: one `name=filter` entry per active filter
 *   label        accessible name of the group (default "Filters")
 *   summary      summary template; `{count}` and `{filters}` are filled
 *                (default "{count} active: {filters}")
 *   empty-label  summary with no filter on (default "No filters")
 *   disabled     filters and clear do nothing (flag)
 *
 * Property: el.value (string, comma list), el.values (string[]); both reflect.
 * Method:   el.clear() — release every filter, as the clear button does.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, values } — fired on a user change.
 *
 * Form-associated: submits one entry per active filter, nothing with none;
 * resets to the filters it had at first connect.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { announce, labelText, liveRegion } from "./control";
import { formatPlain } from "./format";

export interface FilterChangeDetail {
  value: string;
  values: string[];
}

const SUMMARY = "{count} active: {filters}";
const EMPTY = "No filters";

export class TalosFilterToolbar extends FormControl {
  static get observedAttributes() {
    return ["value", "label", "summary", "empty-label", "disabled"];
  }

  private observer: MutationObserver | null = null;
  /** The value once the first filters were seen, restored by a form reset. */
  private initial: string | null | undefined;

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "values"]);
    if (!this.hasAttribute("role")) this.setAttribute("role", "group");
    liveRegion(this);
    this.addEventListener("click", this.onClick);
    // Filters that land after connect (a streaming parse, a server morph) are wired on arrival.
    this.observer ??= new MutationObserver(() => this.render());
    this.observer.observe(this, { childList: true, subtree: true });
    this.render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("click", this.onClick);
    this.observer?.disconnect();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  formResetCallback(): void {
    if (this.initial == null) this.removeAttribute("value");
    else this.setAttribute("value", this.initial);
  }

  get value(): string {
    return this.values.join(",");
  }
  set value(v: string | string[]) {
    const list = Array.isArray(v) ? v : String(v ?? "").split(",");
    this.setAttribute("value", list.map((s) => s.trim()).filter(Boolean).join(","));
  }

  /** The active filters in markup order; unknown names in `value` are dropped. */
  get values(): string[] {
    const on = new Set((this.getAttribute("value") ?? "").split(",").map((s) => s.trim()));
    return this.filters().map(filterOf).filter((f) => on.has(f));
  }
  set values(list: string[]) {
    this.value = list ?? [];
  }

  /** Release every filter, announce it and move focus to the first filter. */
  clear(): void {
    if (this.isDisabled()) return;
    const had = this.values.length > 0;
    this.setAttribute("value", "");
    this.filters()[0]?.focus();
    if (had) this.changed();
  }

  /** The filter buttons, in markup order. */
  private filters(): HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>("button[data-filter]")];
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target instanceof Element ? e.target : null;
    const clear = target?.closest<HTMLButtonElement>("button[data-clear]");
    if (clear && this.contains(clear)) return this.clear();
    const chip = target?.closest<HTMLButtonElement>("button[data-filter]");
    if (!chip || !this.contains(chip) || this.isDisabled()) return;
    const on = new Set(this.values);
    const f = filterOf(chip);
    if (on.has(f)) on.delete(f);
    else on.add(f);
    this.setAttribute("value", this.filters().map(filterOf).filter((x) => on.has(x)).join(","));
    this.changed();
  };

  private changed(): void {
    announce(this, this.summaryText());
    const values = this.values;
    fireValueChange<FilterChangeDetail>(this, { value: values.join(","), values });
  }

  private summaryText(): string {
    const on = new Set(this.values);
    const active = this.filters().filter((b) => on.has(filterOf(b)));
    if (!active.length) return this.getAttribute("empty-label") ?? EMPTY;
    const names = active.map((b) => labelText(b.querySelector<HTMLElement>(".talos-chip__title, [data-label]") ?? b));
    return (this.getAttribute("summary") ?? SUMMARY)
      .replace("{count}", formatPlain(this, active.length))
      .replace("{filters}", names.join(", "));
  }

  /**
   * The first time filters are present (at connect, or when a streaming parse
   * delivers them later): without a value attribute the chips marked
   * aria-pressed="true" are the state. That state is the reset target.
   */
  private seed(): void {
    if (this.initial !== undefined || !this.filters().length) return;
    if (!this.hasAttribute("value")) {
      const on = this.filters().filter((b) => b.getAttribute("aria-pressed") === "true").map(filterOf);
      if (on.length) this.setAttribute("value", on.join(","));
    }
    this.initial = this.getAttribute("value");
  }

  protected render(): void {
    this.observer?.takeRecords();
    this.seed();
    const on = new Set(this.values);
    const disabled = this.isDisabled();
    for (const chip of this.filters()) {
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(on.has(filterOf(chip))));
      if (disabled) chip.setAttribute("aria-disabled", "true");
      else chip.removeAttribute("aria-disabled");
    }
    for (const clear of this.querySelectorAll<HTMLButtonElement>("button[data-clear]")) {
      clear.type = "button";
      clear.disabled = disabled || on.size === 0;
    }
    const summary = this.querySelector<HTMLElement>("[data-summary]");
    const text = this.summaryText();
    if (summary && summary.textContent !== text) summary.textContent = text;
    this.setAttribute("aria-label", this.getAttribute("label") || "Filters");
    if (on.size && typeof FormData === "function") {
      const data = new FormData();
      for (const v of this.values) data.append(this.name, v);
      this.setFormValue(data, this.value);
    } else this.setFormValue(null);
    this.observer?.takeRecords();
  }
}

/** A filter button's name. */
const filterOf = (b: HTMLElement): string => b.dataset.filter ?? "";

declare global {
  interface HTMLElementTagNameMap {
    "talos-filter-toolbar": TalosFilterToolbar;
  }
}
