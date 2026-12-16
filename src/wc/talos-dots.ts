import { syncHiddenCaption } from "./render";
import { setImageA11y } from "./a11y";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandOf, num, upgradeProps, writeValue, readValue, emitBand } from "./bands";
import { elementBase } from "./base";

/**
 * <talos-dots> — a dot-matrix: a discrete COUNT shown as filled-of-total marks.
 * The honest form for small countable quantities (active jobs, stalls, retries,
 * errors, depth) where a bar would imply a continuous magnitude against a fake
 * ceiling. Here the ceiling is real and small, and each mark is one unit — you
 * can literally count them (countable marks, not estimated length).
 *
 *   - QUANTITY   `value` of `total` dots are lit.
 *   - COLOUR     the lit dots take the band of `value` — colour is the state.
 *                Honours `invert` (low = bad) like every instrument.
 *   - HONEST     no animation to lose; a frozen frame shows the exact count.
 *
 * Attributes:
 *   value        number of lit dots                     (default 0) (range 0..total step 1)
 *   total        number of dots, 0..MAX_DOTS     (default 8) (range 1..64 step 1)
 *   warn / crit  band thresholds on `value`   (range 0..total step 1)
 *   invert       low = bad                              (flag)
 *   label        accessible name, part="caption" (hidden)
 */
/** Upper bound on `total`: past this the marks stop being countable. */
export const MAX_DOTS = 256;

export class TalosDots extends elementBase() {
  static get observedAttributes() {
    return ["value", "total", "warn", "crit", "invert", ...STATE_ATTRS, "label"];
  }

  private root: ShadowRoot;
  private wrap!: HTMLElement;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: inline-flex;
          align-items: center;
          gap: var(--talos-dots-gap, 2px);
          /* nominal band = --talos-success (the band token), matching gauge/
             meter/trend. --talos-accent stays reserved for the live-status glow
             below, not for band colour. */
          ${BAND_TOKENS_CSS}
          --_off: var(--talos-surface-3, hsl(0 0% 10%));
          --_on: var(--_nominal);
        }
        .wrap { display: inline-flex; align-items: center; gap: inherit; flex-wrap: wrap; }
        i {
          width: var(--talos-dots-size, 5px);
          height: var(--talos-dots-size, 5px);
          background: var(--_off);
          display: block;
        }
        i.on { background: var(--_on); }
        :host([data-band="warning"]) { --_on: var(--_warning); }
        :host([data-band="critical"]) { --_on: var(--_critical); }
        /* a faint glow on lit dots in the nominal accent only (status pulse vibe) */
        :host(:not([data-band])) i.on { box-shadow: 0 0 3px hsl(var(--talos-accent-hsl, 140 90% 60%) / 0.5); }
        ${BAND_CUE_CSS}
        .cue { font-size: calc(var(--talos-dots-size, 5px) * 2); }
      </style>
      <span class="cue" part="cue" aria-hidden="true"></span>
      <span class="wrap" part="wrap"></span>`;
    this.wrap = this.root.querySelector(".wrap")!;
  }

  /** The current reading; mirrors the `value` attribute (null = no data). */
  get value(): number | null {
    return readValue(this);
  }
  set value(v: number | null) {
    writeValue(this, v);
  }

  connectedCallback(): void {
    upgradeProps(this, ["value"]);
    this.render();
  }
  disconnectedCallback(): void { releaseState(this); }
  attributeChangedCallback(): void { this.render(); }

  private render(): void {
    const total = Math.min(MAX_DOTS, Math.max(0, Math.round(num(this, "total", 8))));
    const parsed = num(this, "value", NaN);
    const hasValue = Number.isFinite(parsed);
    const value = hasValue ? parsed : 0;
    const on = Math.max(0, Math.min(total, Math.round(value)));
    syncState(this, this.root, { hasData: hasValue, rerender: () => this.render() });

    // Rebuild the dot elements only when the count changes (cheap + stable).
    if (this.wrap.childElementCount !== total) {
      this.wrap.innerHTML = Array.from({ length: total }, () => "<i></i>").join("");
    }
    Array.from(this.wrap.children).forEach((c, i) => c.classList.toggle("on", i < on));

    // No data: nothing lit and no band (bandOf(0) could trip an inverted band).
    const band = hasValue ? bandOf(this, value) : "nominal";
    emitBand(this, hasValue ? band : null, value);

    // Text alternative for assistive tech. role/aria-label are not in
    // observedAttributes, so writing them never re-enters attributeChangedCallback.
    syncHiddenCaption(this.root, this.getAttribute("label"));
    setImageA11y(this, { label: this.getAttribute("label"), summary: hasValue ? `${on} of ${total}, ${band}` : `no data, ${total} slots` });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-dots": TalosDots;
  }
}
