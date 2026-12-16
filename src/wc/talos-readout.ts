/**
 * <talos-readout> — a text value that DECODES when it changes.
 *
 * The reference pen scrambles text on hover as decoration. Here the same
 * mechanism is rebound to data: when the `value` attribute changes, the readout
 * resolves from a burst of scrambled glyphs into the new value. The motion is
 * not decoration — it is the *arrival event* of new telemetry made legible:
 * a value that just changed looks different from one that has been stable, the
 * way a flipboard or a settling segment display does. A frame mid-scramble is
 * never mistaken for the real value because the scramble is brief and the
 * settled text is the only stable state.
 *
 *   - VALUE → TEXT       the resolved characters are the value, exactly.
 *   - CHANGE → MOTION    a scramble fires only when the value actually changes;
 *                        a stable value is stable text. Motion marks an event.
 *   - FAST STREAMS       a change that arrives within `duration` of the previous
 *                        change is shown directly, no scramble: at 10 Hz the
 *                        readout shows each real value, not a permanent scramble.
 *   - HONEST MOTION      under prefers-reduced-motion the new value is shown
 *                        immediately with no scramble — the meaning is the text,
 *                        and the text is always correct in a static frame.
 *   - BAND COLOUR        optional warn/crit thresholds tint the text by state,
 *                        same convention as <talos-gauge>/<talos-meter>.
 *
 * Attributes (all reactive):
 *   value     the value to display (string or number); missing reads "—"
 *   warn      numeric value at/after which band = warning
 *             (range 0..100 step 1)
 *   crit      numeric value at/after which band = critical
 *             (range 0..100 step 1)
 *   invert    low = bad (band trips as value FALLS)           (flag)
 *   unit      appended after the resolved value (e.g. "%")     (optional)
 *   label     uppercase caption above the readout             (optional)
 *   duration  scramble length in ms   (default 420) (range 0..2000 step 50)
 *
 * Bands apply only when `value` parses as a number; non-numeric values render
 * nominal. Nominal text is foreground (monochrome); warning/critical tint it. Banding uses the shared bandOf() helper (bands.ts), so warn/crit are
 * inclusive-from and `invert` works identically to the other instruments.
 */
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, num, type Band, motionOff, upgradeProps, writeValue, emitBand } from "./bands";
import { setStatusA11y } from "./a11y";
import { replaceTextWithUnit } from "./render";
import { formatNumber, FORMAT_ATTRS, NO_DATA } from "./format";
import { elementBase } from "./base";

export class TalosReadout extends elementBase() {
  static get observedAttributes(): string[] {
    return ["value", "warn", "crit", "invert", "unit", "label", "duration", ...FORMAT_ATTRS, ...STATE_ATTRS, "static"];
  }

  private root: ShadowRoot;
  private out!: HTMLElement;
  private caption!: HTMLElement;

  private frame = 0;
  private scrambleStart = 0;
  private toText = "";
  private lastValue: string | null = null;
  /** performance.now() of the previous value change; -Infinity before any. */
  private lastChangeAt = -Infinity;

