/**
 * <talos-menu-button> — a WAI-ARIA APG Menu Button over server-rendered light
 * DOM: a trigger button and a `.talos-menu` of items. Works from Blade,
 * Livewire and plain HTML; the element only adds roles, keys and placement.
 *
 *   <talos-menu-button>
 *     <button slot="trigger" class="talos-button">Actions</button>
 *     <div class="talos-menu">
 *       <div class="talos-menu__label">Run</div>
 *       <button class="talos-menu__item" data-value="rerun">Rerun <span class="talos-menu__shortcut">R</span></button>
 *       <a class="talos-menu__item" href="/runs/42">Open</a>
 *       <hr class="talos-menu__sep">
 *       <button class="talos-menu__item" data-type="checkbox" aria-checked="true" data-value="wrap">Wrap lines</button>
 *       <button class="talos-menu__item" data-type="radio" data-group="density" data-value="compact">Compact</button>
 *     </div>
 *   </talos-menu-button>
 *
 * Trigger: the child with slot="trigger", else the first <button> child. It gets
 * aria-haspopup="menu", aria-controls and a live aria-expanded. Menu: the first
 * `.talos-menu` (or [role="menu"]) child; it becomes role="menu" and
 * popover="auto" (top layer, light dismiss) where the Popover API exists, and is
 * placed with anchor.ts (CSS anchor positioning, else place.ts, flipping at the
 * viewport edges).
 *
 * Items: `.talos-menu__item` or any [role^="menuitem"] in the menu. The type is
 * the role, or data-type="checkbox|radio" (menuitemcheckbox, menuitemradio);
 * default menuitem. A radio's group is the items with the same data-group in
 * the same [role="group"] (or the menu). An item with `disabled`,
 * aria-disabled="true" or data-disabled is skipped by the keys and inert to
 * clicks. Roles are applied at connect and at every open, so items a server
 * re-render added are picked up.
 *
 * Keys (APG): on the trigger Enter, Space and ArrowDown open and focus the first
 * item, ArrowUp opens and focuses the last. In the menu ArrowDown/ArrowUp move
 * and wrap, Home/End go to the ends, a printable character moves to the next
 * item whose label starts with the typed prefix, Enter/Space activate, Esc
 * closes and returns focus to the trigger, Tab closes. A click on the trigger
 * toggles; a press outside closes.
 *
 * Activation: a menuitem closes the menu and focuses the trigger; an <a> item
 * navigates natively. A checkbox item toggles aria-checked, a radio item checks
 * itself and unchecks its group; both stay open on click and Space and close on
 * Enter.
 *
 * Attributes:
 *   open        present while shown; set or remove it to show or hide (reflects)
 *   placement   {"bottom-start" | "bottom-end" | "top-start" | "top-end" | "start" | "end"}
 *               where the menu opens                         (default bottom-start)
 *   static      no open/close transition (as under reduced motion)
 *
 * Property: el.open (boolean), reflects to the attribute.
 * Events:   talos:select — detail = { value, item, checked? }: value is the
 *           item's data-value, else its label; checked for checkbox and radio.
 *           talos:open, talos:close — detail = { trigger }. All composed, bubbling.
 */
import { upgradeProps } from "./bands";
import { parsePlacement } from "./place";
import { placeAnchored, releaseAnchor, supportsAnchor } from "./anchor";
import { elementBase } from "./base";

const GAP = 4;
const MARGIN = 8;
/** Type-ahead buffer lifetime, ms. */
const TYPEAHEAD_MS = 500;
const ITEM = ".talos-menu__item, [role='menuitem'], [role='menuitemcheckbox'], [role='menuitemradio']";

type ItemType = "menuitem" | "menuitemcheckbox" | "menuitemradio";

export interface MenuSelectDetail {
  value: string;
  item: HTMLElement;
  /** The item's checked state after activation (checkbox and radio items). */
  checked?: boolean;
}

let seq = 0;

const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

const isDisabled = (el: HTMLElement): boolean =>
  el.hasAttribute("disabled") || el.hasAttribute("data-disabled") || el.getAttribute("aria-disabled") === "true";

const typeOf = (el: HTMLElement): ItemType => {
  const role = el.getAttribute("role");
  if (role === "menuitemcheckbox" || role === "menuitemradio" || role === "menuitem") return role;
  const t = el.dataset.type;
  return t === "checkbox" ? "menuitemcheckbox" : t === "radio" ? "menuitemradio" : "menuitem";
};

