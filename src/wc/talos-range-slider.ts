/**
 * <talos-range-slider> — pick a low and a high value on one track: two thumbs,
 * the APG multi-thumb slider pattern, form-associated.
 *
 *   <form>
 *     <talos-range-slider name="price" min="0" max="500" step="10" value="120,380"
 *                         format="currency" currency="EUR" label="Price"></talos-range-slider>
 *   </form>
 *
 * Each thumb is its own `role="slider"`; its bounds are the other thumb (the
 * low thumb runs from `min` to the high value, the high thumb from the low
 * value to `max`), so the thumbs can meet but never cross. A pointer down on
 * the track takes the nearer thumb there and drags it.
 *
 * Keys (focus on a thumb): ArrowRight/ArrowUp one step up, ArrowLeft/ArrowDown
 * one step down (mirrored under RTL), PageUp/PageDown ten steps, Home/End the
 * thumb's own bounds.
 *
 * Attributes:
 *   value        `low,high` (reflects); absent = `min,max`
 *   min, max     domain             (default 0 / 100) (range -1000..1000 step 1)
 *   step         snap interval              (default 1) (range 0.1..50 step 0.1)
 *   name         form field name
 *   label        accessible name of the group
 *   low-label, high-label   thumb names (default "Minimum" / "Maximum")
 *   disabled     no interaction; thumbs out of the tab order (flag)
 *
 * unit, format, precision, currency and locale shape the readout and announced text.
 *
 * Properties: el.value (string `low,high`), el.low, el.high (numbers) — get/set;
 *             setting reflects to the `value` attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { low, high, value }
 *           — fired on a user change.
 * Parts:    track, fill (between the thumbs), thumb (both), low, high, readout.
 *
 * Form-associated: submits two `name` entries, low then high
 * (`formData.getAll(name)`), resets to its first `value` attribute, and a
 * disabled fieldset disables it.
 */
import { cutCss } from "./chamfer";
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { FORMAT_ATTRS, formatValue } from "./format";
import { isRtl, setSliderA11y, sliderKey, snap, type SliderDomain } from "./slider";

export interface RangeSliderChangeDetail {
  low: number;
  high: number;
  value: string;
}

type Thumb = "low" | "high";

export class TalosRangeSlider extends FormControl {
  static get observedAttributes() {
    return ["value", "min", "max", "step", "label", "low-label", "high-label", "unit", "disabled", ...FORMAT_ATTRS];
  }

