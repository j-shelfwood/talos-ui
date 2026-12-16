import { syncHiddenCaption } from "./render";
import { renamedAttr } from "./attrs";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandOf, num, emitBand } from "./bands";
import { setImageA11y } from "./a11y";
import { parseNumberList } from "./parse";
import { elementBase } from "./base";

/**
 * <talos-spark> — a compact inline sparkline. The small sibling of <talos-trend>:
 * a value stream rendered as a polyline where POSITION/LENGTH carry the shape and
 * slope (the most perceptually-accurate channels — Cleveland & McGill). Use it
 * inside a stat cell or a dense readout where a full trend would be too large.
 *
 *   - SHAPE   the recent series, scaled to [min,max] over the buffer width.
 *   - COLOUR  the band of the CURRENT (last) value drives the stroke — colour
 *             IS the state. Honours `invert` (low = bad) like every instrument.
 *   - LIVE    push(v) appends a sample; or set the `data` attribute to a
 *             comma/space list. A frozen frame still shows the shape (motion
 *             test) — there is no animation to lose under reduced-motion.
 *
 * Attributes:
 *   data          initial series, comma/space separated   (optional)
 *                 (`points` is a deprecated alias; warns once)
 *   label         accessible name, part="caption" (hidden) (optional)
 *   min / max     domain for the y-scale
 *                 (default 0 / 100) (range -1000..1000 step 1)
 *   warn / crit   band thresholds on the current value    (optional)
 *   invert        low = bad (flips band direction)        (optional)
 *   cap           max samples retained, 1..MAX_CAP
 *                 (default 32) (range 2..256 step 1)
 *   fill          if present, fill under the line
 *
 * Imperative API: el.push(value) — preferred for streams.
 */
/** Upper bound on `cap`: one path vertex per retained sample. */
export const MAX_CAP = 4096;

export class TalosSpark extends elementBase() {
  static get observedAttributes() {
    return ["data", "points", "cap", "min", "max", "warn", "crit", "invert", "fill", ...FORMAT_ATTRS, ...STATE_ATTRS, "label"];
  }

  /** The seed series: canonical `data=`, with `points=` as a deprecated alias (warns once). */
  private seedAttr(): string | null {
    return renamedAttr(this, "data", "points");
  }

  private root: ShadowRoot;
  private svg!: SVGSVGElement;
  private line!: SVGPolylineElement;
  private area!: SVGPolygonElement;
  private buf: number[] = [];
  private frame = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: inline-block;
          width: var(--talos-spark-w, 100%);
          height: var(--talos-spark-h, 16px);
          /* nominal band = --talos-success (the band token), matching gauge/
             meter/trend. --talos-accent is reserved for live-status, not bands. */
          ${BAND_TOKENS_CSS}
          --_stroke: var(--_nominal);
        }
        svg { display: block; width: 100%; height: 100%; overflow: visible; }
        .line { fill: none; stroke: var(--_stroke); stroke-width: 1; vector-effect: non-scaling-stroke; }
        .area { fill: var(--_stroke); opacity: 0.1; stroke: none; }
        :host([data-band="warning"]) { --_stroke: var(--_warning); }
        :host([data-band="critical"]) { --_stroke: var(--_critical); }
        ${BAND_CUE_CSS}
        /* No readout to prefix: the cue sits in a gutter at the right edge. */
        :host([data-band]) { position: relative; box-sizing: border-box; padding-inline-end: 0.9em; }
        :host([data-band])::after {
          content: var(--_cue);
          position: absolute;
          inset-inline-end: 0;
          top: 50%;
          transform: translateY(-50%);
          font-size: 0.55rem;
          line-height: 1;
          color: var(--_stroke);
        }
      </style>
      <svg part="svg" preserveAspectRatio="none">
        <polygon class="area" part="area" points=""></polygon>
        <polyline class="line" part="line" points=""></polyline>
      </svg>`;
    this.svg = this.root.querySelector("svg")!;
    this.area = this.root.querySelector(".area")!;
    this.line = this.root.querySelector(".line")!;
  }

  connectedCallback(): void {
    const attr = this.seedAttr();
    if (attr) this.buf = parseNumberList(attr);
    this.capBuffer();
    this.schedule();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    releaseState(this);
  }

  attributeChangedCallback(name: string): void {
    if (name === "data" || name === "points") {
      const attr = this.seedAttr();
      this.buf = parseNumberList(attr);
    }
    if (name === "data" || name === "points" || name === "cap") this.capBuffer();
    this.schedule();
  }

  /** Append a sample and re-render (the streaming entry point). */
  push(value: number): void {
    if (!Number.isFinite(value)) return;
    this.buf.push(value);
    this.capBuffer();
    this.schedule();
  }

  /** Keep only the newest `cap` samples (the window). */
  private capBuffer(): void {
    const cap = Math.min(MAX_CAP, Math.max(1, Math.round(num(this, "cap", 32))));
    if (this.buf.length > cap) this.buf = this.buf.slice(-cap);
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.render());
  }

  private render(): void {
    const n = this.buf.length;
    syncState(this, this.root, { hasData: n > 0, rerender: () => this.render() });
    const label = this.getAttribute("label");
    syncHiddenCaption(this.root, label);
    const min = num(this, "min", 0);
    const max = num(this, "max", 100);
    const span = max - min || 1;
    const W = 100, H = 16;

    // Text alternative for assistive tech. role/aria-label are not in
    // observedAttributes, so writing them never re-enters attributeChangedCallback.
    if (n < 2) {
      this.line.setAttribute("points", "");
      this.area.setAttribute("points", "");
      setImageA11y(this, {
        label,
        summary: n === 1 ? `Sparkline, 1 point, current ${formatNumber(this, this.buf[0])}` : "Sparkline, no data",
      });
      return;
    }

    const pts = this.buf
      .map((v, i) => {
        const x = (i / (n - 1)) * W;
        const y = H - (Math.max(0, Math.min(1, (v - min) / span))) * H;
        return `${coord(x, 1)},${coord(y, 1)}`;
      })
      .join(" ");

    this.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    this.line.setAttribute("points", pts);
    if (this.hasAttribute("fill")) {
      this.area.setAttribute("points", `0,${H} ${pts} ${W},${H}`);
    } else {
      this.area.setAttribute("points", "");
    }

    // Band of the CURRENT value — colour is the state.
    const band = bandOf(this, this.buf[n - 1]);
    emitBand(this, band, this.buf[n - 1]);

    // Live description reuses the current value + its band (computed above).
    setImageA11y(this, {
      label,
      summary: `Sparkline, ${n} points, current ${formatNumber(this, this.buf[n - 1])}, ${band}`,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-spark": TalosSpark;
  }
}
