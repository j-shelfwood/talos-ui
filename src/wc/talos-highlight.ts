/**
 * <talos-highlight> — one highlight box that slides between the items of a list
 * or tab row: to the item under the pointer or with focus, and back to the
 * selected item when both leave. Wrap the row; the items stay as they are.
 *
 *   <talos-highlight>
 *     <nav class="talos-tabs" role="tablist">
 *       <button role="tab" aria-selected="true">Runs</button>
 *       <button role="tab" aria-selected="false">Logs</button>
 *     </nav>
 *   </talos-highlight>
 *
 * Items: the descendants matching `items` (default: tabs, options, menu items,
 * links, buttons and list items). Selected: the item with aria-selected="true",
 * aria-current (not "false"), aria-pressed="true" or class `is-active`; with
 * none the box hides when nothing is hovered or focused. The box is an
 * aria-hidden `.talos-highlight__box` the element adds; it moves by transform
 * and resizes, eased by CSS, and jumps without easing when it first appears,
 * under `static` and under reduced motion.
 *
 * Attributes:
 *   items    CSS selector for the items (scoped to the element)
 *   static   no slide: the box jumps to each item
 *
 * Host: data-target ("hover" | "focus" | "selected") while the box shows.
 */
import { motionOff } from "./bands";
import { elementBase } from "./base";

const DEFAULT_ITEMS = "[role='tab'], [role='option'], [role='menuitem'], [role='radio'], a, button, li";
const SELECTED = "[aria-selected='true'], [aria-current]:not([aria-current='false']), [aria-pressed='true'], .is-active";
const BOX = "talos-highlight__box";
/** The attributes that move the selection; the observer watches only these (never the box's own style). */
const SELECTION_ATTRS = ["aria-selected", "aria-current", "aria-pressed", "class"];

type Target = "hover" | "focus" | "selected";

export class TalosHighlight extends elementBase() {
  static get observedAttributes() {
    return ["items"];
  }

  private box: HTMLElement | null = null;
  private hovered: HTMLElement | null = null;
  private focused: HTMLElement | null = null;
  private shown = false;
  private frame = 0;
  private selection$: MutationObserver | null = null;
  private size$: ResizeObserver | null = null;

  connectedCallback(): void {
    this.addEventListener("pointerover", this.onOver);
    this.addEventListener("pointerleave", this.onLeave);
    this.addEventListener("focusin", this.onFocusIn);
    this.addEventListener("focusout", this.onFocusOut);
    this.selection$ = new MutationObserver(() => this.place());
    this.selection$.observe(this, { subtree: true, childList: true, attributes: true, attributeFilter: SELECTION_ATTRS });
    if (typeof ResizeObserver !== "undefined") {
      this.size$ = new ResizeObserver(() => this.place(true));
      this.size$.observe(this);
    }
    this.place(true);
  }

  disconnectedCallback(): void {
    this.removeEventListener("pointerover", this.onOver);
    this.removeEventListener("pointerleave", this.onLeave);
    this.removeEventListener("focusin", this.onFocusIn);
    this.removeEventListener("focusout", this.onFocusOut);
    this.selection$?.disconnect();
    this.size$?.disconnect();
    this.selection$ = this.size$ = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.place(true);
  }

  private itemOf(node: EventTarget | null): HTMLElement | null {
    if (!(node instanceof Element)) return null;
    const item = node.closest<HTMLElement>(this.getAttribute("items") || DEFAULT_ITEMS);
    return item && item !== this && this.contains(item) && !item.classList.contains(BOX) ? item : null;
  }

  private selected(): HTMLElement | null {
    const sel = this.getAttribute("items") || DEFAULT_ITEMS;
    for (const el of this.querySelectorAll<HTMLElement>(SELECTED)) if (el.matches(sel)) return el;
    return null;
  }

  private onOver = (e: PointerEvent): void => {
    const item = this.itemOf(e.target);
    if (item === this.hovered) return;
    this.hovered = item;
    this.place();
  };

  private onLeave = (): void => {
    this.hovered = null;
    this.place();
  };

  private onFocusIn = (e: FocusEvent): void => {
    this.focused = this.itemOf(e.target);
    this.place();
  };

  private onFocusOut = (e: FocusEvent): void => {
    if (e.relatedTarget instanceof Node && this.contains(e.relatedTarget)) return;
    this.focused = null;
    this.place();
  };

  private ensureBox(): HTMLElement {
    if (!this.box || this.box.parentNode !== this) {
      this.box = this.querySelector<HTMLElement>(`:scope > .${BOX}`) ?? document.createElement("span");
      this.box.className = BOX;
      this.box.setAttribute("aria-hidden", "true");
      this.prepend(this.box);
    }
    return this.box;
  }

  /** Move the box to the current target: hover, else focus, else the selected item; hide with none. */
  private place(jump = false): void {
    const [item, target]: [HTMLElement | null, Target] = this.hovered
      ? [this.hovered, "hover"]
      : this.focused
        ? [this.focused, "focus"]
        : [this.selected(), "selected"];
    const box = this.ensureBox();
    if (!item || !item.isConnected) {
      this.shown = false;
      box.setAttribute("data-hidden", "");
      this.removeAttribute("data-target");
      return;
    }
    const host = this.getBoundingClientRect();
    const r = item.getBoundingClientRect();
    const x = r.left - host.left + this.scrollLeft;
    const y = r.top - host.top + this.scrollTop;
    const snap = jump || !this.shown || motionOff(this);
    if (snap) box.setAttribute("data-snap", "");
    box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    box.style.width = `${Math.round(r.width)}px`;
    box.style.height = `${Math.round(r.height)}px`;
    box.removeAttribute("data-hidden");
    this.setAttribute("data-target", target);
    this.shown = true;
    if (snap) {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        box.removeAttribute("data-snap");
      });
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-highlight": TalosHighlight;
  }
}
