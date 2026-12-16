/**
 * <talos-rating> — give a score out of N marks: a row of chamfered marks that
 * fill to the value, the APG slider pattern, form-associated.
 *
 *   <form>
 *     <talos-rating name="score" value="3.5" max="5" step="0.5" label="Signal quality"></talos-rating>
 *   </form>
 *
 * The marks are notched squares (the talos chamfer), not stars: lit up to the
 * value, half-lit for a half step, hollow beyond it. A pointer over the row
 * previews the score under it; a click sets it (with `step="0.5"`, the left
 * half of a mark is the half step). The readout states the score as text, so
 * nothing depends on the fill alone.
 *
 * Keys (focus on the row): ArrowRight/ArrowUp one step up, ArrowLeft/ArrowDown
 * one step down (mirrored under RTL), Home zero, End the maximum,
 * PageUp/PageDown one whole mark.
 *
 * Attributes:
 *   value      the score, 0..max, snapped to `step`; absent = not rated (reflects) (range 0..max step 0.5)
 *   max        number of marks, at most 10     (default 5) (range 1..10 step 1)
 *   step       1 or 0.5                        (default 1) (range 0.5..1 step 0.5)
 *   name       form field name
 *   label      accessible name
 *   locale     number formatting of the readout and announced value
 *   disabled   no interaction; out of the tab order (flag)
 *   readonly   shows the score, focusable, not changeable (flag)
 *   required   not rated, or zero, is invalid (valueMissing) (flag)
 *
 * Property: el.value (number | null) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change.
 * Parts:    marks (the slider row), mark (each mark), readout.
 *
 * Form-associated: submits `name=value` when rated, resets to its first
 * `value` attribute, and a disabled fieldset disables it.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { formatNumber } from "./format";
import { isRtl, setSliderA11y, sliderKey, snap, type SliderDomain } from "./slider";

/** Upper bound of the `max` attribute. */
const MAX_MARKS = 10;

export interface RatingChangeDetail {
  value: number;
}

export class TalosRating extends FormControl {
  static get observedAttributes() {
    return ["value", "max", "step", "label", "locale", "disabled", "readonly", "required"];
  }