/** An item's text for type-ahead and the default value: data-label, else its text without the shortcut. */
const labelOf = (el: HTMLElement): string => {
  if (el.dataset.label) return el.dataset.label.trim();
  let text = "";
  for (const n of el.childNodes) {
    if (n instanceof Element && n.classList.contains("talos-menu__shortcut")) continue;
    text += n.textContent ?? "";
  }
  return text.replace(/\s+/g, " ").trim();
};

export class TalosMenuButton extends elementBase() {
  static get observedAttributes() {
    return ["open", "placement"];
  }

  protected triggerEl: HTMLElement | null = null;
  protected menuEl: HTMLElement | null = null;
  private children$: MutationObserver | null = null;
  protected shown = false;
  /** The open state when the pointer pressed the trigger, so the click after a light dismiss does not reopen. */
  private openAtPress: boolean | null = null;
  /** Set between a trigger Enter/Space keydown and its keyup, so the native click it causes is ignored. */
  private keyClick = false;
  /** The key that activated the current item ("Enter" | " "), or null for a pointer click. */
  private activationKey: string | null = null;
  private typed = "";
  private typedAt = 0;
  private frame = 0;
  private useAnchor = false;
  private anchorName = "";

  connectedCallback(): void {
    upgradeProps(this, ["open"]);
    if (!this.id) this.id = `talos-menu-button-${++seq}`;
    this.useAnchor = supportsAnchor();
    this.bind();
    this.children$ = new MutationObserver(() => {
      if (this.resolveTrigger() !== this.triggerEl || this.resolveMenu() !== this.menuEl) this.bind();
    });
    this.children$.observe(this, { childList: true });
  }

  disconnectedCallback(): void {
    this.children$?.disconnect();
    this.children$ = null;
    if (this.shown) this.hide(false);
    this.unbind();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    if (name === "open") this.sync();
    else if (name === "placement" && this.shown) this.position();
  }

  get open(): boolean {
    return this.hasAttribute("open");
  }
  set open(v: boolean) {
    this.toggleAttribute("open", Boolean(v));
  }

  /** The trigger button, or null before the markup has one. */
  get trigger(): HTMLElement | null {
    return this.triggerEl;
  }

  /** The menu element, or null before the markup has one. */
  get menu(): HTMLElement | null {
    return this.menuEl;
  }

  // --- binding ---------------------------------------------------------------

  protected resolveTrigger(): HTMLElement | null {
    const kids = [...this.children] as HTMLElement[];
    return kids.find((k) => k.getAttribute("slot") === "trigger") ?? kids.find((k) => k.localName === "button") ?? null;
  }

  private resolveMenu(): HTMLElement | null {
    return ([...this.children] as HTMLElement[]).find((k) => k.classList.contains("talos-menu") || k.getAttribute("role") === "menu") ?? null;
  }

  private bind(): void {
    if (this.shown) this.hide(false);
    this.unbind();
    const t = this.resolveTrigger();
    const m = this.resolveMenu();
    if (!t || !m) return;
    this.triggerEl = t;
    this.menuEl = m;
    if (!m.id) m.id = `${this.id}-menu`;
    m.setAttribute("role", "menu");
    m.setAttribute("data-open", "false");
    if (supportsPopover() && !m.hasAttribute("popover")) m.setAttribute("popover", "auto");
    this.bindTrigger(t, m);
    this.decorate();
    m.addEventListener("keydown", this.onMenuKeydown);
    m.addEventListener("click", this.onMenuClick);
    m.addEventListener("pointermove", this.onMenuPointer);
    m.addEventListener("toggle", this.onNativeToggle as EventListener);
    this.sync();
  }

  private unbind(): void {
    const t = this.triggerEl;
    const m = this.menuEl;
    if (t) this.unbindTrigger(t);
    if (m) {
      m.removeEventListener("keydown", this.onMenuKeydown);
      m.removeEventListener("click", this.onMenuClick);
      m.removeEventListener("pointermove", this.onMenuPointer);
      m.removeEventListener("toggle", this.onNativeToggle as EventListener);
    }
    this.triggerEl = null;
    this.menuEl = null;
  }

  /** Wire the trigger: menu-button ARIA (the menu is labelled by the trigger) and its press and key listeners. */
  protected bindTrigger(t: HTMLElement, m: HTMLElement): void {
    if (!t.id) t.id = `${this.id}-trigger`;
    t.setAttribute("aria-haspopup", "menu");
    t.setAttribute("aria-controls", m.id);
    t.setAttribute("aria-expanded", "false");
    m.setAttribute("aria-labelledby", t.id);
    t.addEventListener("pointerdown", this.onTriggerPress);
    t.addEventListener("click", this.onTriggerClick);
    t.addEventListener("keydown", this.onTriggerKeydown);
    t.addEventListener("keyup", this.onTriggerKeyup);
  }

