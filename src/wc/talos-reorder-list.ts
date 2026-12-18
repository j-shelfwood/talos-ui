/**
 * <talos-reorder-list> — change the order of items by dragging or from the
 * keyboard. It wires a server-rendered list; each item with a `data-value` is
 * one entry, in DOM order, and the element moves the items themselves.
 *
 *   <talos-reorder-list name="priority" label="Priority">
 *     <ul class="talos-list talos-list--divided">
 *       <li class="talos-list-row" data-value="backup">
 *         <span class="talos-reorder-list__handle" aria-hidden="true">⠿</span>
 *         <span class="talos-list-row__title">Nightly backup</span></li>
 *       …
 *     </ul>
 *   </talos-reorder-list>
 *
 * Items: the `[data-value]` children of the first <ul>/<ol> child, else of the
 * host. Each is focusable (one tab stop, roving) and described by the key help.
 *
 * Keys on an item: ArrowUp/ArrowDown (Left/Right with
 * `orientation="horizontal"`), Home and End move focus. Space or Enter picks
 * the item up; then the arrows, Home and End move it, Space or Enter drops it,
 * Escape puts it back where it was, and leaving the list drops it.
 * Alt+arrow moves the focused item one place at once. Each step is announced
 * ("Nightly backup, position 2 of 4").
 *
 * Pointer: press the item's `.talos-reorder-list__handle` (or anywhere on the
 * item when the list has no handles, except on its own controls) and drag;
 * the item moves as the pointer crosses its neighbours' midpoints and drops on
 * release.
 *
 * Attributes:
 *   value         the order, comma-separated `data-value`s (reflects); setting it
 *                 reorders the items (unknown values are ignored, unlisted items
 *                 keep their relative order after the listed ones)
 *   name          form field name: one `name=value` entry per item, in order
 *   label         accessible name of the group (default "Reorder list")
 *   orientation   {"vertical" | "horizontal"} list direction and arrow keys (default vertical)
 *   instructions  the key help (default "Press Space to pick up. Arrow keys
 *                 move, Space drops, Escape cancels.")
 *   disabled      no moving (flag)
 *
 * Property: el.value (string), el.values (string[]).
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, values, item, from, to } (item = the moved `data-value`,
 *           from/to its 0-based positions) — after a drop that changed the order.
 *
 * Form-associated: submits the order, resets to the order it had at first sight.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { announce, labelText, liveRegion } from "./control";
import { formatPlain } from "./format";

export interface ReorderChangeDetail {
  value: string;
  values: string[];
  item: string;
  from: number;
  to: number;
}

const HELP = "Press Space to pick up. Arrow keys move, Space drops, Escape cancels.";
const INTERACTIVE = "a[href], button, input, select, textarea, [contenteditable], [tabindex]:not([data-reorder-item])";

let seq = 0;

/** An item's entry in the order: its `data-value`. */
const valueOf = (item: HTMLElement): string => item.dataset.value ?? "";

export class TalosReorderList extends FormControl {
  static get observedAttributes() {
    return ["value", "label", "instructions", "disabled", "orientation"];
  }

