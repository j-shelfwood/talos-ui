import { STATE_ATTRS, syncState, releaseState, bandShown } from "./state";
import { formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, bandColorVar, bandCue, bandOf, num, upgradeProps, type Band } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import {
  CHART_HOST_CSS, KEY_CSS, MOTION_ATTRS, SERIES_CSS, chartItems, finite, hasReading, motionCss, renderKey,
  sectorPath, seriesClass, seriesDefs, seriesFill, syncMotion, shareText } from "./chart";

/** Upper bound on rings: past a dozen the rings are thinner than a stroke. */
export const MAX_RINGS = 12;

/**
 * <talos-rings> — values as concentric rings, outermost first: a radial bar
 * chart, or with a `goal` per item, progress rings against goals. Each ring's
 * arc runs clockwise from 12 o'clock for value / goal (or value / max) of a
 * full turn; past its goal the ring closes and the key states the true
 * percentage. Rings are told apart by position, series fill and the key
 * (label, value, goal, percent), never by hue alone; a ring whose value
 * crosses warn/crit takes the band colour and its key row leads with ▲ / ■.
 *
 *   - ITEMS   `.items` (imperative) — `[{ label, value, goal? }]`, at most
 *             MAX_RINGS. A missing value draws an empty track and reads `—`.
 *
 * Attributes:
 *   max          full turn for items without a goal
 *                (default 100) (range 1..1000 step 1)
 *   warn / crit  band thresholds on each ring's value  (range 0..max step 1)
 *   invert       low = bad                            (flag)
 *   label        caption above the rings              (optional)
 *   unit         appended to each value               (optional)
 *   static       arcs jump to new lengths, no tween   (flag)
 *   duration     tween in ms   (default --talos-dur-mid) (range 0..2000 step 50)
 */
export class TalosRings extends elementBase() {
  static get observedAttributes(): string[] {
    return ["max", "warn", "crit", "invert", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private svg: SVGSVGElement;
  private gRings: SVGGElement;
  private key: HTMLElement;
  private _items: ArrayLike<unknown> = [];

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          ${CHART_HOST_CSS}
          display: inline-flex;
          flex-direction: column;
          gap: 0.6rem;
          width: var(--talos-rings-size, 10rem);
        }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
        }
        [part~="caption"]:empty { display: none; }
        svg { display: block; width: 100%; height: auto; color: var(--_ink); }
        .track { fill: var(--_edge); }
        .arc { stroke: var(--_bg); stroke-width: 0.5; }
        ${SERIES_CSS}
        ${KEY_CSS}
        ${motionCss(".arc", ["d", "fill"])}
      </style>
      <div part="caption"></div>
      <svg viewBox="0 0 100 100" part="svg">${seriesDefs()}<g class="rings"></g></svg>
      <ul part="key"></ul>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.svg = this.root.querySelector("svg")!;
    this.gRings = this.root.querySelector(".rings")!;
    this.key = this.root.querySelector('[part~="key"]')!;
  }

  /** The rings, outermost first: `[{ label, value, goal? }]`. */
  set items(v: ArrayLike<unknown>) {
    this._items = v;
    this.render();
  }
  get items(): ArrayLike<unknown> {
    return this._items;
  }

  connectedCallback(): void {
    upgradeProps(this, ["items"]);
    this.render();
  }
  disconnectedCallback(): void {
    releaseState(this);
  }
  attributeChangedCallback(): void {
    this.render();
  }

  private valueText(v: number): string {
    const text = formatNumber(this, v);
    const unit = this.getAttribute("unit");
    return Number.isFinite(v) && unit ? `${text} ${unit}` : text;
  }

  private render(): void {
    const items = chartItems(this._items, MAX_RINGS);
    const state = syncState(this, this.root, { hasData: hasReading(items), rerender: () => this.render() });
    syncMotion(this, this.svg);
    const showBand = bandShown(state);
    const max = num(this, "max", 100);

    const n = Math.max(1, items.length);
    const gap = 1.5;
    const width = Math.min(10, (40 - gap * (n - 1)) / n);
    const rows = items.map((it, i) => {
      const g = finite(it.src.goal);
      const goal = Number.isFinite(g) && g > 0 ? g : max > 0 ? max : NaN;
      const has = Number.isFinite(it.value);
      const progress = has && Number.isFinite(goal) ? it.value / goal : NaN;
      const band: Band | null = has && showBand ? bandOf(this, it.value) : null;
      const r1 = 48 - i * (width + gap);
      return { it, i, goal, hasGoal: Number.isFinite(g) && g > 0, progress, band, r1, r0: r1 - width };
    });

    // Reuse the track + arc pair per ring, so an arc's length tweens between renders.
    while (this.gRings.children.length > rows.length * 2) this.gRings.lastElementChild!.remove();
    while (this.gRings.children.length < rows.length * 2) {
      const track = document.createElementNS("http://www.w3.org/2000/svg", "path");
      track.setAttribute("class", "track");
      const arc = document.createElementNS("http://www.w3.org/2000/svg", "path");
      arc.setAttribute("class", "arc");
      arc.setAttribute("part", "ring");
      this.gRings.append(track, arc);
    }
    for (const r of rows) {
      const track = this.gRings.children[r.i * 2];
      const arc = this.gRings.children[r.i * 2 + 1] as SVGPathElement;
      track.setAttribute("d", sectorPath(50, 50, r.r0, r.r1, 0, 1));
      arc.dataset.index = String(r.i);
      const turn = Number.isFinite(r.progress) ? Math.max(0, Math.min(1, r.progress)) : 0;
      arc.setAttribute("d", sectorPath(50, 50, r.r0, r.r1, 0, turn));
      arc.setAttribute("fill", r.band && r.band !== "nominal" ? `var(${bandColorVar(r.band)})` : seriesFill(r.i));
      if (r.band) arc.setAttribute("data-band", r.band);
      else arc.removeAttribute("data-band");
      arc.toggleAttribute("data-over", r.progress > 1);
    }

    const ringText = (r: (typeof rows)[number]) =>
      Number.isFinite(r.it.value)
        ? `${this.valueText(r.it.value)}${r.hasGoal ? ` of ${this.valueText(r.goal)}` : ""} (${shareText(this, r.progress)})`
        : this.valueText(NaN);
    renderKey(
      this.key,
      rows.map((r) => ({ swatch: seriesClass(r.i), label: `${bandCue(r.band)}${r.it.label}`, text: ringText(r) })),
    );

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const parts = rows.map((r) => `${r.it.label} ${ringText(r)}${r.band && r.band !== "nominal" ? ` ${r.band}` : ""}`);
    setImageA11y(this, { label, summary: items.length ? `${items.length} rings: ${parts.join(", ")}` : "no data" });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-rings": TalosRings;
  }
}
