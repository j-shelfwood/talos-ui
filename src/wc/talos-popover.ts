/**
 * <talos-popover> — an anchored detail panel: the inspector for whatever its
 * trigger names (a chip, a row, a node). Content is light DOM, shown in a
 * chamfered panel next to the trigger.
 *
 *   <a class="talos-chip" href="/runs/42">…</a>
 *   <talos-popover placement="bottom-start">
 *     <h3>Run 42</h3> …
 *   </talos-popover>
 *
 * Trigger: the element whose id is `anchor`, else the previous element sibling.
 * It gets aria-haspopup="dialog", aria-controls and a live aria-expanded. A
 * click (no modifier keys) toggles the popover; with trigger="hover" pointer
 * hover opens it after `delay` ms and leaving closes it; keyboard focus on the
 * trigger opens it at once and focus leaving both trigger and popover closes it.
 *
 * Behaviour:
 *   - One open at a time: opening one closes every other open <talos-popover>
 *     that does not contain it (a popover nested inside another may stay open).
 *   - Esc closes and returns focus to the trigger; a pointer press outside the
 *     popover and its trigger closes it.
 *   - Uses the native Popover API (popover="auto": top layer, light dismiss)
 *     where available, and CSS anchor positioning where available (the
 *     browser re-places on scroll and flips via position-try-fallbacks);
 *     otherwise place.ts computes the position, flips at the viewport edges
 *     and re-places on scroll and resize.
 *
 * Attributes:
 *   open        present while shown; set or remove it to show or hide (reflects)
 *   anchor      id of the trigger element (default: previous element sibling)
 *   placement   bottom-start | bottom-end | top-start | top-end | start | end
 *               (default bottom-start)
 *   trigger     click | hover                               (default click)
 *   delay       hover open/close delay in ms; read at each hover (default 300)
 *   label       accessible name when the content has no heading
 *
 * Property: el.open (boolean), reflects to the attribute.
 * Events:   talos:open, talos:close — detail = { trigger }; composed, bubbling.
 * Parts:    panel (the chamfered box), arrow (the pointer at the trigger).
 * A11y:     role="dialog"; aria-labelledby the first heading in the content.
 */
import { motionOff, num, upgradeProps } from "./bands";
import { computePlacement, parsePlacement, sideOf, type Placement, type Side } from "./place";
import { elementBase } from "./base";

const GAP = 8;
const MARGIN = 8;
const ARROW_INSET = 24;

/** Every popover open right now, for the one-open-at-a-time rule. */
const openSet = new Set<TalosPopover>();
let seq = 0;

const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

const supportsAnchor = (): boolean =>
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("anchor-name: --a") &&
  CSS.supports("position-area: block-end");

/** CSS position-area per placement, and the fallbacks that flip it. */
const AREA: Record<Placement, [string, string]> = {
  "bottom-start": ["block-end span-inline-end", "flip-block, flip-inline, flip-block flip-inline"],
  "bottom-end": ["block-end span-inline-start", "flip-block, flip-inline, flip-block flip-inline"],
  "top-start": ["block-start span-inline-end", "flip-block, flip-inline, flip-block flip-inline"],
  "top-end": ["block-start span-inline-start", "flip-block, flip-inline, flip-block flip-inline"],
  start: ["inline-start span-block-end", "flip-inline, flip-block, flip-inline flip-block"],
  end: ["inline-end span-block-end", "flip-inline, flip-block, flip-inline flip-block"],
};
/** The margin that holds the gap, on the side facing the trigger. */
const GAP_MARGIN: Record<Placement, string> = {
  "bottom-start": "margin-block-start",
  "bottom-end": "margin-block-start",
  "top-start": "margin-block-end",
  "top-end": "margin-block-end",
  start: "margin-inline-end",
  end: "margin-inline-start",
};

export class TalosPopover extends elementBase() {
  static get observedAttributes() {
    return ["open", "anchor", "placement", "trigger", "label", "delay"];
  }