  protected unbindTrigger(t: HTMLElement): void {
    t.removeEventListener("pointerdown", this.onTriggerPress);
    t.removeEventListener("click", this.onTriggerClick);
    t.removeEventListener("keydown", this.onTriggerKeydown);
    t.removeEventListener("keyup", this.onTriggerKeyup);
    releaseAnchor(t, this.anchorName);
  }

  /** Reflect the open state on the trigger. */
  protected markExpanded(open: boolean): void {
    this.triggerEl?.setAttribute("aria-expanded", String(open));
  }

  /** Where focus goes when the menu closes by a key or an activation. */
  protected restoreFocus(): void {
    if (this.triggerEl?.isConnected) this.triggerEl.focus();
  }

  /** Whether a press with this composed path belongs to the element (and so does not light-dismiss). */
  protected ownsPress(path: readonly (EventTarget | undefined)[]): boolean {
    return Boolean((this.menuEl && path.includes(this.menuEl)) || (this.triggerEl && path.includes(this.triggerEl)));
  }

  /** Apply the menu roles to the current items, separators and labels. */
  private decorate(): void {
    const m = this.menuEl;
    if (!m) return;
    for (const el of m.querySelectorAll<HTMLElement>(ITEM)) {
      const type = typeOf(el);
      el.setAttribute("role", type);
      el.tabIndex = -1;
      if (el.localName === "button" && !el.hasAttribute("type")) el.setAttribute("type", "button");
      if (isDisabled(el)) el.setAttribute("aria-disabled", "true");
      if (type !== "menuitem" && el.getAttribute("aria-checked") !== "true") el.setAttribute("aria-checked", "false");
    }
    for (const el of m.querySelectorAll<HTMLElement>(".talos-menu__sep")) el.setAttribute("role", "separator");
    for (const el of m.querySelectorAll<HTMLElement>(".talos-menu__label")) el.setAttribute("role", "none");
  }

  /** The items keys can reach: enabled, in document order. */
  private items(): HTMLElement[] {
    return this.menuEl ? [...this.menuEl.querySelectorAll<HTMLElement>(ITEM)].filter((el) => !isDisabled(el)) : [];
  }

  // --- trigger ---------------------------------------------------------------

  private onTriggerPress = (): void => {
    this.openAtPress = this.open;
  };

  private onTriggerClick = (e: MouseEvent): void => {
    if (this.keyClick && e.detail === 0) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const was = e.detail > 0 ? (this.openAtPress ?? this.open) : this.open;
    this.openAtPress = null;
    if (was) this.open = false;
    else this.openAndFocus("first");
  };

