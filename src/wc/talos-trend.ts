/**
 * <talos-trend> — a live trend line / sparkline. The clearest demonstration of
 * "motion is telemetry, not transition" (PHILOSOPHY.md, principle 3): the line
 * is a moving window over a value stream, so its *shape and slope are the rate*.
 * Push a value and the window scrolls; the motion is the data advancing, not a
 * decorative transition.
 *
 * Form encodes function:
 *   - SHAPE   the polyline is the recent history; slope = rate of change.
 *   - COLOUR  the line/fill colour is the current band (nominal/warn/crit),
 *             same threshold logic as <talos-gauge> — colour IS the state.
 *   - LIVE    push(v) or setAttribute("value", v) appends a sample; read it
 *             twice while a system runs and the curve differs.
 *
 * Honest motion: the *information* — last value, recent shape, band colour — is
 * fully present in any static frame. There is no entrance animation to lose; the
 * curve simply reflects the buffer. (Nothing to gate for reduced-motion beyond
 * not auto-advancing on our own — we only move when the consumer pushes data.)
 *
 * Attributes:
 *   data           initial series, comma/space separated    (declarative seed)
 *   value          push this as the newest sample when it changes (reactive)
 *   cap            max samples kept in the window, 2..MAX_CAP
 *                  (default 48) (range 2..256 step 1)
 *   points         deprecated alias of `cap` (warns once); in <talos-spark>
 *                  `points` is the data series, so `cap` is the shared name
 *   min / max      {number | "auto"} vertical domain; auto tracks the buffer
 *                  (default auto) (range -1000..1000 step 1)
 *   warn / crit    band thresholds on the CURRENT value     (optional)
 *   invert         low = bad (band trips as value FALLS)    (flag)
 *   width / height px              (default 220 / 60) (range 40..800 step 10)
 *   fill           if present, fills under the curve
 *   label          caption (optional)
 *   unit           appended to the inline readout (optional)
 *
 * Imperative API: el.push(value) — preferred for streams.
 *
 * Banding on the current value uses the shared bandOf() helper (bands.ts) —
 * same threshold + invert semantics as gauge/meter.
 */
import { renamedAttr } from "./attrs";
import { setImageA11y } from "./a11y";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, FORMAT_ATTRS, NO_DATA } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, num, type Band, upgradeProps, writeValue, readValue, emitBand } from "./bands";
import { parseNumberList } from "./parse";
import { replaceTextWithUnit } from "./render";
import { elementBase } from "./base";

/** Upper bound on `cap`: one path vertex per retained sample. */
export const MAX_CAP = 4096;