  private root: ShadowRoot;
  private row: HTMLElement;
  private readout: HTMLElement;
  /** The score under the pointer, shown until it leaves; null when none. */
  private preview: number | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_on: var(--talos-foreground, hsl(0 0% 100%));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_size: var(--talos-rating-size, 1.1rem);
          --_cut: calc(var(--_size) * 0.3);
          display: inline-flex;
          align-items: center;
          gap: 0.6rem;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .marks {
          display: inline-flex;
          gap: calc(var(--_size) * 0.3);
          padding: 3px;
          border-radius: var(--talos-radius-sm, 2px);
          cursor: pointer;
          touch-action: manipulation;
        }
        .marks:focus { outline: none; }
        .marks:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        /* A notched square: the hairline border, a 1px diagonal across the cut
           (clip-path drops the border there), and a fill with a hard stop at
           --_f (0%, 50% or 100%), so a half mark reads as half. */
        .mark {
          width: var(--_size);
          height: var(--_size);
          box-sizing: border-box;
          border: 1px solid var(--_edge);
          background-image:
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to right, var(--_on) var(--_f, 0%), transparent var(--_f, 0%));
          background-size: var(--_cut) var(--_cut), 100% 100%;
          background-position: 100% 0, 0 0;
          background-origin: border-box, padding-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, 0 100%);
        }
        .marks[data-previewing] .mark { border-color: var(--_on); }
        .readout {
          min-width: 3.5em;
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          font-variant-numeric: tabular-nums;
          color: var(--_muted);
        }
        :host([disabled]) .marks, .marks[aria-disabled="true"] { cursor: not-allowed; opacity: 0.45; }
        :host([readonly]) .marks { cursor: default; }
        @media (forced-colors: active) {
          .mark { forced-color-adjust: none; border-color: CanvasText; clip-path: none;
            background: linear-gradient(to right, Highlight var(--_f, 0%), Canvas var(--_f, 0%)); }
          .marks:focus-visible { outline-color: CanvasText; }
        }
      </style>
      <div class="marks" part="marks" tabindex="0"></div>
      <span class="readout" part="readout" aria-hidden="true"></span>`;
    this.row = this.root.querySelector(".marks")!;
    this.readout = this.root.querySelector(".readout")!;
    this.row.addEventListener("click", this.onClick);
    this.row.addEventListener("pointermove", this.onHover);
    this.row.addEventListener("pointerleave", () => this.setPreview(null));
    this.row.addEventListener("keydown", this.onKeydown);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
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
    this.row.focus(options);
  }

  private domain(): SliderDomain {
    const max = Math.max(1, Math.min(MAX_MARKS, Math.round(num(this, "max", 5))));
    const step = num(this, "step", 1) === 0.5 ? 0.5 : 1;
    return { min: 0, max, step, page: 1 };
  }

  private locked(): boolean {
    return this.isDisabled() || this.hasAttribute("readonly");
  }

  /** The score a pointer at `clientX` over `mark` (1-based index `i`) picks. */
  private scoreAt(mark: HTMLElement, clientX: number): number {
    const i = Number(mark.dataset.i);
    const d = this.domain();
    if (d.step !== 0.5) return i;
    const r = mark.getBoundingClientRect();
    if (!r.width) return i;
    let frac = (clientX - r.left) / r.width;
    if (isRtl(this)) frac = 1 - frac;
    return frac < 0.5 ? i - 0.5 : i;
  }

  private onClick = (e: MouseEvent): void => {
    const mark = (e.target as Element).closest<HTMLElement>(".mark");
    if (!mark || this.locked()) return;
    this.preview = null;
    this.commit(this.scoreAt(mark, e.clientX));
  };

  private onHover = (e: PointerEvent): void => {
    const mark = (e.target as Element).closest<HTMLElement>(".mark");
    if (this.locked() || e.pointerType === "touch") return;
    this.setPreview(mark ? this.scoreAt(mark, e.clientX) : null);
  };

  private setPreview(v: number | null): void {
    if (v === this.preview) return;
    this.preview = v;
    this.render();
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.locked() || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = sliderKey(e.key, this.value ?? 0, this.domain(), isRtl(this));
    if (next === null) return;
    e.preventDefault();
    this.commit(next);
  };

  /** A user change: set, reflect and announce; nothing when unchanged. */
  private commit(v: number): void {
    const next = snap(v, this.domain());
    if (next === this.value) return;
    this.value = next;
    fireValueChange<RatingChangeDetail>(this, { value: next });
  }

  protected render(): void {
    const d = this.domain();
    const value = this.value;
    const shown = this.preview ?? value ?? 0;

    if (this.row.children.length !== d.max) {
      this.row.replaceChildren(
        ...Array.from({ length: d.max }, (_, k) => {
          const m = document.createElement("span");
          m.className = "mark";
          m.setAttribute("part", "mark");
          m.dataset.i = String(k + 1);
          return m;
        }),
      );
    }
    for (const m of this.row.children as HTMLCollectionOf<HTMLElement>) {
      const fill = Math.max(0, Math.min(1, shown - (Number(m.dataset.i) - 1)));
      m.style.setProperty("--_f", `${fill * 100}%`);
      if (fill > 0) m.dataset.fill = fill === 1 ? "full" : "half";
      else delete m.dataset.fill;
    }
    this.row.toggleAttribute("data-previewing", this.preview !== null);

    const of = formatNumber(this, d.max, { precision: 0 });
    const text = value === null ? "Not rated" : `${formatNumber(this, value)} of ${of}`;
    this.readout.textContent = value === null ? `—/${of}` : `${formatNumber(this, value)}/${of}`;

    const disabled = this.isDisabled();
    setSliderA11y(this.row, { min: d.min, max: d.max, now: value ?? 0, text, label: this.getAttribute("label"), disabled });
    if (this.hasAttribute("readonly")) this.row.setAttribute("aria-readonly", "true");
    else this.row.removeAttribute("aria-readonly");
    this.row.tabIndex = disabled ? -1 : 0;

    this.setFormValue(value === null ? null : String(value));
    const missing = this.hasAttribute("required") && !(value && value > 0);
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please give a rating." : "", this.row);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-rating": TalosRating;
  }
}
