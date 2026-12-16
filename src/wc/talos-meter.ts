/**
 * <talos-meter> — a linear level/threshold meter. The horizontal analog of
 * <talos-gauge>: fill length is the value, fill colour is the band, and tick
 * marks sit at the warn/crit boundaries so the thresholds are visible on the
 * scale itself (form encodes function — the breakpoints are part of the
 * instrument, not hidden in config).
 *
 *   - LENGTH  filled fraction = (value - min) / (max - min).
 *   - COLOUR  band (nominal/warn/crit) drives the fill — colour IS the state.
 *   - LIVE    setAttribute("value", v) re-renders; the fill tweens to the new
 *             level (easeOutCubic), or snaps under prefers-reduced-motion. The
 *             information (level + colour + number) is complete in any frame.
 *
 * Attributes:
 *   value          current value; missing or non-numeric reads "—" (no data), (range min..max step 1)
 *                  bar empty at min, no band
 *   min / max      domain          (default 0 / 100) (range -1000..1000 step 1)
 *   warn / crit    band thresholds; also drawn as ticks (optional)
 *   label          caption above the bar                (optional)
 *   unit           appended to the readout              (optional)
 *   width          px; height tracks via --_h; ignored with `compact`, which
 *                  fills its container or --talos-meter-w
 *                  (default 200) (range 60..600 step 10)
 *   ticks          {boolean | "off"} warn/crit tick marks: on when warn/crit are
 *                  set; ticks="off" suppresses them
 *   compact        bare micro-bar, no caption/readout chrome (flag)
 *
 * A value outside [min, max] fills to the end stop, but the readout and aria
 * still state the true value and the host carries `data-range="over|under"`.
 */
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, NO_DATA, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, markRange, num, rangeState, type Band, motionOff, upgradeProps, writeValue, readValue, emitBand } from "./bands";
import { setMeterA11y } from "./a11y";
import { approach, easeFactor, FrameLoop } from "./loop";
import { replaceTextWithUnit } from "./render";
import { elementBase } from "./base";


export class TalosMeter extends elementBase() {
  static get observedAttributes() {
    return ["value", "min", "max", "warn", "crit", "invert", "label", "unit", "width", "ticks", "compact", ...FORMAT_ATTRS, ...STATE_ATTRS, "static", "duration"];
  }

  private root: ShadowRoot;
  private fill!: HTMLElement;
  private ticksEl!: HTMLElement;
  private readout!: HTMLElement;
  private caption!: HTMLElement;

  private shown = 0;
  private min = 0;
  private max = 100;
  /** Eases the fill toward the live value; stops once it arrives. */
  private ease = new FrameLoop(() => {
    this.shown = approach(this.shown, num(this, "value", this.shown), 0.5, easeFactor(this));
    this.drawFill();
    return this.shown !== num(this, "value", this.shown);
  });

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_track: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
          --_c: var(--_nominal);
          --_h: 0.5rem;