  private observer: MutationObserver | null = null;
  private help: HTMLElement | null = null;
  /** The order when the items were first seen, restored by a form reset. */
  private initial: string[] | undefined;
  /** The item holding the roving tab stop. */
  private current: HTMLElement | null = null;
  /** A pick-up in progress: the item and the order it started from. */
  private grab: { item: HTMLElement; order: string[]; pointer?: number } | null = null;
  /** The element is moving an item itself: the blur that causes is not a leave. */
  private moving = false;

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "values"]);
    if (!this.hasAttribute("role")) this.setAttribute("role", "group");
    liveRegion(this);
    this.addEventListener("keydown", this.onKeydown);
    this.addEventListener("focusin", this.onFocusIn);
    this.addEventListener("focusout", this.onFocusOut);
    this.addEventListener("pointerdown", this.onPointerDown);
    this.observer ??= new MutationObserver(() => this.render());
    this.observer.observe(this, { childList: true, subtree: true });
    this.render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("keydown", this.onKeydown);
    this.removeEventListener("focusin", this.onFocusIn);
    this.removeEventListener("focusout", this.onFocusOut);
    this.removeEventListener("pointerdown", this.onPointerDown);
    this.observer?.disconnect();
    this.grab = null;
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    if (name === "value" && value !== null && value !== this.value) this.applyOrder(value.split(",").map((s) => s.trim()));
    this.render();
  }

  formResetCallback(): void {
    if (this.initial) {
      this.applyOrder(this.initial);
      this.setAttribute("value", this.initial.join(","));
    }
    this.render();
  }

  formStateRestoreCallback(state: unknown): void {
    if (typeof state === "string") this.value = state;
  }

  get value(): string {
    return this.values.join(",");
  }
  set value(v: string | string[]) {
    const list = Array.isArray(v) ? v : String(v ?? "").split(",");
    this.setAttribute("value", list.map((s) => s.trim()).filter(Boolean).join(","));
  }

  get values(): string[] {
    return this.items().map(valueOf);
  }
  set values(list: string[]) {
    this.value = list ?? [];
  }

  // --- model -----------------------------------------------------------------

  private container(): Element {
    return this.querySelector(":scope > ul, :scope > ol") ?? this;
  }

  private items(): HTMLElement[] {
    return [...this.container().children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.hasAttribute("data-value"));
  }

  private vertical(): boolean {
    return this.getAttribute("orientation") !== "horizontal";
  }

  /** Put the items in `order` (by data-value); the rest follow in their current order. */
  private applyOrder(order: string[]): void {
    const items = this.items();
    const by = new Map(items.map((i) => [valueOf(i), i]));
    const listed = order.map((v) => by.get(v)).filter((i): i is HTMLElement => !!i);
    const rest = items.filter((i) => !listed.includes(i));
    this.place([...listed, ...rest]);
  }

  /** Re-append the items in this order, keeping focus on the focused one. */
  private place(order: HTMLElement[]): void {
    const box = this.container();
    const focused = document.activeElement;
    const anchor = this.items().at(-1)?.nextSibling ?? null;
    this.moving = true;
    for (const item of order) box.insertBefore(item, anchor);
    this.moving = false;
    if (focused instanceof HTMLElement && order.includes(focused) && document.activeElement !== focused) {
      this.moving = true;
      focused.focus();
      this.moving = false;
    }
  }

  /** Move `item` to position `to` (0-based, clamped). */
  private moveTo(item: HTMLElement, to: number): void {
    const items = this.items();
    const from = items.indexOf(item);
    const target = Math.max(0, Math.min(items.length - 1, to));
    if (from < 0 || target === from) return;
    items.splice(from, 1);
    items.splice(target, 0, item);
    this.place(items);
  }

  private nameOf(item: HTMLElement): string {
    return item.dataset.label ?? labelText(item.querySelector<HTMLElement>(".talos-list-row__title, [data-label]") ?? item);
  }

  private where(item: HTMLElement): string {
    const items = this.items();
    return `${this.nameOf(item)}, position ${formatPlain(this, items.indexOf(item) + 1)} of ${formatPlain(this, items.length)}`;
  }

  // --- pick up, move, drop ---------------------------------------------------

  private pickUp(item: HTMLElement, pointer?: number): void {
    this.grab = { item, order: this.values, pointer };
    item.setAttribute("data-grabbed", "");
    if (pointer === undefined) announce(this, `Picked up ${this.where(item)}.`);
  }

  /** Drop the held item; announce and report the new order when it changed. */
  private drop(): void {
    const g = this.grab;
    if (!g) return;
    this.grab = null;
    g.item.removeAttribute("data-grabbed");
    const values = this.values;
    const item = valueOf(g.item);
    const from = g.order.indexOf(item);
    const to = values.indexOf(item);
    if (g.pointer === undefined || from !== to) announce(this, `Dropped ${this.where(g.item)}.`);
    if (from === to) return;
    this.setAttribute("value", values.join(","));
    fireValueChange<ReorderChangeDetail>(this, { value: values.join(","), values, item, from, to });
  }

  /** Put the held item back where the pick-up started. */
  private cancel(): void {
    const g = this.grab;
    if (!g) return;
    this.grab = null;
    g.item.removeAttribute("data-grabbed");
    this.applyOrder(g.order);
    announce(this, `Move cancelled. ${this.where(g.item)}.`);
  }

  // --- keyboard --------------------------------------------------------------

  private onKeydown = (e: KeyboardEvent): void => {
    const item = this.itemOf(e.target);
    if (!item || e.target !== item) return;
    const items = this.items();
    const i = items.indexOf(item);
    const [prev, next] = this.vertical() ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    const held = this.grab?.item === item;
    const disabled = this.isDisabled();
    let to: number | null = null;
    switch (e.key) {
      case prev: to = i - 1; break;
      case next: to = i + 1; break;
      case "Home": to = 0; break;
      case "End": to = items.length - 1; break;
      case " ":
      case "Enter":
        if (disabled) return;
        e.preventDefault();
        if (held) this.drop();
        else this.pickUp(item);
        return;
      case "Escape":
        if (!held) return;
        e.preventDefault();
        this.cancel();
        return;
      default:
        return;
    }
    e.preventDefault();
    if ((held || (e.altKey && (e.key === prev || e.key === next))) && !disabled) {
      if (!held) this.pickUp(item);
      this.moveTo(item, to);
      if (held) announce(this, `${this.where(item)}.`);
      else this.drop();
      return;
    }
    const target = items[Math.max(0, Math.min(items.length - 1, to))];
    target?.focus();
  };

  private onFocusIn = (e: FocusEvent): void => {
    const item = this.itemOf(e.target);
    if (item && item !== this.current) {
      this.current = item;
      for (const it of this.items()) it.tabIndex = it === item ? 0 : -1;
    }
  };

  /** Leaving the held item (Tab, a click elsewhere) drops it where it is. */
  private onFocusOut = (e: FocusEvent): void => {
    if (this.moving || !this.grab || this.grab.pointer !== undefined) return;
    if (e.relatedTarget instanceof Node && this.grab.item.contains(e.relatedTarget)) return;
    this.drop();
  };

  // --- pointer ---------------------------------------------------------------

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.isDisabled() || this.grab) return;
    const item = this.itemOf(e.target);
    if (!item || !(e.target instanceof Element)) return;
    const handle = e.target.closest(".talos-reorder-list__handle");
    const handles = !!this.container().querySelector(".talos-reorder-list__handle");
    if (handles ? !handle || !item.contains(handle) : e.target.closest(INTERACTIVE) && e.target.closest(INTERACTIVE) !== item) return;
    e.preventDefault();
    item.focus();
    this.pickUp(item, e.pointerId);
    try {
      item.setPointerCapture(e.pointerId);
    } catch {
      /* a synthetic pointer: the document listeners below still follow it */
    }
    const move = (ev: PointerEvent) => this.onPointerMove(ev);
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      if (ev.type === "pointercancel") this.cancel();
      else this.drop();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  };

  /** The held item goes after every neighbour whose midpoint the pointer has passed. */
  private onPointerMove(e: PointerEvent): void {
    const g = this.grab;
    if (!g || e.pointerId !== g.pointer) return;
    const at = this.vertical() ? e.clientY : e.clientX;
    const mid = (it: HTMLElement) => {
      const r = it.getBoundingClientRect();
      return this.vertical() ? r.top + r.height / 2 : r.left + r.width / 2;
    };
    const to = this.items().filter((it) => it !== g.item && mid(it) < at).length;
    this.moveTo(g.item, to);
  }

  private itemOf(t: EventTarget | null): HTMLElement | null {
    if (!(t instanceof Element)) return null;
    const items = this.items();
    return items.find((i) => i === t || i.contains(t)) ?? null;
  }

  // --- render ----------------------------------------------------------------

  protected render(): void {
    this.observer?.takeRecords();
    const items = this.items();
    if (this.initial === undefined && items.length) {
      const attr = this.getAttribute("value");
      if (attr) this.applyOrder(attr.split(",").map((s) => s.trim()));
      this.initial = this.values;
    }
    if (!this.help) {
      this.help = document.createElement("span");
      this.help.id = `talos-reorder-help-${++seq}`;
      this.help.hidden = true;
      this.help.setAttribute("data-reorder-help", "");
      this.append(this.help);
    }
    const help = this.getAttribute("instructions") ?? HELP;
    if (this.help.textContent !== help) this.help.textContent = help;
    if (!this.current || !items.includes(this.current)) this.current = items[0] ?? null;
    for (const it of items) {
      it.setAttribute("data-reorder-item", "");
      it.tabIndex = it === this.current ? 0 : -1;
      it.setAttribute("aria-describedby", this.help.id);
    }
    this.setAttribute("aria-label", this.getAttribute("label") || "Reorder list");
    if (this.isDisabled()) this.setAttribute("aria-disabled", "true");
    else this.removeAttribute("aria-disabled");
    if (items.length && typeof FormData === "function") {
      const data = new FormData();
      for (const v of this.values) data.append(this.name, v);
      this.setFormValue(data, this.value);
    } else this.setFormValue(null);
    this.observer?.takeRecords();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-reorder-list": TalosReorderList;
  }
}
