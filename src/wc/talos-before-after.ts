/**
 * <talos-before-after> — compare two pictures with a divider: the before
 * picture on one side, the after picture on the other, the divider dragged
 * across them or moved from the keyboard (an APG slider and a form control).
 *
 *   <talos-before-after ratio="16/9" label="Grid load, before and after the patch">
 *     <img slot="before" src="/before.png" alt="">
 *     <img slot="after" src="/after.png" alt="">
 *   </talos-before-after>
 *
 * Press anywhere on the frame to put the divider there, then drag. Keys (focus
 * on the divider handle): Left/Right and Up/Down one step, PageUp/PageDown ten
 * steps, Home/End all after / all before.
 *
 * Attributes:
 *   value         divider position, percent of the width from the left edge, (range 0..100 step 1)
 *                 snapped to `step` (reflects; default 50)
 *   step          key step in percent       (default 1) (range 1..25 step 1)
 *   ratio         frame aspect ratio ("16/9"); default the before img's
 *                 width/height attributes, else 16/9
 *   before-label / after-label   the corner captions           (default Before / After)
 *   label         accessible name of the divider               (default "Before and after")
 *   name          form field name; submits the position
 *   disabled      no interaction; out of the tab order
 *
 * Property: el.value (number) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change.
 * Parts:    frame, before, after, divider, handle, before-label, after-label.
 * Slots:    before, after.
 */
import { cutCss, cutOverlayCss, cutShapeCss } from "./chamfer";
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { coord } from "./format";
import { HATCH_CSS, parseRatio } from "./media";
import { setSliderA11y, sliderKey, snap, type SliderDomain } from "./slider";

export interface BeforeAfterChangeDetail {
  value: number;
}

export class TalosBeforeAfter extends FormControl {
  static get observedAttributes() {
    return ["value", "step", "ratio", "before-label", "after-label", "label", "disabled"];
  }