          display: inline-flex;
          flex-direction: column;
          gap: 0.35rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        /* Compact / inline variant — a bare micro-bar with no caption/readout
           chrome, sized to sit inside a dense readout row. The honest, real-
           ceiling replacement for hand-rolled mini "progress" bars. */
        :host([compact]) {
          --_h: 3px;
          gap: 0;
          width: var(--talos-meter-w, 100%);
          vertical-align: middle;
        }
        :host([compact]) .head { display: none; }
        .head {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 1rem;
        }
        .caption {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        .readout {
          font-weight: 300;
          font-variant-numeric: tabular-nums;
          line-height: 1;
          color: var(--_c);
        }
        .unit {
          font-size: 0.62em;
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          margin-left: 0.1em;
        }
        .rail {
          position: relative;
          height: var(--_h);
          background: var(--_track);
          /* a small bottom-right chamfer echoing the house geometry */
          clip-path: polygon(0 0, 100% 0, 100% 100%, 4px 100%, 0 calc(100% - 4px));
        }
        .fill {
          position: absolute;
          inset: 0;
          transform-origin: left center;
          background: var(--_c);
          /* colour snaps (state must not lag); the LENGTH tweens via rAF in JS */
        }
        .ticks {
          position: absolute;
          inset: 0;
          pointer-events: none;
        }
        .tick {
          position: absolute;
          top: -2px;
          bottom: -2px;
          width: 1px;
          background: var(--talos-foreground, #fff);
          opacity: 0.5;
        }
        ${BAND_CUE_CSS}
      </style>
      <div class="head">
        <span class="caption" part="caption"></span>
        <span class="readout" part="readout"></span>
      </div>
      <div class="rail" part="rail">
        <div class="fill" part="fill"></div>
        <div class="ticks" part="ticks"></div>
      </div>
    `;
    this.fill = this.root.querySelector(".fill")!;
    this.ticksEl = this.root.querySelector(".ticks")!;
    this.readout = this.root.querySelector(".readout")!;
    this.caption = this.root.querySelector(".caption")!;
  }

  private observer?: MutationObserver;

  /** The current reading; mirrors the `value` attribute (null = no data). */
  get value(): number | null {
    return readValue(this);
  }
  set value(v: number | null) {
    writeValue(this, v);
  }

  connectedCallback(): void {
    upgradeProps(this, ["value"]);
    this.shown = num(this, "value", num(this, "min", 0));
    this.render();
    // Reactivity is driven by a filtered MutationObserver (not
    // attributeChangedCallback). render() writes role/aria-* back onto the host,
    // and the observer's attributeFilter excludes those, so a single mechanism
    // handles inputs without looping on its own writes — the pattern the
    // animated instruments share.
    this.observer = new MutationObserver(() => this.update());
    // attributeFilter REQUIRED — render() writes role/aria-* on the host; an
    // unfiltered observer would loop on its own write-backs.
    this.observer.observe(this, {
      attributeFilter: TalosMeter.observedAttributes,
    });
  }

  disconnectedCallback(): void {
    this.ease.stop();
    this.observer?.disconnect();
    releaseState(this);
  }

  /** Render immediately from the true value (colour + readout exact at once),
   *  then ease the fill toward it (see talos-gauge). */
  private update(): void {
    if (motionOff(this)) this.shown = num(this, "value", this.shown);
    this.render();
    if (this.shown !== num(this, "value", this.shown)) this.ease.start();
  }

  private band(value: number): Band {
    return bandOf(this, value);
  }

  /** Full render on connect and attribute change, never per animation frame. */
  private render(): void {
    const min = (this.min = num(this, "min", 0));
    const max = (this.max = num(this, "max", 100));
    // `compact` fills its container (or --talos-meter-w); an inline width would
    // override that stylesheet rule, so it is only written for the full meter.
    if (this.hasAttribute("compact")) this.style.removeProperty("width");
    else this.style.width = `${num(this, "width", 200)}px`;

    // COLOUR + readout use the true value so the band never lags the data; the
    // fill LENGTH eases from `shown` (see talos-gauge for the rationale).
    // No data: park at min, unbanded; the next real value eases up from min.
    const parsed = num(this, "value", NaN);
    const value = Number.isFinite(parsed) ? parsed : null;
    if (value === null) {
      this.ease.stop();
      this.shown = min;
    }
    const band = value === null ? "nominal" : this.band(value);
    emitBand(this, value === null ? null : band, value ?? NaN);
    syncState(this, this.root, { hasData: value !== null, rerender: () => this.render() });
    const range = value === null ? null : rangeState(value, min, max);
    this.style.setProperty("--_c", `var(${bandColorVar(band)})`);
    markRange(this, range);
    this.drawFill();

    // Threshold ticks on the scale itself.
    const ticks: HTMLElement[] = [];
    if (this.getAttribute("ticks") !== "off") {
      for (const attr of ["warn", "crit"]) {
        const v = num(this, attr, NaN);
        if (!Number.isFinite(v)) continue;
        const t = max > min ? (v - min) / (max - min) : 0;
        const tick = document.createElement("div");
        tick.className = "tick";
        tick.style.left = `${coord(t * 100, 2)}%`;
        ticks.push(tick);
      }
    }
    this.ticksEl.replaceChildren(...ticks);

    const unit = this.getAttribute("unit") ?? "";
    const display = value === null ? NO_DATA : formatNumber(this, value, { precision: 0 });
    replaceTextWithUnit(this.readout, display, unit);
    this.caption.textContent = this.getAttribute("label") ?? "";

    const over = range ? `, ${range} range` : "";
    setMeterA11y(this, {
      label: this.getAttribute("label"),
      // aria-valuenow is required on role=meter: min stands in, and the
      // valuetext (what is announced) says there is no data.
      summary: value === null ? "no data" : `${display}${unit} — ${band}${over}`,
      value: value === null ? min : Math.round(value),
      min,
      max,
    });
  }

  /** Per-frame draw: only the eased fill length. */
  private drawFill(): void {
    const { min, max } = this;
    const clamped = Math.max(min, Math.min(max, this.shown));
    const frac = max > min ? (clamped - min) / (max - min) : 0;
    this.fill.style.transform = `scaleX(${frac})`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-meter": TalosMeter;
  }
}
