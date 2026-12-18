/**
 * <talos-horizon> — many trends in little space (a horizon chart). Each series
 * is one short row; its area is cut into `bands` equal slices of the value
 * range and the slices are folded on top of each other, so a row a fifth the
 * height of a line chart keeps the full resolution. Darker means higher: each
 * folded slice adds a layer of ink.
 *
 *   - FOLDS    one shared scale for every row (the largest |value|, each fold rounded up to two digits, or `max`),
 *              named in `part="scale"`, so equal ink is an equal value across rows.
 *   - SIGN     values below 0 fold down from the row's top edge in a hatched
 *              fill; above 0 rises from the bottom solid. Position and pattern
 *              carry the sign, never colour alone.
 *   - GAPS     a missing reading is a gap in its row, never folded as 0.
 *   - READING  hover, or focus the plot and use the arrows (one x),
 *              PageUp/PageDown (ten), Home/End: one line through every row and
 *              each row's value, announced through the listbox option.
 *
 * Attributes:
 *   bands          folds per sign                               (default 3) (range 1..6 step 1)
 *   max            the value one full stack of folds reaches
 *                  (default auto) (range 1..1000 step 1)
 *   row-height     px per row                (default 24) (range 12..96 step 2)
 *   x-type         {"number" | "time"} x as numbers, or as epoch ms or dates
 *                  (default number)
 *   width          viewBox width in px     (default 480) (range 120..1200 step 20)
 *   label          caption
 *   unit           appended to values
 *
 * Properties: `.series` (ChartSeriesInput[], one row each), `.x` (shared x).
 * Events: `talos:hover` {index, x, values} when the reading line moves.
 */
import { num, upgradeProps } from "./bands";
import {
  extentX, lastReading, normalizeSeries, type ChartPoint, type ChartSeries, type ChartSeriesInput,
} from "./chart-series";
import { patternDefs } from "./chart-marks";
import { formatX, linearScale, timeTicks, niceTicks, type XType } from "./chart-scale";
import { areaPath } from "./chart-paths";
import { nearestIndex, pointAt, readingAt, stepIndex, xValues } from "./chart-reading";
import { CHART_CSS, renderTicks, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, NO_DATA } from "./format";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on `bands`. */
export const MAX_BANDS = 6;
const P = "hz";

/**
 * One fold of a series: the part of each reading between `k·step` and
 * `(k+1)·step` above 0 (or below 0 for `sign` -1), shifted down to 0..step.
 * A gap stays a gap; a reading that does not reach the fold is 0 in it.
 */
export function fold(points: readonly ChartPoint[], k: number, step: number, sign: 1 | -1): ChartPoint[] {
  return points.map((p) => ({
    x: p.x,
    y: p.y === null ? null : Math.min(step, Math.max(0, sign * p.y - k * step)),
  }));
}