export class TalosTrend extends elementBase() {
  static get observedAttributes() {
    return ["data", "value", "cap", "points", "min", "max", "warn", "crit", "invert", "width", "height", "fill", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private line!: SVGPolylineElement;
  private area!: SVGPolygonElement;
  private dot!: SVGCircleElement;
  private readout!: HTMLElement;
  private caption!: HTMLElement;

  private buf: number[] = [];
  private frame = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_grid: var(--talos-edge-subtle, hsl(0 0% 100% / 0.08));
          --_c: var(--_nominal);

          display: inline-flex;
          flex-direction: column;
          gap: 0.3rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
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
          font-size: 0.6em;
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          margin-left: 0.1em;
        }
        /* The SVG fills its host (width:100%) and stretches its fixed numeric
           viewBox to fit (preserveAspectRatio=none) — so a trend in a wide cell
           draws across the whole cell, not a fixed 220px. The line keeps
           non-scaling-stroke so the horizontal stretch never thickens it. */
        svg { display: block; width: 100%; overflow: visible; }
        .baseline { stroke: var(--_grid); stroke-width: 1; }
        /* Band colour snaps (state must not lag the data). */
        .area {
          fill: var(--_c);
          opacity: 0.12;
        }
        .line {
          fill: none;
          stroke: var(--_c);
          stroke-width: 1.5;
          stroke-linejoin: round;
          stroke-linecap: round;
          vector-effect: non-scaling-stroke;
        }
        .dot { fill: var(--_c); }
        ${BAND_CUE_CSS}
      </style>
      <div class="head">
        <span class="caption" part="caption"></span>
        <span class="readout" part="readout"></span>
      </div>
      <svg part="svg">
        <line class="baseline" part="baseline"></line>
        <polygon class="area" part="area"></polygon>
        <polyline class="line" part="line"></polyline>
        <circle class="dot" part="dot" r="2.5"></circle>
      </svg>
    `;
    this.line = this.root.querySelector(".line")!;
    this.area = this.root.querySelector(".area")!;
    this.dot = this.root.querySelector(".dot")!;
    this.readout = this.root.querySelector(".readout")!;
    this.caption = this.root.querySelector(".caption")!;
  }

  private observer?: MutationObserver;
  private lastValueAttr: string | null = null;

  /** The window size: `cap`, else the deprecated `points` alias. */
  private cap(): number {
    const v = parseFloat(renamedAttr(this, "cap", "points") ?? "");
    return Math.min(MAX_CAP, Math.max(2, Number.isFinite(v) ? Math.round(v) : 48));
  }

  private capBuffer(): void {
    const cap = this.cap();
    if (this.buf.length > cap) this.buf = this.buf.slice(-cap);
  }

  private resetBufferFromData(): void {
    this.lastValueAttr = this.getAttribute("value");
    if (this.hasAttribute("data")) {
      this.buf = parseNumberList(this.getAttribute("data"));
      this.capBuffer();
      return;
    }
    if (this.lastValueAttr !== null) {
      this.buf = [num(this, "value", 0)];
      return;
    }
    this.buf = [];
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
    // Declarative seed: `data="40 52 48 …"` fills the window so a static trend
    // draws a real curve (a lone `value` would render a single dot). Mirrors
    // <talos-spark>'s `data=` series. push()/value still drive live updates.
    if (this.hasAttribute("data") && this.buf.length === 0) {
      this.resetBufferFromData();
    } else if (this.hasAttribute("value") && this.buf.length === 0) {
      this.buf.push(num(this, "value", 0));
      this.lastValueAttr = this.getAttribute("value");
    }
    this.render();
    // Reactivity is driven by a filtered MutationObserver (not
    // attributeChangedCallback): render writes role/aria-* back onto the host,
    // and the observer's attributeFilter excludes those, so one mechanism
    // handles inputs without looping on its own writes.
    // (Streams should prefer the imperative push(); the attr path is a
    // convenience for declarative one-value updates.)
    this.observer = new MutationObserver((records) => {
      const changed = new Set(records.map((r) => r.attributeName));
      if (changed.has("data")) this.resetBufferFromData();
      if (changed.has("cap") || changed.has("points")) this.capBuffer();
      const valueChanged = changed.has("value");
      if (valueChanged) {
        const v = this.getAttribute("value");
        if (v !== this.lastValueAttr) {
          this.lastValueAttr = v;
          this.push(num(this, "value", 0));
        }
      } else {
        this.scheduleRender();
      }
    });
    // attributeFilter REQUIRED — render() writes role/aria-* on the host; an
    // unfiltered observer would loop on its own write-backs.
    this.observer.observe(this, {
      attributeFilter: TalosTrend.observedAttributes,
    });
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    releaseState(this);
  }

  /** Append a sample and scroll the window. Preferred entry for streams. */
  push(value: number): void {
    if (!Number.isFinite(value)) return;
    const cap = this.cap();
    this.buf.push(value);
    while (this.buf.length > cap) this.buf.shift();
    // Render synchronously. A one-shot requestAnimationFrame coalesce
    // (cancel + reschedule) was getting starved under the stream cadence and
    // never painted — the same failure that broke the gauge tween. A trend has
    // no value to ease, so a direct render per sample is correct and cheap.
    this.render();
  }

  private scheduleRender(): void {
    this.render();
  }

  private band(value: number): Band {
    return bandOf(this, value);
  }

  private render(): void {
    const w = num(this, "width", 220);
    const h = num(this, "height", 60);
    const pad = 3;

    const svg = this.root.querySelector("svg")!;
    // No fixed `width` attr — CSS width:100% governs the rendered size; the
    // numeric viewBox is the coordinate space and stretches to fill.
    svg.setAttribute("height", coord(h));
    svg.setAttribute("viewBox", `0 0 ${coord(w)} ${coord(h)}`);
    svg.setAttribute("preserveAspectRatio", "none");

    const base = this.root.querySelector(".baseline")!;
    base.setAttribute("x1", "0");
    base.setAttribute("y1", coord(h - pad));
    base.setAttribute("x2", coord(w));
    base.setAttribute("y2", coord(h - pad));

    const data = this.buf;
    const current = data.length ? data[data.length - 1] : num(this, "value", NaN);
    const hasData = Number.isFinite(current);
    syncState(this, this.root, { hasData, rerender: () => this.render() });

    // Vertical domain: explicit min/max, else auto-fit the buffer with headroom.
    const lo = num(this, "min", Math.min(...data, hasData ? current : 0));
    let hi = num(this, "max", Math.max(...data, hasData ? current : 0));
    if (hi - lo < 1e-6) hi = lo + 1;

    const band = hasData ? this.band(current) : "nominal";
    emitBand(this, hasData ? band : null, current);
    const bandVar =
      bandColorVar(band);
    this.style.setProperty("--_c", `var(${bandVar})`);

    // Map buffer to points across the width; newest at the right edge.
    const n = data.length;
    const toXY = (i: number, v: number): [number, number] => {
      const x = n <= 1 ? w : (i / (n - 1)) * (w - pad * 2) + pad;
      const t = (v - lo) / (hi - lo);
      const y = h - pad - t * (h - pad * 2);
      return [x, y];
    };

    // No samples, no end dot: a dot left at the last position would claim a
    // current value the buffer no longer holds.
    this.dot.style.display = n === 0 ? "none" : "";
    if (n === 0) {
      this.line.setAttribute("points", "");
      this.area.setAttribute("points", "");
    } else {
      const pts = data.map((v, i) => toXY(i, v));
      const lineStr = pts.map(([x, y]) => `${coord(x, 1)},${coord(y, 1)}`).join(" ");
      this.line.setAttribute("points", lineStr);

      if (this.hasAttribute("fill")) {
        const [x0] = pts[0];
        const [xn] = pts[pts.length - 1];
        this.area.setAttribute(
          "points",
          `${coord(x0, 1)},${coord(h - pad, 1)} ${lineStr} ${coord(xn, 1)},${coord(h - pad, 1)}`,
        );
      } else {
        this.area.setAttribute("points", "");
      }

      const [dx, dy] = pts[pts.length - 1];
      this.dot.setAttribute("cx", coord(dx, 1));
      this.dot.setAttribute("cy", coord(dy, 1));
    }

    const unit = this.getAttribute("unit") ?? "";
    this.readout.style.fontSize = `${Math.max(14, h * 0.3)}px`;
    const display = hasData ? formatNumber(this, current, { precision: 0 }) : NO_DATA;
    replaceTextWithUnit(this.readout, display, unit);
    this.caption.textContent = this.getAttribute("label") ?? "";

    setImageA11y(this, {
      label: this.getAttribute("label"),
      summary: hasData ? `${display}${unit}, ${band}, trend ${this.trendWord()}` : "no data",
    });
  }

  /** A word for the recent direction, so the static a11y label carries the
   *  same information the moving line does. */
  private trendWord(): string {
    if (this.buf.length < 2) return "flat";
    const a = this.buf[this.buf.length - 2];
    const b = this.buf[this.buf.length - 1];
    if (b > a) return "rising";
    if (b < a) return "falling";
    return "flat";
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-trend": TalosTrend;
  }
}