  // Glyph pool: box-drawing + symbols read as "machine decoding", on-brand for a
  // console. No letters/digits that could be misread as a real partial value.
  private static readonly GLYPHS =
    "!<>-_\\/[]{}=+*^?#░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌";

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_c: var(--talos-foreground, #e7e9ec);

          display: inline-flex;
          flex-direction: column;
          gap: 0.25rem;
          font-family: var(--talos-font-display, system-ui);
        }
        .caption {
          font-size: calc(0.6rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        .out {
          font-variant-numeric: tabular-nums;
          font-weight: 300;
          letter-spacing: 0.04em;
          line-height: 1;
          color: var(--_c);
          /* tabular-nums + this keep width stable so the scramble doesn't reflow */
          white-space: pre;
        }
        .unit {
          font-size: 0.5em;
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          margin-left: 0.15em;
        }
        ${BAND_CUE_CSS}
      </style>
      <div class="caption" part="caption"></div>
      <div class="out" part="readout"></div>
    `;
    this.out = this.root.querySelector(".out")!;
    this.caption = this.root.querySelector(".caption")!;
  }

  private observer?: MutationObserver;

  /** The displayed value (string or number); mirrors the `value` attribute. */
  get value(): string | null {
    return this.getAttribute("value");
  }
  set value(v: string | number | null) {
    writeValue(this, v);
  }

  connectedCallback(): void {
    upgradeProps(this, ["value"]);
    this.lastValue = this.displayText();
    this.toText = this.lastValue;
    this.paint(this.toText);
    this.renderCaption();
    this.renderBand();
    // Reactivity is driven by a filtered MutationObserver (not
    // attributeChangedCallback): render writes role/aria-* back onto the host,
    // and the observer's attributeFilter excludes those, so one mechanism
    // handles inputs without looping on its own writes.
    this.observer = new MutationObserver(() => this.onAttrs());
    this.observer.observe(this, {
      attributeFilter: TalosReadout.observedAttributes,
    });
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    releaseState(this);
  }

  private onAttrs(): void {
    const next = this.displayText();
    const changed = next !== this.lastValue;
    this.toText = next;
    this.lastValue = next;
    this.renderCaption();
    this.renderBand();
    if (!changed) {
      this.paint(this.toText); // unit may have changed; stable value, no motion
      return;
    }
    const now = performance.now();
    const sincePrev = now - this.lastChangeAt;
    this.lastChangeAt = now;
    // Reduced motion: show the value, skip the scramble. A change sooner than a
    // scramble lasts: a scramble would never finish before the next one, so
    // the real value would never show; paint it directly instead.
    if (motionOff(this) || sincePrev < Math.max(0, num(this, "duration", 420))) {
      cancelAnimationFrame(this.frame);
      this.paint(this.toText);
      return;
    }
    this.startScramble();
  }

  /** The text to show: the value as given, or, when `format` or `precision`
   *  is set and the value is numeric, the value through the shared formatter. */
  private displayText(): string {
    const raw = this.getAttribute("value");
    if (raw === null || raw.trim() === "") return NO_DATA;
    if (!this.hasAttribute("format") && !this.hasAttribute("precision")) return raw;
    const n = raw.trim() === "" ? NaN : Number(raw);
    return Number.isFinite(n) ? formatNumber(this, n) : raw;
  }

  /** The band of a numeric value with warn/crit set; null when unbanded. */
  private band(): Band | null {
    const n = num(this, "value", NaN);
    if (!Number.isFinite(n) || !(this.hasAttribute("warn") || this.hasAttribute("crit"))) return null;
    return bandOf(this, n);
  }

  /** Band tint via the shared bandOf() helper (bands.ts), so threshold + invert
   *  semantics match gauge/meter. Nominal and unbanded text stays foreground
   *  (DESIGN.md: monochrome, accent rare); only warning/critical tint it. */
  private renderBand(): void {
    const band = this.band();
    emitBand(this, band, num(this, "value", NaN));
    const v =
      band && band !== "nominal" ? `var(${bandColorVar(band)})` : "var(--talos-foreground, #e7e9ec)";
    this.style.setProperty("--_c", v);
  }

  private renderCaption(): void {
    syncState(this, this.root, {
      hasData: (this.getAttribute("value") ?? "").trim() !== "",
      rerender: () => this.renderCaption(),
    });
    this.caption.textContent = this.getAttribute("label") ?? "";
    // a11y: expose the true value with its unit and band, never a scrambled frame.
    const unit = this.getAttribute("unit");
    const band = this.band();
    setStatusA11y(this, {
      label: this.getAttribute("label"),
      summary:
        this.toText === NO_DATA
          ? "no data"
          : `${this.toText}${unit ? ` ${unit}` : ""}${band ? `, ${band}` : ""}`,
    });
  }

  private startScramble(): void {
    cancelAnimationFrame(this.frame);
    const dur = Math.max(0, num(this, "duration", 420));
    // performance.now via rAF timestamp (Date.now would be equivalent but the
    // timestamp is already handed to us). Capture origin on first tick.
    this.scrambleStart = 0;
    const loop = (ts: number): void => {
      if (this.scrambleStart === 0) this.scrambleStart = ts;
      const p = dur === 0 ? 1 : Math.min((ts - this.scrambleStart) / dur, 1);
      this.paint(this.frameText(p));
      if (p < 1) {
        this.frame = requestAnimationFrame(loop);
      } else {
        this.paint(this.toText); // settle exactly on the value
      }
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Progressive left-to-right resolve: characters before the progress index are
   *  the real value; the rest are random glyphs. Same shape as the reference. */
  private frameText(p: number): string {
    const to = this.toText;
    const resolved = Math.floor(p * to.length);
    let s = "";
    for (let i = 0; i < to.length; i++) {
      const ch = to[i];
      if (i < resolved || ch === " ") {
        s += ch;
      } else {
        const g = TalosReadout.GLYPHS;
        s += g[(Math.floor(p * 9973) + i * 7) % g.length]; // deterministic-ish, no Math.random dependence
      }
    }
    return s;
  }

  private paint(text: string): void {
    const unit = this.getAttribute("unit") ?? "";
    replaceTextWithUnit(this.out, text, unit);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-readout": TalosReadout;
  }
}