  private onTriggerKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
      e.preventDefault();
      if (e.key !== "ArrowDown") this.keyClick = true;
      this.openAndFocus("first");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      this.openAndFocus("last");
    } else if (e.key === "Escape" && this.shown) {
      e.preventDefault();
      this.hide(true);
    }
  };

  /** Space activates a button on keyup: swallow that click, and clear the guard after it. */
  private onTriggerKeyup = (e: KeyboardEvent): void => {
    if (e.key === " ") e.preventDefault();
    if (this.keyClick) setTimeout(() => (this.keyClick = false), 0);
  };

  protected openAndFocus(which: "first" | "last"): void {
    this.open = true;
    const items = this.items();
    (which === "first" ? items[0] : items[items.length - 1])?.focus({ preventScroll: true });
  }

  // --- menu ------------------------------------------------------------------

  private onMenuKeydown = (e: KeyboardEvent): void => {
    if (!this.shown || e.ctrlKey || e.metaKey || e.altKey) return;
    const items = this.items();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus({ preventScroll: true });
    };
    switch (e.key) {
      case "ArrowDown":
        return go(current + 1);
      case "ArrowUp":
        return go(current < 0 ? -1 : current - 1);
      case "Home":
      case "PageUp":
        return go(0);
      case "End":
      case "PageDown":
        return go(-1);
      case "Escape":
        e.preventDefault();
        return this.hide(true);
      case "Tab":
        return this.hide(false);
      case "Enter":
      case " ": {
        const item = (e.target as Element).closest<HTMLElement>(ITEM);
        if (!item || !this.menuEl?.contains(item)) return;
        e.preventDefault();
        this.activationKey = e.key;
        item.click();
        this.activationKey = null;
        return;
      }
    }
    if (e.key.length === 1 && e.key !== " ") {
      const found = this.typeahead(items, current, e.key);
      if (found >= 0) go(found);
    }
  };

  /** The index of the next item whose label starts with the typed prefix, or -1. */
  private typeahead(items: HTMLElement[], current: number, key: string): number {
    const now = Date.now();
    this.typed = now - this.typedAt > TYPEAHEAD_MS ? key : this.typed + key;
    this.typedAt = now;
    const q = this.typed.toLowerCase();
    // Repeating one character cycles through the items starting with it.
    const prefix = [...q].every((c) => c === q[0]) ? q[0] : q;
    const start = prefix.length === 1 ? current + 1 : Math.max(current, 0);
    for (let k = 0; k < items.length; k++) {
      const i = (start + k) % items.length;
      if (labelOf(items[i]).toLowerCase().startsWith(prefix)) return i;
    }
    return -1;
  }

  private onMenuPointer = (e: PointerEvent): void => {
    const item = (e.target as Element).closest<HTMLElement>(ITEM);
    if (item && !isDisabled(item) && document.activeElement !== item) item.focus({ preventScroll: true });
  };

  private onMenuClick = (e: MouseEvent): void => {
    const item = (e.target as Element).closest<HTMLElement>(ITEM);
    if (!item || !this.menuEl?.contains(item)) return;
    if (isDisabled(item)) {
      e.preventDefault();
      return;
    }
    const type = typeOf(item);
    const detail: MenuSelectDetail = { value: item.dataset.value ?? item.getAttribute("value") ?? labelOf(item), item };
    if (type === "menuitemcheckbox") {
      detail.checked = item.getAttribute("aria-checked") !== "true";
      item.setAttribute("aria-checked", String(detail.checked));
    } else if (type === "menuitemradio") {
      for (const peer of this.radioGroup(item)) peer.setAttribute("aria-checked", String(peer === item));
      detail.checked = true;
    }
    this.dispatchEvent(new CustomEvent("talos:select", { detail, bubbles: true, composed: true }));
    const stay = type !== "menuitem" && this.activationKey !== "Enter";
    if (!stay) this.hide(true);
  };

  private radioGroup(item: HTMLElement): HTMLElement[] {
    const scope = item.parentElement?.closest<HTMLElement>("[role='group']");
    const root = scope && this.menuEl?.contains(scope) ? scope : this.menuEl!;
    const group = item.dataset.group ?? null;
    return [...root.querySelectorAll<HTMLElement>(ITEM)].filter(
      (el) => typeOf(el) === "menuitemradio" && (el.dataset.group ?? null) === group,
    );
  }

  // --- state -----------------------------------------------------------------

  private sync(): void {
    const want = this.open;
    if (want === this.shown || !this.menuEl) return;
    if (want) this.show();
    else this.hide(false);
  }

  private show(): void {
    const m = this.menuEl!;
    this.shown = true;
    this.decorate();
    m.setAttribute("data-open", "true");
    if (supportsPopover() && m.getAttribute("popover") !== null && !m.matches(":popover-open")) {
      try {
        m.showPopover();
      } catch {
        /* not in a document that can show it: data-open still shows it */
      }
    }
    this.markExpanded(true);
    this.position();
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("scroll", this.onViewport, { capture: true, passive: true });
    window.addEventListener("resize", this.onViewport);
    this.emit("talos:open");
  }

  protected hide(refocus: boolean): void {
    if (!this.shown) return;
    const m = this.menuEl;
    this.shown = false;
    if (this.open) this.removeAttribute("open");
    m?.setAttribute("data-open", "false");
    if (m && supportsPopover() && m.matches(":popover-open")) {
      try {
        m.hidePopover();
      } catch {
        /* already hiding */
      }
    }
    this.markExpanded(false);
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("scroll", this.onViewport, { capture: true });
    window.removeEventListener("resize", this.onViewport);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (refocus) this.restoreFocus();
    this.emit("talos:close");
  }

  private emit(type: "talos:open" | "talos:close"): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { trigger: this.triggerEl }, bubbles: true, composed: true }));
  }

  /** The browser closed the native popover (light dismiss, Esc): follow it. */
  private onNativeToggle = (e: Event & { newState?: string }): void => {
    if (e.newState === "closed" && this.shown) this.hide(false);
  };

  private onOutside = (e: Event): void => {
    if (this.ownsPress(e.composedPath())) return;
    this.hide(false);
  };

  private onViewport = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.shown) this.position();
    });
  };

  protected position(): void {
    const t = this.triggerEl;
    const m = this.menuEl;
    if (!t || !m) return;
    if (this.useAnchor && !this.anchorName) this.anchorName = `--${this.id}`;
    const side = placeAnchored(m, t, {
      placement: parsePlacement(this.getAttribute("placement")),
      gap: GAP,
      margin: MARGIN,
      css: this.useAnchor,
      name: this.anchorName,
    });
    m.setAttribute("data-side", side);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-menu-button": TalosMenuButton;
  }
}
