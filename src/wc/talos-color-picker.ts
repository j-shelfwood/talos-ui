/**
 * <talos-color-picker> — choose an exact colour: a saturation/brightness area,
 * a hue strip and a hex field, all bound to one `#rrggbb` value;
 * form-associated.
 *
 *   <form>
 *     <talos-color-picker name="accent" value="#3fa7d6" label="Accent"></talos-color-picker>
 *   </form>
 *
 * The area and the strip are APG sliders: the strip sets the hue in degrees;
 * the area is one focus stop whose Left/Right set saturation and Up/Down set
 * brightness (its value text names both). Press and drag on either. The hex
 * field takes `#rgb` or `#rrggbb` (with or without `#`) on Enter or blur and
 * restores the current value on anything else. The hue survives a grey (a
 * saturation or brightness of zero), so dragging back out keeps the colour.
 *
 * Keys: Arrow keys one unit (1% on the area, 1° on the strip), with Shift ten,
 * PageUp/PageDown ten, Home/End the ends.
 *
 * Attributes:
 *   value      `#rrggbb` (reflects, lowercase); absent = no colour (the
 *              controls show white, nothing is submitted)
 *   name       form field name
 *   label      accessible name of the group
 *   disabled   no input; out of the tab order
 *   required   no colour is invalid (valueMissing)
 *
 * Property: el.value (string) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change.
 * Parts:    area, area-thumb, hue, hue-thumb, swatch, hex.
 *
 * Form-associated: submits `name=#rrggbb`, resets to its first `value`
 * attribute, and a disabled fieldset disables it.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { hexToRgb } from "../theme";
import { clamp } from "../util";
import { setSliderA11y, sliderKey } from "./slider";

export interface Hsv { h: number; s: number; v: number }

/** `#rgb` / `#rrggbb` (with or without `#`) as lowercase `#rrggbb`; null otherwise. */
export function normalizeHex(raw: string | null | undefined): string | null {
  try {
    const [r, g, b] = hexToRgb(raw ?? "");
    return "#" + [r, g, b].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

/** HSV (h 0..360, s and v 0..1) as `#rrggbb`. */
export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return "#" + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

/** `#rrggbb` as HSV; `hue` is kept when the colour has none (a grey). */
export function hexToHsv(hex: string, hue = 0): Hsv {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = hue;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export interface ColorChangeDetail {
  value: string;
}

export class TalosColorPicker extends FormControl {
  static get observedAttributes() {
    return ["value", "label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private group: HTMLElement;
  private area: HTMLElement;
  private areaThumb: HTMLElement;
  private hue: HTMLElement;
  private hueThumb: HTMLElement;
  private swatch: HTMLElement;
  private hex: HTMLInputElement;
  /** The working colour; its hue outlives a grey value. */
  private hsv: Hsv = { h: 0, s: 0, v: 1 };
  /** The `value` the working colour was last read from. */
  private followed: string | null | undefined = undefined;
  private dragging: "area" | "hue" | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_cut: var(--talos-chamfer, 14px);
          --_hue: 0;
          display: inline-block;
          width: 14rem;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .panel {
          display: grid;
          /* minmax(0, …): the hex input's intrinsic width must not widen the panel. */
          grid-template-columns: minmax(0, 1fr);
          gap: 0.6rem;
          padding: 10px;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        .area, .hue { position: relative; touch-action: none; cursor: crosshair; }
        .area {
          aspect-ratio: 4 / 3;
          background:
            linear-gradient(to top, #000, transparent),
            linear-gradient(to right, #fff, hsl(var(--_hue) 100% 50%));
        }
        .hue {
          height: 0.75rem;
          background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
          cursor: ew-resize;
        }
        .thumb {
          position: absolute;
          width: 0.75rem;
          height: 0.75rem;
          box-sizing: border-box;
          translate: -50% -50%;
          border: 2px solid #fff;
          box-shadow: 0 0 0 1px #000;
          pointer-events: none;
        }
        .hue .thumb { top: 50%; height: 1rem; width: 0.5rem; }
        .area:focus, .hue:focus { outline: none; }
        .area:focus-visible, .hue:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        .row { display: flex; align-items: center; gap: 0.5rem; }
        .swatch { width: 1.75rem; height: 1.75rem; flex: none; border: 1px solid var(--_edge-strong); background: var(--_c, transparent); }
        .hex {
          flex: 1;
          min-width: 0;
          box-sizing: border-box;
          padding: 0.3rem 0.5rem;
          border: 1px solid var(--_edge);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_fg);
          font: inherit;
          font-family: var(--talos-font-mono, ui-monospace, monospace);
          font-size: calc(0.8rem * var(--talos-type-scale, 1));
          text-transform: lowercase;
        }
        .hex:focus { outline: none; border-color: var(--_edge-strong); }
        .hex:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 1px; }
        .panel[aria-disabled="true"] { opacity: 0.45; }
        .panel[aria-disabled="true"] .area, .panel[aria-disabled="true"] .hue { cursor: not-allowed; }
        @media (forced-colors: active) {
          .panel { border-color: CanvasText; background-image: none; clip-path: none; }
          .area, .hue, .swatch { forced-color-adjust: none; border: 1px solid CanvasText; }
          .hex { border-color: CanvasText; }
        }
      </style>
      <div class="panel" part="panel" role="group">
        <div class="area" part="area" tabindex="0"><span class="thumb" part="area-thumb"></span></div>
        <div class="hue" part="hue" tabindex="0"><span class="thumb" part="hue-thumb"></span></div>
        <div class="row">
          <span class="swatch" part="swatch" aria-hidden="true"></span>
          <input class="hex" part="hex" type="text" spellcheck="false" autocomplete="off" maxlength="7" aria-label="Hex colour" />
        </div>
      </div>`;
    this.group = this.root.querySelector(".panel")!;
    this.area = this.root.querySelector(".area")!;
    this.areaThumb = this.area.querySelector(".thumb")!;
    this.hue = this.root.querySelector(".hue")!;
    this.hueThumb = this.hue.querySelector(".thumb")!;
    this.swatch = this.root.querySelector(".swatch")!;
    this.hex = this.root.querySelector(".hex")!;
    for (const [el, kind] of [[this.area, "area"], [this.hue, "hue"]] as const) {
      el.addEventListener("keydown", (e) => this.onKeydown(e, kind));
      el.addEventListener("pointerdown", (e) => this.onPointerDown(e, kind));
      el.addEventListener("pointermove", this.onPointerMove);
      el.addEventListener("pointerup", this.onPointerUp);
      el.addEventListener("pointercancel", this.onPointerUp);
    }
    this.hex.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.onHexCommit();
      if (e.key === "Escape") this.render();
    });
    this.hex.addEventListener("blur", () => this.onHexCommit());
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    return normalizeHex(this.getAttribute("value")) ?? "";
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  private onKeydown(e: KeyboardEvent, kind: "area" | "hue"): void {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    const big = e.shiftKey ? 10 : 1;
    const { h, s, v } = this.hsv;
    let next: Hsv | null = null;
    if (kind === "hue") {
      const to = sliderKey(e.key, Math.round(h), { min: 0, max: 359, step: big, page: 10 });
      if (to !== null) next = { h: to, s, v };
    } else {
      const pct = { min: 0, max: 100, step: big, page: 10 };
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
        const to = sliderKey(e.key, Math.round(s * 100), pct);
        if (to !== null) next = { h, s: to / 100, v };
      } else {
        const to = sliderKey(e.key, Math.round(v * 100), pct);
        if (to !== null) next = { h, s, v: to / 100 };
      }
    }
    if (!next) return;
    e.preventDefault();
    this.commit(next);
  }

  /** The 0..1 fraction of a pointer across a part; null without layout. */
  private fractionAt(el: HTMLElement, x: number, y: number): [number, number] | null {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [clamp((x - r.left) / r.width, 0, 1), clamp((y - r.top) / r.height, 0, 1)];
  }

  private pointTo(kind: "area" | "hue", e: PointerEvent): void {
    const f = this.fractionAt(kind === "area" ? this.area : this.hue, e.clientX, e.clientY);
    if (!f) return;
    const { h, s, v } = this.hsv;
    this.commit(kind === "hue" ? { h: Math.min(359, Math.round(f[0] * 360)), s, v } : { h, s: f[0], v: 1 - f[1] });
  }

  private onPointerDown(e: PointerEvent, kind: "area" | "hue"): void {
    if (this.isDisabled() || e.button > 0) return;
    e.preventDefault();
    this.dragging = kind;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    (kind === "area" ? this.area : this.hue).focus();
    this.pointTo(kind, e);
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragging) this.pointTo(this.dragging, e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    this.dragging = null;
  };

  private onHexCommit(): void {
    if (this.isDisabled()) return;
    const hex = normalizeHex(this.hex.value);
    if (!hex) return this.render();
    this.commit(hexToHsv(hex, this.hsv.h));
  }

  /** A user change: keep the working colour, reflect and announce when the hex changed. */
  private commit(next: Hsv): void {
    this.hsv = next;
    const hex = hsvToHex(next);
    if (hex === this.value) return this.render();
    this.followed = hex;
    this.value = hex;
    fireValueChange<ColorChangeDetail>(this, { value: hex });
  }

  protected render(): void {
    const raw = this.getAttribute("value");
    const hex = normalizeHex(raw);
    if (raw !== this.followed) {
      this.followed = raw;
      // A value from outside resets the working colour, keeping the hue for a grey.
      this.hsv = hex ? hexToHsv(hex, this.hsv.h) : { h: this.hsv.h, s: 0, v: 1 };
    }
    const { h, s, v } = this.hsv;
    this.style.setProperty("--_hue", String(Math.round(h)));
    this.areaThumb.style.left = `${s * 100}%`;
    this.areaThumb.style.top = `${(1 - v) * 100}%`;
    this.hueThumb.style.left = `${(h / 360) * 100}%`;
    this.swatch.style.setProperty("--_c", hex ?? "transparent");
    if (this.root.activeElement !== this.hex || !this.hex.value) this.hex.value = hex ?? "";
    this.hex.placeholder = "#rrggbb";

    const disabled = this.isDisabled();
    setSliderA11y(this.area, {
      min: 0, max: 100, now: Math.round(s * 100),
      text: `Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`,
      label: "Saturation and brightness", disabled,
    });
    setSliderA11y(this.hue, { min: 0, max: 359, now: Math.round(h), text: `${Math.round(h)} degrees`, label: "Hue", disabled, orientation: "horizontal" });
    this.area.tabIndex = this.hue.tabIndex = disabled ? -1 : 0;
    this.hex.disabled = disabled;
    if (disabled) this.group.setAttribute("aria-disabled", "true");
    else this.group.removeAttribute("aria-disabled");
    const label = this.getAttribute("label");
    if (label) this.group.setAttribute("aria-label", label);
    else this.group.removeAttribute("aria-label");

    this.setFormValue(hex);
    const missing = this.hasAttribute("required") && !hex;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please choose a colour." : "", this.hex);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-color-picker": TalosColorPicker;
  }
}