  private root: ShadowRoot;
  private frame: HTMLElement;
  private handle: HTMLElement;
  private beforeLabel: HTMLElement;
  private afterLabel: HTMLElement;
  private dragging = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_cut: var(--talos-chamfer-btn, 10px);
          --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          --_line: var(--talos-foreground, #fff);
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          display: block;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .frame {
          position: relative;
          overflow: hidden;
          aspect-ratio: var(--_ratio, 1.7778);
          border: 1px solid var(--_edge);
          cursor: ew-resize;
          touch-action: pan-y;
          user-select: none;
          ${HATCH_CSS}
          ${cutShapeCss("br")}
        }
        .frame::after {${cutOverlayCss}
        }
        :host([disabled]) .frame, :host([data-form-disabled]) .frame { cursor: not-allowed; }
        .layer { position: absolute; inset: 0; }
        .after { clip-path: inset(0 0 0 var(--_at)); }
        ::slotted(img) { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
        .divider {
          position: absolute;
          top: 0;
          bottom: 0;
          left: var(--_at);
          width: 1px;
          margin-left: -0.5px;
          background: var(--_line);
          box-shadow: 0 0 0 1px hsl(var(--talos-background-hsl, 0 0% 0%) / 0.5);
          pointer-events: none;
        }
        .handle {
          position: absolute;
          top: 50%;
          left: 50%;
          width: 1.75rem;
          height: 1.75rem;
          box-sizing: border-box;
          transform: translate(-50%, -50%);
          --_edge: var(--_line);
          --_cut: 7px;
          border: 1px solid var(--_edge);
          background-color: hsl(var(--talos-background-hsl, 0 0% 0%) / 0.8);
          ${cutCss("br")}
          display: grid;
          place-items: center;
          color: var(--_line);
          font-size: 0.7rem;
          letter-spacing: -0.1em;
          pointer-events: auto;
          cursor: ew-resize;
        }
        .handle:focus { outline: none; }
        .handle:focus-visible, .frame[data-dragging] .handle { background: var(--_line); color: var(--talos-background, #000); }
        .handle:focus-visible { box-shadow: 0 0 0 2px var(--_ring); }
        .tag {
          position: absolute;
          top: 0.5rem;
          padding: 0.2rem 0.45rem;
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          text-transform: uppercase;
          color: var(--talos-text-primary, #e7e9ec);
          background: hsl(var(--talos-background-hsl, 0 0% 0%) / 0.7);
          pointer-events: none;
        }
        .tag.before { left: 0.5rem; }
        .tag.after-tag { right: 0.5rem; }
        @media (forced-colors: active) {
          .frame { border-color: CanvasText; }
          .divider { background: Highlight; box-shadow: none; }
          .handle { border-color: CanvasText; background: Canvas; color: CanvasText; }
          .handle:focus-visible { background: Highlight; color: HighlightText; }
          .tag { color: CanvasText; background: Canvas; }
        }
      </style>
      <div class="frame" part="frame">
        <div class="layer" part="before"><slot name="before"></slot></div>
        <div class="layer after" part="after"><slot name="after"></slot></div>
        <span class="tag before" part="before-label" aria-hidden="true"></span>
        <span class="tag after-tag" part="after-label" aria-hidden="true"></span>
        <div class="divider" part="divider"><div class="handle" part="handle" tabindex="0">&#x25C2;&#x25B8;</div></div>
      </div>`;
    this.frame = this.root.querySelector(".frame")!;
    this.handle = this.root.querySelector(".handle")!;
    this.beforeLabel = this.root.querySelector(".tag.before")!;
    this.afterLabel = this.root.querySelector(".after-tag")!;
    for (const slot of this.root.querySelectorAll("slot")) slot.addEventListener("slotchange", () => this.render());
    this.handle.addEventListener("keydown", this.onKeydown);
    this.frame.addEventListener("pointerdown", this.onPointerDown);
    this.frame.addEventListener("pointermove", this.onPointerMove);
    this.frame.addEventListener("pointerup", this.onPointerUp);
    this.frame.addEventListener("pointercancel", this.onPointerUp);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): number {
    return snap(num(this, "value", 50), this.domain());
  }
  set value(v: number | string | null) {
    const n = Number(v);
    if (v === null || v === "" || !Number.isFinite(n)) this.removeAttribute("value");
    else this.setAttribute("value", String(n));
  }

  focus(options?: FocusOptions): void {
    this.handle.focus(options);
  }

  private domain(): SliderDomain {
    const step = num(this, "step", 1);
    return { min: 0, max: 100, step: step > 0 ? step : 1 };
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    // The position is physical (percent from the left edge), so the arrows are too, in any direction.
    const next = sliderKey(e.key, this.value, this.domain());
    if (next === null) return;
    e.preventDefault();
    this.commit(next);
  };

  /** The position (percent) under a pointer at clientX; null without layout. */
  private at(clientX: number): number | null {
    const r = this.frame.getBoundingClientRect();
    return r.width ? ((clientX - r.left) / r.width) * 100 : null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isDisabled() || e.button > 0) return;
    e.preventDefault();
    this.dragging = true;
    this.frame.setPointerCapture?.(e.pointerId);
    this.handle.focus({ preventScroll: true });
    const at = this.at(e.clientX);
    if (at !== null) this.commit(at);
    this.render();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const at = this.at(e.clientX);
    if (at !== null) this.commit(at);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.frame.releasePointerCapture?.(e.pointerId);
    this.render();
  };

  private commit(v: number): void {
    const next = snap(v, this.domain());
    if (next === this.value) return;
    this.value = next;
    fireValueChange<BeforeAfterChangeDetail>(this, { value: next });
  }

  /** The frame ratio: `ratio`, else the before img's width/height, else 16/9. */
  private ratio(): number {
    const own = parseRatio(this.getAttribute("ratio"));
    if (own) return own;
    const img = this.querySelector('[slot="before"]');
    const w = parseFloat(img?.getAttribute("width") ?? "");
    const h = parseFloat(img?.getAttribute("height") ?? "");
    return w > 0 && h > 0 ? w / h : 16 / 9;
  }

  protected render(): void {
    const value = this.value;
    const at = `${coord(value)}%`;
    this.frame.style.setProperty("--_at", at);
    this.frame.style.setProperty("--_ratio", String(this.ratio()));
    this.frame.toggleAttribute("data-dragging", this.dragging);
    const before = this.getAttribute("before-label") ?? "Before";
    const after = this.getAttribute("after-label") ?? "After";
    this.beforeLabel.textContent = before;
    this.afterLabel.textContent = after;
    const disabled = this.isDisabled();
    this.toggleAttribute("data-form-disabled", this.formDisabled);
    const text = `${Math.round(value)}% ${before.toLowerCase()}, ${Math.round(100 - value)}% ${after.toLowerCase()}`;
    setSliderA11y(this.handle, { min: 0, max: 100, now: value, text, label: this.getAttribute("label") ?? "Before and after", disabled });
    this.handle.tabIndex = disabled ? -1 : 0;
    this.setFormValue(String(value));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-before-after": TalosBeforeAfter;
  }
}