  private root: ShadowRoot;
  private triggerEl: HTMLElement | null = null;
  /** Whether the popover is shown (lags the `open` attribute only inside sync()). */
  private shown = false;
  /** The open state when the pointer pressed the trigger, so the click that follows a light dismiss does not reopen. */
  private openAtPress: boolean | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private frame = 0;
  private useAnchor = false;
  private anchorName = "";
  /** Set while Esc hands focus back to the trigger, so a hover trigger's focus handler does not reopen. */
  private refocusing = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.36));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_cut: var(--talos-chamfer, 14px);
          position: fixed;
          inset: auto;
          z-index: var(--talos-z-popover, 1150);
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          width: max-content;
          max-width: min(var(--talos-popover-width, 24rem), calc(100vw - ${2 * MARGIN}px));
          color: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          font-family: var(--talos-font-body, system-ui, sans-serif);
          font-size: var(--talos-text-sm, 0.8rem);
          line-height: 1.45;
        }
        :host(:not([open])) { display: none; }
        :host([open]) { display: block; }
        :host(:focus) { outline: none; }
        :host(:focus-visible) { --_edge: var(--talos-focus-ring, hsl(0 0% 100%)); }
        /* The chamfer engine (talos.css) does not reach into a shadow root, so
           the panel draws the same cut: a real border, a clip-path on the
           top-right and bottom-left corners, and a 1px diagonal per cut. */
        .panel {
          box-sizing: border-box;
          max-height: min(var(--talos-popover-height, 32rem), calc(100vh - ${2 * MARGIN}px));
          overflow: auto;
          padding: 12px 14px;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        .arrow {
          position: absolute;
          width: 10px;
          height: 10px;
          box-sizing: border-box;
          background: var(--_fill);
          border: 1px solid var(--_edge);
          transform: rotate(45deg);
          pointer-events: none;
        }
        :host([data-side="bottom"]) .arrow { top: -5px; left: calc(var(--_arrow-x, ${ARROW_INSET}px) - 5px); border-right: 0; border-bottom: 0; }
        :host([data-side="top"]) .arrow { bottom: -5px; left: calc(var(--_arrow-x, ${ARROW_INSET}px) - 5px); border-left: 0; border-top: 0; }
        :host([data-side="right"]) .arrow { left: -5px; top: calc(var(--_arrow-y, ${ARROW_INSET}px) - 5px); border-right: 0; border-top: 0; }
        :host([data-side="left"]) .arrow { right: -5px; top: calc(var(--_arrow-y, ${ARROW_INSET}px) - 5px); border-left: 0; border-bottom: 0; }
        ::slotted(:first-child) { margin-top: 0; }
        ::slotted(:last-child) { margin-bottom: 0; }
      </style>
      <div class="panel" part="panel"><slot></slot></div>
      <div class="arrow" part="arrow" aria-hidden="true"></div>`;
    this.addEventListener("beforetoggle", this.onNativeToggle as EventListener);
    this.addEventListener("toggle", this.onNativeToggle as EventListener);
    this.addEventListener("pointerenter", this.onHoverEnter);
    this.addEventListener("pointerleave", this.onHoverLeave);
    this.addEventListener("focusout", this.onFocusOut);
  }

  connectedCallback(): void {
    upgradeProps(this, ["open"]);
    if (!this.id) this.id = `talos-popover-${++seq}`;
    if (supportsPopover() && !this.hasAttribute("popover")) this.setAttribute("popover", "auto");
    this.setAttribute("role", "dialog");
    if (!this.hasAttribute("tabindex")) this.tabIndex = -1;
    this.useAnchor = supportsAnchor();
    this.bindTrigger();
    this.sync();
  }

  disconnectedCallback(): void {
    this.clearHover();
    if (this.shown) this.hide(false);
    this.unbindTrigger();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    if (name === "open") this.sync();
    else if (name === "anchor" || name === "trigger") this.bindTrigger();
    else if (name === "placement" && this.shown) this.position();
    else if (name === "label" && this.shown) this.label();
  }

  get open(): boolean {
    return this.hasAttribute("open");
  }
  set open(v: boolean) {
    this.toggleAttribute("open", Boolean(v));
  }

  /** The element this popover is anchored to, or null. */
  get trigger(): HTMLElement | null {
    return this.triggerEl;
  }

  // --- trigger ---------------------------------------------------------------

  private resolveTrigger(): HTMLElement | null {
    const id = this.getAttribute("anchor");
    if (id) {
      const root = this.getRootNode() as Document | ShadowRoot;
      return (root.getElementById?.(id) ?? document.getElementById(id)) as HTMLElement | null;
    }
    return this.previousElementSibling as HTMLElement | null;
  }

  private bindTrigger(): void {
    this.unbindTrigger();
    const t = this.resolveTrigger();
    if (!t) {
      // An `anchor` target inserted after this element (same task): bind once it exists.
      if (this.getAttribute("anchor")) queueMicrotask(() => {
        if (this.isConnected && !this.triggerEl && this.resolveTrigger()) this.bindTrigger();
      });
      return;
    }
    this.triggerEl = t;
    t.setAttribute("aria-haspopup", "dialog");
    t.setAttribute("aria-controls", this.id);
    t.setAttribute("aria-expanded", String(this.shown));
    t.addEventListener("pointerdown", this.onTriggerPress);
    t.addEventListener("click", this.onTriggerClick);
    if (this.getAttribute("trigger") === "hover") {
      t.addEventListener("pointerenter", this.onHoverEnter);
      t.addEventListener("pointerleave", this.onHoverLeave);
      t.addEventListener("focus", this.onTriggerFocus);
      t.addEventListener("focusout", this.onFocusOut);
    }
  }

  private unbindTrigger(): void {
    const t = this.triggerEl;
    if (!t) return;
    t.removeEventListener("pointerdown", this.onTriggerPress);
    t.removeEventListener("click", this.onTriggerClick);
    t.removeEventListener("pointerenter", this.onHoverEnter);
    t.removeEventListener("pointerleave", this.onHoverLeave);
    t.removeEventListener("focus", this.onTriggerFocus);
    t.removeEventListener("focusout", this.onFocusOut);
    // Release the aria only while it is ours: another popover may have bound the same trigger since.
    if (t.getAttribute("aria-controls") === this.id) {
      t.removeAttribute("aria-haspopup");
      t.removeAttribute("aria-controls");
      t.removeAttribute("aria-expanded");
    }
    if (this.anchorName && t.style.getPropertyValue("anchor-name") === this.anchorName) t.style.removeProperty("anchor-name");
    this.triggerEl = null;
  }

  private onTriggerPress = (): void => {
    this.openAtPress = this.open;
  };

  private onTriggerClick = (e: MouseEvent): void => {
    if (this.getAttribute("trigger") === "hover") return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // A keyboard click (detail 0) reads the current state; a pointer click the state at its press.
    const was = e.detail > 0 ? (this.openAtPress ?? this.open) : this.open;
    this.openAtPress = null;
    this.open = !was;
    if (this.shown) this.focus({ preventScroll: true });
  };

  private onTriggerFocus = (): void => {
    if (this.refocusing) return;
    this.clearHover();
    this.open = true;
  };

  /** Hover trigger: focus leaving both the trigger and the popover closes it. */
  private onFocusOut = (e: FocusEvent): void => {
    if (this.getAttribute("trigger") !== "hover" || !this.open) return;
    const to = e.relatedTarget as Node | null;
    if (to && (this.contains(to) || this.triggerEl?.contains(to))) return;
    this.clearHover();
    this.open = false;
  };

  private onHoverEnter = (): void => {
    if (this.getAttribute("trigger") !== "hover") return;
    this.clearHover();
    if (!this.open) this.hoverTimer = setTimeout(() => (this.open = true), this.delay);
  };

  private onHoverLeave = (): void => {
    if (this.getAttribute("trigger") !== "hover") return;
    this.clearHover();
    if (this.open) this.hoverTimer = setTimeout(() => (this.open = false), this.delay);
  };

  private get delay(): number {
    return Math.max(0, num(this, "delay", 300));
  }

  private clearHover(): void {
    if (this.hoverTimer !== null) clearTimeout(this.hoverTimer);
    this.hoverTimer = null;
  }

  // --- state -----------------------------------------------------------------

  /** Bring the shown state in line with the `open` attribute. */
  private sync(): void {
    const want = this.open;
    if (want === this.shown) return;
    if (want) this.show();
    else this.hide(false);
  }

  private show(): void {
    this.shown = true;
    for (const other of [...openSet]) if (other !== this && !other.contains(this)) other.open = false;
    openSet.add(this);
    if (supportsPopover() && this.getAttribute("popover") !== null && !this.matches(":popover-open")) {
      try {
        this.showPopover();
      } catch {
        /* not connected to a document that can show it: the [open] style still shows it */
      }
    }
    this.label();
    this.triggerEl?.setAttribute("aria-expanded", "true");
    this.position();
    document.addEventListener("keydown", this.onKeydown, true);
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("scroll", this.onViewport, { capture: true, passive: true });
    window.addEventListener("resize", this.onViewport);
    if (!motionOff(this) && typeof this.animate === "function") {
      // The host, so the arrow fades with the panel.
      this.animate(
        [{ opacity: 0, transform: "translateY(-2px)" }, { opacity: 1, transform: "none" }],
        { duration: 180, easing: "cubic-bezier(0, 0, 0.2, 1)" },
      );
    }
    this.emit("talos:open");
  }

  private hide(refocus: boolean): void {
    this.shown = false;
    openSet.delete(this);
    if (this.open) this.removeAttribute("open");
    if (supportsPopover() && this.matches(":popover-open")) {
      try {
        this.hidePopover();
      } catch {
        /* already hiding */
      }
    }
    this.triggerEl?.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", this.onKeydown, true);
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("scroll", this.onViewport, { capture: true });
    window.removeEventListener("resize", this.onViewport);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (refocus && this.triggerEl?.isConnected) {
      this.refocusing = true;
      this.triggerEl.focus();
      this.refocusing = false;
    }
    this.emit("talos:close");
  }

  private emit(type: "talos:open" | "talos:close"): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { trigger: this.triggerEl }, bubbles: true, composed: true }));
  }

  /** The browser closed the native popover (light dismiss, Esc): follow it. */
  private onNativeToggle = (e: Event & { newState?: string }): void => {
    if (e.newState === "closed" && this.shown) this.hide(false);
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !this.shown) return;
    // Only the innermost open popover answers Esc.
    for (const other of openSet) if (other !== this && this.contains(other)) return;
    e.preventDefault();
    this.hide(true);
  };

  private onOutside = (e: Event): void => {
    const path = e.composedPath();
    if (path.includes(this) || (this.triggerEl && path.includes(this.triggerEl))) return;
    this.hide(false);
  };

  private onViewport = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.shown) this.position();
    });
  };

  /** role="dialog" needs a name: the first heading in the content, else `label`. */
  private label(): void {
    const heading = this.querySelector<HTMLElement>("h1, h2, h3, h4, h5, h6, [role='heading']");
    if (heading) {
      if (!heading.id) heading.id = `${this.id}-title`;
      this.setAttribute("aria-labelledby", heading.id);
      this.removeAttribute("aria-label");
      return;
    }
    this.removeAttribute("aria-labelledby");
    const lbl = this.getAttribute("label");
    if (lbl) this.setAttribute("aria-label", lbl);
    else this.removeAttribute("aria-label");
  }

  // --- placement -------------------------------------------------------------

  private position(): void {
    const t = this.triggerEl;
    if (!t) return;
    const placement = parsePlacement(this.getAttribute("placement"));
    const rtl = typeof getComputedStyle === "function" && getComputedStyle(t).direction === "rtl";
    let side: Side;
    if (this.useAnchor) {
      // CSS places and flips; JS only reads back the side for the arrow.
      if (!this.anchorName) this.anchorName = `--${this.id}`;
      if (!t.style.getPropertyValue("anchor-name")) t.style.setProperty("anchor-name", this.anchorName);
      const name = t.style.getPropertyValue("anchor-name") || this.anchorName;
      const [area, fallbacks] = AREA[placement];
      this.style.setProperty("position-anchor", name);
      this.style.setProperty("position-area", area);
      this.style.setProperty("position-try-fallbacks", fallbacks);
      for (const m of new Set(Object.values(GAP_MARGIN))) this.style.removeProperty(m);
      this.style.setProperty(GAP_MARGIN[placement], `${GAP}px`);
      side = sideOf(this.getBoundingClientRect(), t.getBoundingClientRect());
    } else {
      const r = this.getBoundingClientRect();
      const placed = computePlacement({
        anchor: t.getBoundingClientRect(),
        width: r.width,
        height: r.height,
        viewport: { width: document.documentElement.clientWidth || innerWidth, height: innerHeight },
        placement,
        gap: GAP,
        margin: MARGIN,
        rtl,
      });
      this.style.left = `${Math.round(placed.left)}px`;
      this.style.top = `${Math.round(placed.top)}px`;
      side = placed.side;
    }
    this.setAttribute("data-side", side);
    this.placeArrow(side, t.getBoundingClientRect());
  }

  private placeArrow(side: Side, a: DOMRect): void {
    const box = this.getBoundingClientRect();
    const clampTo = (v: number, size: number) => Math.max(ARROW_INSET, Math.min(v, size - ARROW_INSET));
    if (side === "top" || side === "bottom") {
      this.style.setProperty("--_arrow-x", `${Math.round(clampTo(a.left + a.width / 2 - box.left, box.width))}px`);
    } else {
      this.style.setProperty("--_arrow-y", `${Math.round(clampTo(a.top + a.height / 2 - box.top, box.height))}px`);
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-popover": TalosPopover;
  }
}