  private root: ShadowRoot;
  private group: HTMLElement;
  private track: HTMLElement;
  private thumbs: Record<Thumb, HTMLElement>;
  private readout: HTMLElement;
  /** The thumb a pointer is dragging; null when none. */
  private dragging: Thumb | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_on: var(--talos-foreground, hsl(0 0% 100%));
          --_fill-bg: var(--talos-hud-fill, hsl(0 0% 5%));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_thumb: var(--talos-range-slider-thumb, 0.85rem);
          display: inline-flex;
          flex-direction: column;
          gap: 0.4rem;
          min-width: 12rem;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .track {
          position: relative;
          height: var(--_thumb);
          margin-inline: calc(var(--_thumb) / 2);
          cursor: pointer;
          touch-action: none;
        }
        .track::before {
          content: "";
          position: absolute;
          inset-inline: 0;
          top: 50%;
          height: 2px;
          translate: 0 -50%;
          background: var(--_edge);
        }
        .fill {
          position: absolute;
          top: 50%;
          height: 2px;
          translate: 0 -50%;
          background: var(--_on);
          inset-inline-start: var(--_lo);
          inset-inline-end: calc(100% - var(--_hi));
        }
        .thumb {
          position: absolute;
          top: 0;
          inset-inline-start: var(--_at);
          width: var(--_thumb);
          height: var(--_thumb);
          box-sizing: border-box;
          translate: -50% 0;
          --_edge: var(--_on);
          --_cut: calc(var(--_thumb) * 0.3);
          border: 1px solid var(--_edge);
          background-color: var(--_fill-bg);
          /* The talos notch: one cut corner, so the thumb reads as an instrument mark. */
          ${cutCss("tr")}
          cursor: grab;
        }
        :host(:dir(rtl)) .thumb { translate: 50% 0; }
        .thumb:focus { outline: none; }
        .thumb:focus-visible { background: var(--_on); }
        .thumb[data-active] { cursor: grabbing; background: var(--_on); }
        .readout {
          display: flex;
          justify-content: space-between;
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          font-variant-numeric: tabular-nums;
          color: var(--_muted);
        }
        .group[aria-disabled="true"] { opacity: 0.45; }
        .group[aria-disabled="true"] .track, .group[aria-disabled="true"] .thumb { cursor: not-allowed; }
        @media (forced-colors: active) {
          .track::before { background: CanvasText; }
          .fill { forced-color-adjust: none; background: Highlight; }
          .thumb { forced-color-adjust: none; border-color: CanvasText; background: Canvas; }
          .thumb:focus-visible, .thumb[data-active] { background: Highlight; outline: 2px solid CanvasText; }
        }
      </style>
      <div class="group" part="group" role="group">
        <div class="track" part="track">
          <div class="fill" part="fill"></div>
          <div class="thumb" part="thumb low" data-thumb="low" tabindex="0"></div>
          <div class="thumb" part="thumb high" data-thumb="high" tabindex="0"></div>
        </div>
        <div class="readout" part="readout" aria-hidden="true"><span></span><span></span></div>
      </div>`;
    this.group = this.root.querySelector(".group")!;
    this.track = this.root.querySelector(".track")!;
    this.thumbs = {
      low: this.root.querySelector('[data-thumb="low"]')!,
      high: this.root.querySelector('[data-thumb="high"]')!,
    };
    this.readout = this.root.querySelector(".readout")!;
    this.track.addEventListener("pointerdown", this.onPointerDown);
    this.track.addEventListener("pointermove", this.onPointerMove);
    this.track.addEventListener("pointerup", this.onPointerUp);
    this.track.addEventListener("pointercancel", this.onPointerUp);
    for (const t of ["low", "high"] as const) this.thumbs[t].addEventListener("keydown", (e) => this.onKeydown(e, t));
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "low", "high"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    const [low, high] = this.pair();
    return `${low},${high}`;
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }
  get low(): number { return this.pair()[0]; }
  set low(v: number) { this.value = `${v},${this.high}`; }
  get high(): number { return this.pair()[1]; }
  set high(v: number) { this.value = `${this.low},${v}`; }

  private domain(): SliderDomain {
    const min = num(this, "min", 0);
    const max = Math.max(min, num(this, "max", 100));
    const step = num(this, "step", 1);
    return { min, max, step: step > 0 ? step : 1 };
  }

  /** The snapped, ordered `[low, high]` from the `value` attribute. */
  private pair(): [number, number] {
    const d = this.domain();
    const [a, b] = (this.getAttribute("value") ?? "").split(",").map((s) => parseFloat(s));
    const low = snap(Number.isFinite(a) ? a : d.min, d);
    const high = snap(Number.isFinite(b) ? b : d.max, d);
    return low <= high ? [low, high] : [high, low];
  }

  /** A thumb's own domain: bounded by the other thumb. */
  private thumbDomain(t: Thumb): SliderDomain {
    const d = this.domain();
    const [low, high] = this.pair();
    return t === "low" ? { ...d, max: high } : { ...d, min: low };
  }

  private onKeydown(e: KeyboardEvent, t: Thumb): void {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    const d = this.thumbDomain(t);
    let next = sliderKey(e.key, t === "low" ? this.low : this.high, d, isRtl(this));
    if (next === null) return;
    e.preventDefault();
    // Home/End go to the thumb's own bound (the other thumb), not a snapped step below it.
    if (e.key === "Home") next = d.min;
    if (e.key === "End") next = d.max;
    this.move(t, next);
  }

  /** The domain value under `clientX`; null without layout. */
  private valueAt(clientX: number): number | null {
    const r = this.track.getBoundingClientRect();
    if (!r.width) return null;
    let frac = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    if (isRtl(this)) frac = 1 - frac;
    const d = this.domain();
    return d.min + frac * (d.max - d.min);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isDisabled() || e.button > 0) return;
    const hit = (e.target as Element).closest<HTMLElement>("[data-thumb]")?.dataset.thumb as Thumb | undefined;
    const at = this.valueAt(e.clientX);
    const [low, high] = this.pair();
    const t: Thumb = hit ?? (at === null ? "low" : Math.abs(at - low) <= Math.abs(at - high) && !(at > high) ? "low" : "high");
    e.preventDefault();
    this.dragging = t;
    this.track.setPointerCapture?.(e.pointerId);
    this.thumbs[t].focus();
    if (!hit && at !== null) this.move(t, at);
    this.render();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const at = this.valueAt(e.clientX);
    if (at !== null) this.move(this.dragging, at);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = null;
    this.track.releasePointerCapture?.(e.pointerId);
    this.render();
  };

  /** A user change of one thumb: clamp to its bounds, reflect, announce. */
  private move(t: Thumb, v: number): void {
    const next = snap(v, this.thumbDomain(t));
    const [low, high] = this.pair();
    if ((t === "low" ? low : high) === next) return;
    const pair = t === "low" ? [next, high] : [low, next];
    this.value = pair.join(",");
    fireValueChange<RangeSliderChangeDetail>(this, { low: pair[0], high: pair[1], value: this.value });
  }

  protected render(): void {
    const d = this.domain();
    const [low, high] = this.pair();
    const span = d.max - d.min || 1;
    const pct = (v: number) => `${((v - d.min) / span) * 100}%`;
    this.track.style.setProperty("--_lo", pct(low));
    this.track.style.setProperty("--_hi", pct(high));
    this.thumbs.low.style.setProperty("--_at", pct(low));
    this.thumbs.high.style.setProperty("--_at", pct(high));

    const disabled = this.isDisabled();
    const lowText = formatValue(this, low);
    const highText = formatValue(this, high);
    for (const t of ["low", "high"] as const) {
      const td = this.thumbDomain(t);
      const v = t === "low" ? low : high;
      setSliderA11y(this.thumbs[t], {
        min: td.min,
        max: td.max,
        now: v,
        text: t === "low" ? lowText : highText,
        label: this.getAttribute(`${t}-label`) || (t === "low" ? "Minimum" : "Maximum"),
        disabled,
        orientation: "horizontal",
      });
      this.thumbs[t].tabIndex = disabled ? -1 : 0;
      this.thumbs[t].toggleAttribute("data-active", this.dragging === t);
    }
    // The low thumb sits on top when both are at max, so it can still be dragged down.
    this.thumbs.low.style.zIndex = low === d.max ? "1" : "";
    const [lo, hi] = this.readout.children as HTMLCollectionOf<HTMLElement>;
    lo.textContent = lowText;
    hi.textContent = highText;

    const label = this.getAttribute("label");
    if (label) this.group.setAttribute("aria-label", label);
    else this.group.removeAttribute("aria-label");
    if (disabled) this.group.setAttribute("aria-disabled", "true");
    else this.group.removeAttribute("aria-disabled");

    if (typeof FormData === "function" && this.name) {
      const data = new FormData();
      data.append(this.name, String(low));
      data.append(this.name, String(high));
      this.setFormValue(data, this.value);
    } else this.setFormValue(this.value);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-range-slider": TalosRangeSlider;
  }
}
