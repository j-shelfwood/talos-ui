/**
 * <talos-arc-picker> — turn a dial to set a level: the interactive sibling of
 * <talos-gauge>, drawn on the same arc (arc.ts), with the same warn/crit bands,
 * as an APG slider and a form control.
 *
 *   <form>
 *     <talos-arc-picker name="limit" value="65" min="0" max="100" step="5"
 *                       warn="70" crit="90" unit="%" label="Throttle"></talos-arc-picker>
 *   </form>
 *
 * The arc fills to the value in its band colour, the handle (a notched mark)
 * sits on the arc at the value, the readout in the middle states it with the
 * band cue. Press anywhere on the dial and drag round the arc to set it; a
 * press in the opening goes to the nearer end.
 *
 * Keys (focus on the dial): ArrowRight/ArrowUp one step up, ArrowLeft/ArrowDown
 * one step down, PageUp/PageDown ten steps, Home/End min/max.
 *
 * Attributes:
 *   value        the level, snapped to `step` (reflects); absent = not set: (range min..max step 1)
 *                the readout shows —, the handle parks at min, no band
 *   min / max    domain                (default 0 / 100) (range -1000..1000 step 1)
 *   step         snap interval                 (default 1) (range 0.1..50 step 0.1)
 *   label        caption and accessible name
 *   sweep        arc sweep in degrees      (default 240) (range 180..300 step 10)
 *   size         px square                  (default 160) (range 48..320 step 8)
 *   name         form field name
 *   disabled     no interaction; out of the tab order (flag)
 *   required     no value is invalid (valueMissing) (flag)
 *
 * warn, crit and invert band the level as on <talos-gauge>; unit, format,
 * precision, currency and locale shape the readout and announced text; state,
 * updated-at and stale-after carry the data state of the level it shows (a
 * remote setting): `data-state`, the age caption, the announced text.
 *
 * Property: el.value (number | null) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change; talos:band { from, to, value } on a band change.
 * Parts:    dial (the slider), svg, track, value-arc, handle, readout, caption.
 *
 * Form-associated: submits `name=value` when set, resets to its first `value`
 * attribute, and a disabled fieldset disables it.
 */
