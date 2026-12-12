import { formatNumber, formatValue, NO_DATA, FORMAT_ATTRS } from "./format";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { BAND_TOKENS_CSS, bandOf, num, motionOff, upgradeProps, writeValue, readValue, emitBand, type Band } from "./bands";
import { setImageA11y } from "./a11y";

/**
 * <talos-stat> — a labelled statistic cell: an eyebrow label, a big number, an
 * optional unit, and a default slot for supporting instruments (a <talos-spark>,
 * <talos-delta>, <talos-dots>). The atom of a console wall — many of these in a
 * grid IS the dashboard, each one doing semantic work.
 *
 *   - VALUE     the big number; on change it COUNTS to the new figure (the honest
 *               motion for a changing magnitude — the animation depicts the
 *               transition, not decoration). Snaps under prefers-reduced-motion.
 *   - COLOUR    the number takes the band of `value` when warn/crit are set —
 *               colour is the state. Honours `invert` (low = bad). A nominal
 *               number stays foreground (DESIGN.md: monochrome, accent rare);
 *               only warning/critical tint it.
 *
 * Attributes:
 *   value        the figure; missing or non-numeric reads "—" (no data)
 *   label        eyebrow caption                         (optional)
 *   unit         appended after the number               (optional)
 *   precision    decimals for the displayed value        (default 0)
 *   warn / crit  band thresholds                         (optional)
 *   invert       low = bad                               (optional)
 *   duration     count animation ms, at least 1          (default 500)
 *
 * Imperative API: el.set(value).
 */
/** Stat shows whole numbers unless `precision` says otherwise. */
const FMT = { precision: 0 };

export class TalosStat extends HTMLElement {
  static get observedAttributes() {
    return ["value", "label", "unit", "warn", "crit", "invert", "duration", ...FORMAT_ATTRS, ...STATE_ATTRS, "static"];
  }

  private root: ShadowRoot;
  private numEl!: HTMLElement;
  private labelEl!: HTMLElement;
  private unitEl!: HTMLElement;
  private shown = 0;
  private frame = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          ${BAND_TOKENS_CSS}
          --_num: var(--talos-foreground, hsl(0 0% 100%));
        }
        .label {
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.5rem * var(--talos-type-scale, 1));
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--talos-text-tertiary, hsl(0 0% 45%));
        }
        .row { display: flex; align-items: baseline; gap: 0.3rem; }
        .num {
          font-family: var(--talos-font-display, system-ui);
          font-weight: 300;
          font-size: var(--talos-stat-size, 1.8rem);
          line-height: 1;
          font-variant-numeric: tabular-nums;
          color: var(--_num);
        }
        .unit {
          font-size: calc(0.55rem * var(--talos-type-scale, 1));
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--talos-text-tertiary, hsl(0 0% 45%));
        }
        :host([data-band="warning"]) { --_num: var(--_warning); }
        :host([data-band="critical"]) { --_num: var(--_critical); }
        .support { display: flex; align-items: center; gap: 0.4rem; }
        .support:empty { display: none; }
      </style>
      <span class="label" part="caption label"></span>
      <span class="row">
        <span class="num" part="num">0</span><span class="unit" part="unit"></span>
      </span>
      <span class="support" part="support"><slot></slot></span>`;
    this.numEl = this.root.querySelector(".num")!;
    this.labelEl = this.root.querySelector(".label")!;
    this.unitEl = this.root.querySelector(".unit")!;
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
    this.render(true);
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    releaseState(this);
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return; // connectedCallback renders once
    // value and duration (re)start the count; everything else repaints at once.
    this.render(name !== "value" && name !== "duration");
  }

  /** Imperative setter; alias of the `value` property. */
  set(value: number): void { this.value = value; }

  private paintStatic(): void {
    this.labelEl.textContent = this.getAttribute("label") ?? "";
    this.unitEl.textContent = this.getAttribute("unit") ?? "";
  }

  private setBand(value: number | null): string {
    const band = value === null ? "nominal" : bandOf(this, value);
    if (band === "nominal") this.removeAttribute("data-band");
    else this.setAttribute("data-band", band);
    return band;
  }

  private render(immediate: boolean): void {
    this.paintStatic();
    const parsed = num(this, "value", NaN);
    const target = Number.isFinite(parsed) ? parsed : null;
    const band = this.setBand(target);
    emitBand(this, target === null ? null : (band as Band), target ?? NaN);
    syncState(this, this.root, { hasData: target !== null, rerender: () => this.render(true) });

    if (target === null) {
      // No data is stated as such, never as a fabricated 0.
      cancelAnimationFrame(this.frame);
      this.shown = 0;
      this.numEl.textContent = NO_DATA;
      setImageA11y(this, { label: this.getAttribute("label"), summary: "no data" });
      return;
    }

    // a11y: the true figure, never a counting frame; the band only when banded.
    const banded = this.hasAttribute("warn") || this.hasAttribute("crit");
    setImageA11y(this, {
      label: this.getAttribute("label"),
      summary: `${formatValue(this, target, FMT)}${banded ? `, ${band}` : ""}`,
    });

    if (immediate || motionOff(this) || this.shown === target) {
      cancelAnimationFrame(this.frame);
      this.shown = target;
      this.numEl.textContent = formatNumber(this, target, FMT);
      return;
    }

    // Count to the new figure — motion depicts the magnitude transition.
    cancelAnimationFrame(this.frame);
    const from = this.shown;
    const duration = Math.max(1, num(this, "duration", 500));
    let start: number | null = null; // the first frame's timestamp
    const step = (t: number) => {
      start ??= t;
      const p = Math.min((t - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      this.shown = from + (target - from) * eased;
      this.numEl.textContent = formatNumber(this, this.shown, FMT);
      if (p < 1) this.frame = requestAnimationFrame(step);
      else this.shown = target;
    };
    this.frame = requestAnimationFrame(step);
  }
}