export class TalosHorizon extends elementBase() {
  static get observedAttributes(): string[] {
    return ["bands", "max", "row-height", "x-type", "width", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"axis" | "rows" | "reading", SVGGElement>;
  private els: Record<"caption" | "scale" | "values", HTMLElement>;
  private _series: ChartSeriesInput[] | null = null;
  private _x: ArrayLike<unknown> | undefined;
  private readIdx = -1;
  private view: { xs: number[]; series: ChartSeries[]; sx: ReturnType<typeof linearScale>; type: XType; span: number } | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: flex; flex-direction: column; gap: 0.4rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        ${CHART_CSS}
        [part~="scale"] { font-size: calc(0.62rem * var(--talos-type-scale, 1)); color: var(--_muted); letter-spacing: 0.06em; }
        .fold { stroke: none; fill: currentColor; }
        .fold.neg { fill: url(#${P}-hatched); }
        .row-value { fill: var(--_fg); font-size: 9px; font-variant-numeric: tabular-nums; text-anchor: start; }
        .row-sep { stroke: var(--_grid); stroke-width: 1; }
      </style>
      <div class="head"><span part="caption"></span><span part="scale"></span></div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <defs>${patternDefs(P)}</defs>
          <g class="axis" part="axis"></g>
          <g class="rows" part="rows"></g>
          <g class="reading" part="reading-line"></g>
        </svg>
        <div class="sr" role="option" aria-selected="true"></div>
      </div>
      <div part="values" aria-hidden="true"></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.svg = q("svg");
    this.plot = q(".plot");
    this.option = q(".sr");
    this.g = { axis: q(".axis"), rows: q(".rows"), reading: q(".reading") };
    this.els = { caption: q("[part~='caption']"), scale: q("[part~='scale']"), values: q("[part~='values']") };
  }

  /** One row per series. */
  get series(): ChartSeriesInput[] | null {
    return this._series;
  }
  set series(v: ChartSeriesInput[] | null) {
    this._series = v;
    this.readIdx = -1;
    this.render();
  }

  /** Shared x for `values` series. */
  get x(): ArrayLike<unknown> | undefined {
    return this._x;
  }
  set x(v: ArrayLike<unknown> | undefined) {
    this._x = v;
    this.render();
  }

  connectedCallback(): void {
    upgradeProps(this, ["series", "x"]);
    this.plot.addEventListener("keydown", this.onKey);
    this.plot.addEventListener("blur", this.onBlur);
    this.svg.addEventListener("pointermove", this.onPointerMove);
    this.svg.addEventListener("pointerleave", this.onPointerLeave);
    this.render();
  }

  disconnectedCallback(): void {
    this.plot.removeEventListener("keydown", this.onKey);
    this.plot.removeEventListener("blur", this.onBlur);
    this.svg.removeEventListener("pointermove", this.onPointerMove);
    this.svg.removeEventListener("pointerleave", this.onPointerLeave);
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  private setReading(i: number): void {
    if (i === this.readIdx) return;
    this.readIdx = i;
    this.render();
    const v = this.view;
    if (v && i >= 0 && i < v.xs.length) {
      this.dispatchEvent(new CustomEvent("talos:hover", {
        detail: { index: i, x: v.xs[i], values: readingAt(v.series, v.xs[i]) }, bubbles: true, composed: true,
      }));
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    const next = e.key === "Escape" ? -1 : stepIndex(e.key, this.readIdx, this.view?.xs.length ?? 0);
    if (next === null) return;
    e.preventDefault();
    this.setReading(next);
  };

  private onBlur = (): void => this.setReading(-1);

  private onPointerMove = (e: PointerEvent): void => {
    const p = svgPoint(this.svg, e);
    const v = this.view;
    if (p && v) this.setReading(nearestIndex(v.xs, v.sx.invert(p.x)));
  };

  private onPointerLeave = (): void => {
    if (this.root.activeElement !== this.plot) this.setReading(-1);
  };

  private render(): void {
    const W = Math.max(160, num(this, "width", 480));
    const type: XType = this.getAttribute("x-type") === "time" ? "time" : "number";
    const series = normalizeSeries(this._series ?? [], { x: this._x });
    const hasData = series.some((s) => s.points.some((p) => p.y !== null));
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    const bands = Math.round(Math.min(MAX_BANDS, Math.max(1, num(this, "bands", 3))));
    const rowH = Math.max(8, num(this, "row-height", 24));
    const L = 96, R = 56, T = 4, B = 22;
    const H = T + series.length * rowH + B;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);

    let peak = 0;
    for (const s of series) for (const p of s.points) if (p.y !== null) peak = Math.max(peak, Math.abs(p.y));
    const raw = (peak || 1) / bands;
    const mag = 10 ** (Math.floor(Math.log10(raw)) - 1);
    const top = num(this, "max", Math.ceil(raw / mag - 1e-9) * mag * bands);
    const step = top / bands;
    const unit = this.getAttribute("unit");
    const u = (n: number) => `${formatNumber(this, n)}${unit ? ` ${unit}` : ""}`;
    this.els.scale.textContent = hasData ? `${bands} folds of ${u(step)}, full ink ${u(top)}` : "";

    const ext = extentX(series) ?? [0, 1];
    const xDomain: [number, number] = ext[0] === ext[1] ? [ext[0], ext[0] + 1] : ext;
    const sx = linearScale(xDomain, [L, W - R]);
    const span = xDomain[1] - xDomain[0];
    const count = Math.max(2, Math.floor((W - L - R) / 80));
    const xt = type === "time" ? timeTicks(xDomain[0], xDomain[1], count) : niceTicks(xDomain[0], xDomain[1], count);
    renderTicks(this.g.axis, xt.map((v) => ({ value: v, pos: sx(v), text: formatX(this, v, type, span) })), "bottom", H - B);

    const xs = xValues(series);
    if (this.readIdx >= xs.length) this.readIdx = -1;
    const at = this.readIdx >= 0 ? xs[this.readIdx] : null;
    const opacity = (k: number) => coord((k + 1) / bands, 2);

    this.g.rows.replaceChildren(
      ...series.map((s, i) => {
        const y0 = T + i * rowH;
        const grp = svgEl("g", { class: "series row", "data-id": s.id });
        const up = linearScale([0, step], [y0 + rowH, y0]);
        const down = linearScale([0, step], [y0, y0 + rowH]);
        for (let k = 0; k < bands; k++) {
          const pos = areaPath(fold(s.points, k, step, 1).map((p) => ({ x: p.x, y0: 0, y1: p.y })), sx, up);
          if (pos) grp.appendChild(svgEl("path", { class: "fold pos", d: pos, "fill-opacity": opacity(k) }));
          const neg = areaPath(fold(s.points, k, step, -1).map((p) => ({ x: p.x, y0: 0, y1: p.y })), sx, down);
          if (neg && s.points.some((p) => p.y !== null && p.y < -k * step)) {
            grp.appendChild(svgEl("path", { class: "fold neg", d: neg, "fill-opacity": opacity(k) }));
          }
        }
        grp.appendChild(svgEl("line", { class: "row-sep", x1: coord(L), x2: coord(W - R), y1: coord(y0 + rowH, 1), y2: coord(y0 + rowH, 1) }));
        const name = svgEl("text", { class: "row-label", x: coord(L - 8), y: coord(y0 + rowH / 2 + 3, 1), "text-anchor": "end" });
        name.textContent = s.label;
        const reading = at === null ? lastReading(s.points)?.y ?? null : pointAt(s.points, at)?.y ?? null;
        const val = svgEl("text", { class: "row-value", x: coord(W - R + 6), y: coord(y0 + rowH / 2 + 3, 1) });
        val.textContent = reading === null ? NO_DATA : `${reading < 0 ? "▼ " : ""}${formatNumber(this, reading)}`;
        grp.append(name, val);
        return grp;
      }),
    );

    this.view = { xs, series, sx, type, span };
    this.g.reading.replaceChildren();
    if (at === null) {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
    } else {
      const px = coord(sx(at), 1);
      this.g.reading.appendChild(svgEl("line", { class: "reading-line", x1: px, x2: px, y1: coord(T), y2: coord(H - B) }));
      const text = `${formatX(this, at, type, span)}: ${readingAt(series, at).map((r) => `${r.label} ${r.y === null ? NO_DATA : u(r.y)}`).join(", ")}`;
      this.els.values.textContent = text;
      setActiveOption(this.plot, this.option, `reading-${this.readIdx}`, text);
    }

    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    this.plot.setAttribute("aria-label", hasData
      ? `${head}${series.length} rows folded in ${bands} bands of ${u(step)}, ${formatX(this, xDomain[0], type, span)} to ${formatX(this, xDomain[1], type, span)}${stateNote(this)}`
      : `${head}no data${stateNote(this)}`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-horizon": TalosHorizon;
  }
}