import { BAND_CUE_CSS, BAND_TOKENS_CSS, bandColorVar, bandOf, emitBand, num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { FORMAT_ATTRS, NO_DATA, coord, formatNumber, formatValue } from "./format";
import { arcFraction, arcPath, arcSpan, polar } from "./arc";
import { replaceTextWithUnit } from "./render";
import { setSliderA11y, sliderKey, snap, type SliderDomain } from "./slider";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";

export interface ArcPickerChangeDetail {
  value: number;
}

export class TalosArcPicker extends FormControl {
  static get observedAttributes() {
    return ["value", "min", "max", "step", "warn", "crit", "invert", "label", "unit", "sweep", "size", "disabled", "required", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private dial: HTMLElement;
  private svg: SVGSVGElement;
  private track: SVGPathElement;
  private arc: SVGPathElement;
  private handle: SVGPathElement;
  private readout: HTMLElement;
  private caption: HTMLElement;
  private dragging = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_track: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_c: var(--_nominal);
          display: inline-flex;
          flex-direction: column;
          align-items: center;
          gap: 0.35rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        :host([hidden]) { display: none; }
        .dial { position: relative; border-radius: 50%; cursor: grab; touch-action: none; }
        .dial:focus { outline: none; }
        .dial:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        .dial[data-dragging] { cursor: grabbing; }
        .dial[aria-disabled="true"] { cursor: not-allowed; opacity: 0.45; }
        svg { display: block; overflow: visible; }
        .track { fill: none; stroke: var(--_track); }
        .value-arc { fill: none; stroke: var(--_c); }
        .handle { fill: var(--talos-hud-fill, hsl(0 0% 5%)); stroke: var(--_c); stroke-width: 1.5; }
        .dial:focus-visible .handle, .dial[data-dragging] .handle { fill: var(--_c); }
        .readout {
          position: absolute;
          left: 50%;
          top: 54%;
          transform: translate(-50%, -50%);
          white-space: nowrap;
          font-weight: 300;
          font-variant-numeric: tabular-nums;
          line-height: 1;
          color: var(--_c);
          pointer-events: none;
        }
        .unit { font-size: 0.5em; color: var(--talos-muted-foreground, hsl(0 0% 60%)); margin-left: 0.15em; }
        .caption {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        @media (forced-colors: active) {
          .track { stroke: GrayText; }
          .value-arc { stroke: Highlight; }
          .handle { stroke: CanvasText; fill: Canvas; }
          .dial:focus-visible .handle, .dial[data-dragging] .handle { fill: Highlight; }
          .readout { color: CanvasText; }
          .dial:focus-visible { outline-color: CanvasText; }
        }
        ${BAND_CUE_CSS}
      </style>
      <div class="dial" part="dial" tabindex="0">
        <svg part="svg" aria-hidden="true">
          <path class="track" part="track"></path>
          <path class="value-arc" part="value-arc"></path>
          <path class="handle" part="handle"></path>
        </svg>
        <div class="readout" part="readout" aria-hidden="true"></div>
      </div>
      <div class="caption" part="caption" aria-hidden="true"></div>`;
    this.dial = this.root.querySelector(".dial")!;
    this.svg = this.root.querySelector("svg")!;
    this.track = this.root.querySelector(".track")!;
    this.arc = this.root.querySelector(".value-arc")!;
    this.handle = this.root.querySelector(".handle")!;
    this.readout = this.root.querySelector(".readout")!;
    this.caption = this.root.querySelector(".caption")!;
    this.dial.addEventListener("keydown", this.onKeydown);
    this.dial.addEventListener("pointerdown", this.onPointerDown);
    this.dial.addEventListener("pointermove", this.onPointerMove);
    this.dial.addEventListener("pointerup", this.onPointerUp);
    this.dial.addEventListener("pointercancel", this.onPointerUp);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  disconnectedCallback(): void {
    releaseState(this);
  }

  get value(): number | null {
    const v = num(this, "value", NaN);
    return Number.isFinite(v) ? snap(v, this.domain()) : null;
  }
  set value(v: number | string | null) {
    if (v === null || v === undefined || v === "" || !Number.isFinite(Number(v))) this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  focus(options?: FocusOptions): void {
    this.dial.focus(options);
  }

  private domain(): SliderDomain {
    const min = num(this, "min", 0);
    const max = Math.max(min, num(this, "max", 100));
    const step = num(this, "step", 1);
    return { min, max, step: step > 0 ? step : 1 };
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    const d = this.domain();
    const next = sliderKey(e.key, this.value ?? d.min, d);
    if (next === null) return;
    e.preventDefault();
    this.commit(next);
  };

  /** The value under a pointer at (clientX, clientY); null without layout. */
  private valueAt(clientX: number, clientY: number): number | null {
    const r = this.svg.getBoundingClientRect();
    if (!r.width) return null;
    const { start, sweep } = arcSpan(num(this, "sweep", 240));
    const frac = arcFraction(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2), start, sweep);
    const d = this.domain();
    return d.min + frac * (d.max - d.min);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isDisabled() || e.button > 0) return;
    e.preventDefault();
    this.dragging = true;
    this.dial.setPointerCapture?.(e.pointerId);
    this.dial.focus();
    const at = this.valueAt(e.clientX, e.clientY);
    if (at !== null) this.commit(at);
    this.render();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const at = this.valueAt(e.clientX, e.clientY);
    if (at !== null) this.commit(at);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.dial.releasePointerCapture?.(e.pointerId);
    this.render();
  };

  /** A user change: snap, reflect and announce; nothing when unchanged. */
  private commit(v: number): void {
    const next = snap(v, this.domain());
    if (next === this.value) return;
    this.value = next;
    fireValueChange<ArcPickerChangeDetail>(this, { value: next });
  }

  protected render(): void {
    const d = this.domain();
    const value = this.value;
    syncState(this, this.root, { hasData: value !== null, rerender: () => this.render() });
    const band = value === null ? null : bandOf(this, value);
    emitBand(this, band, value ?? NaN);
    this.style.setProperty("--_c", `var(${bandColorVar(band ?? "nominal")})`);

    const size = num(this, "size", 160);
    const stroke = Math.max(4, size * 0.06);
    const c = size / 2;
    const r = c - stroke / 2 - 4;
    const { start, end } = arcSpan(num(this, "sweep", 240));
    const frac = value === null || d.max === d.min ? 0 : (value - d.min) / (d.max - d.min);
    const at = start + (end - start) * frac;

    this.svg.setAttribute("width", coord(size));
    this.svg.setAttribute("height", coord(size));
    this.svg.setAttribute("viewBox", `0 0 ${coord(size)} ${coord(size)}`);
    this.track.setAttribute("d", arcPath(c, c, r, start, end));
    this.track.setAttribute("stroke-width", coord(stroke));
    this.arc.setAttribute("d", value === null ? "" : arcPath(c, c, r, start, Math.max(start + 0.01, at)));
    this.arc.setAttribute("stroke-width", coord(stroke));

    // The handle: a square with one notched corner, centred on the arc at the
    // value and turned with it.
    const h = stroke * 1.1;
    const cut = h * 0.6;
    const [hx, hy] = polar(c, c, r, at);
    const pts: [number, number][] = [[-h, -h], [h - cut, -h], [h, -h + cut], [h, h], [-h, h]];
    const rad = ((at + 90) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    this.handle.setAttribute(
      "d",
      "M " + pts.map(([x, y]) => `${coord(hx + x * cos - y * sin)} ${coord(hy + x * sin + y * cos)}`).join(" L ") + " Z",
    );

    const unit = this.getAttribute("unit") ?? "";
    replaceTextWithUnit(this.readout, value === null ? NO_DATA : formatNumber(this, value), unit);
    this.readout.style.fontSize = `${size * 0.2}px`;
    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";

    const disabled = this.isDisabled();
    const text = (value === null ? "not set" : `${formatValue(this, value)}${band && band !== "nominal" ? `, ${band}` : ""}`) + stateNote(this);
    setSliderA11y(this.dial, { min: d.min, max: d.max, now: value ?? d.min, text, label, disabled });
    this.dial.tabIndex = disabled ? -1 : 0;
    this.dial.toggleAttribute("data-dragging", this.dragging);

    this.setFormValue(value === null ? null : String(value));
    const missing = this.hasAttribute("required") && value === null;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please set a value." : "", this.dial);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-arc-picker": TalosArcPicker;
  }
}
