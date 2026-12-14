/**
 * The shadow listbox behind `<talos-combobox>` and `<talos-command>` (WAI-ARIA
 * APG listbox driven by `aria-activedescendant`). The host reads its items from
 * light-DOM children and hands them over with `set()`; this module builds the
 * option elements (grouped under `role="group"` headers), tracks the active
 * option, moves it over the options that are shown and enabled, and points the
 * host's combobox element at it.
 *
 * Which options are shown is the host's call (`visible`), so a host can filter
 * by substring, fuzzily, or not at all. The active option is kept by value
 * across `set()`, so a list replaced by a Livewire morph keeps the item the
 * user was on when that value is still in it.
 */

/** One item, as the listbox renders it. */
export interface ListboxItem {
  value: string;
  label: string;
  disabled: boolean;
  /** The group heading it sits under, or null. */
  group: string | null;
  /** Trailing hint text, such as a shortcut. */
  hint?: string | null;
}

export class Listbox<T extends ListboxItem = ListboxItem> {
  items: T[] = [];
  /** The option element per entry of `items`. */
  els: HTMLElement[] = [];
  /** Index into `items` of the visually focused option, or -1. */
  active = -1;

  constructor(
    /** The `role="listbox"` element. */
    readonly el: HTMLElement,
    /** Shown in place of the options when none is visible. */
    readonly empty: HTMLElement,
    /** Whether item `i` is shown. */
    private readonly visible: (i: number) => boolean = () => true,
  ) {
    empty.classList.add("empty");
    empty.setAttribute("part", "empty");
    empty.setAttribute("role", "presentation");
  }

  /** Replace the items and rebuild the option elements; the active option follows its value. */
  set(items: T[]): void {
    const was = this.items[this.active]?.value;
    this.items = items;
    const nodes: HTMLElement[] = [];
    this.els = [];
    let groupEl: HTMLElement | null = null;
    let groupName: string | null = null;
    items.forEach((o, i) => {
      if (o.group !== groupName || (o.group !== null && !groupEl)) {
        groupName = o.group;
        groupEl = null;
        if (o.group !== null) {
          groupEl = document.createElement("div");
          groupEl.className = "group";
          groupEl.setAttribute("role", "group");
          groupEl.setAttribute("part", "group");
          const head = document.createElement("div");
          head.className = "group-label";
          head.id = `g-${i}`;
          head.setAttribute("part", "group-label");
          head.setAttribute("role", "presentation");
          head.textContent = o.group;
          groupEl.setAttribute("aria-labelledby", head.id);
          groupEl.append(head);
          nodes.push(groupEl);
        }
      }
      const el = document.createElement("div");
      el.className = "option";
      el.id = `o-${i}`;
      el.setAttribute("role", "option");
      el.setAttribute("part", "option");
      el.dataset.index = String(i);
      if (o.hint) {
        const label = document.createElement("span");
        label.className = "label";
        label.textContent = o.label;
        const hint = document.createElement("kbd");
        hint.className = "hint";
        hint.setAttribute("part", "hint");
        hint.textContent = o.hint;
        el.append(label, hint);
      } else el.textContent = o.label;
      if (o.disabled) el.setAttribute("aria-disabled", "true");
      this.els.push(el);
      if (groupEl) groupEl.append(el);
      else nodes.push(el);
    });
    this.el.replaceChildren(...nodes, this.empty);
    this.active = was === undefined ? -1 : items.findIndex((o) => o.value === was);
  }

  /** Indices of the options that are shown and can be chosen. */
  navigable(): number[] {
    const out: number[] = [];
    this.items.forEach((o, i) => {
      if (!o.disabled && this.visible(i)) out.push(i);
    });
    return out;
  }

  /** Move the active option `delta` steps over the navigable ones, clamped at the ends. */
  move(delta: number): void {
    const nav = this.navigable();
    if (!nav.length) return;
    const at = nav.indexOf(this.active);
    const k = at < 0 ? (delta > 0 ? 0 : nav.length - 1) : Math.max(0, Math.min(nav.length - 1, at + delta));
    this.active = nav[k];
  }

  /** Make the first or last navigable option active (-1 when there is none). */
  edge(which: "first" | "last"): void {
    const nav = this.navigable();
    this.active = (which === "first" ? nav[0] : nav[nav.length - 1]) ?? -1;
  }

  /** Keep the active option if it is still navigable, else take the first. */
  settle(): void {
    if (!this.navigable().includes(this.active)) this.edge("first");
  }

  /** The item index of the option an event landed on, or -1. */
  indexAt(target: EventTarget | null): number {
    const el = (target as Element | null)?.closest?.<HTMLElement>(".option");
    return el?.dataset.index ? Number(el.dataset.index) : -1;
  }

  /**
   * Reflect visibility, `aria-selected` (from `selected`), the active class and
   * the empty text; then point `control` at the active option while `expanded`.
   */
  render(control: HTMLElement, expanded: boolean, selected: ReadonlySet<string>, emptyLabel: string): void {
    let shown = 0;
    this.els.forEach((el, i) => {
      const show = this.visible(i);
      el.hidden = !show;
      if (show) shown++;
      el.setAttribute("aria-selected", String(selected.has(this.items[i].value)));
      el.classList.toggle("active", i === this.active);
    });
    for (const g of this.el.querySelectorAll<HTMLElement>(".group")) {
      g.hidden = !g.querySelector(".option:not([hidden])");
    }
    this.empty.hidden = shown > 0;
    this.empty.textContent = emptyLabel;
    const activeEl = this.els[this.active];
    if (expanded && activeEl && !activeEl.hidden) {
      control.setAttribute("aria-activedescendant", activeEl.id);
      activeEl.scrollIntoView?.({ block: "nearest" });
    } else control.removeAttribute("aria-activedescendant");
  }
}
