/**
 * <talos-multiples> — a grid of small charts, one per series, on one shared
 * scale. Small multiples answer "which of these is different?": because every
 * cell uses the same y domain and the same x range, a taller line is a bigger
 * number and a later rise is a later time, read across the grid at a glance.
 * One reading line moves through every cell at once.
 *
 *   - SCALE    shared by default (min/max of all series, or the `min`/`max`
 *              attributes), named once in `part="scale"`; `scale="independent"`
 *              fits each cell to its own series and says so.
 *   - CELLS    caption, current reading (▲/■ cue in warning/critical, so the
 *              band never rests on colour alone) and the line; a gap stays a gap.
 *   - READING  focus the grid and use the arrows, PageUp/PageDown, Home/End:
 *              every cell marks the same x and the option names each value.
 *
 * Attributes:
 *   columns        cells per row        (default auto-fill) (range 1..8 step 1)
 *   scale          {"shared" | "independent"} one y domain for every cell, or one
 *                  per cell                                 (default shared)
 *   min / max      the shared y domain  (default auto, nice) (range 0..100 step 1)
 *   kind           {"line" | "area"} chart kind of each cell (default line)
 *   warn / crit    band thresholds on each cell's current reading
 *   invert         low = bad                                (flag)
 *   x-type         {"number" | "time"} x as numbers, or as epoch ms or dates (default number)
 *   height         cell chart height in px  (default 48) (range 24..200 step 4)
 *   label          caption of the whole grid
 *   unit           appended to each reading
 *
 * Properties: `.series` (ChartSeriesInput[], one cell each, at most
 * MAX_SERIES), `.x` (shared x for `values` series).
 * Events: `talos:hover` {index, x, values} when the reading line moves.
 */
import { BAND_TOKENS_CSS, bandColorVar, bandCue, bandOf, num, upgradeProps, type Band } from "./bands";
import {
  extentX, extentY, lastReading, normalizeSeries, type ChartSeries, type ChartSeriesInput,
} from "./chart-series";
import { markPath } from "./chart-marks";
import { formatX, linearScale, niceDomain, type XType } from "./chart-scale";
import { areaPath, linePath, onBaseline } from "./chart-paths";
import { pointAt, readingAt, stepIndex, xValues } from "./chart-reading";
import { CHART_CSS, setActiveOption } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, NO_DATA } from "./format";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on `columns`. */
export const MAX_COLUMNS = 12;
const W = 160;

export class TalosMultiples extends elementBase() {
  static get observedAttributes(): string[] {
    return ["columns", "scale", "min", "max", "kind", "warn", "crit", "invert", "x-type", "height", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private grid: HTMLElement;
  private scaleNote: HTMLElement;
  private caption: HTMLElement;
  private option: HTMLElement;
  private _series: ChartSeriesInput[] | null = null;
  private _x: ArrayLike<unknown> | undefined;
  private readIdx = -1;
  private view: { xs: number[]; series: ChartSeries[]; type: XType; span: number } | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          display: flex; flex-direction: column; gap: 0.5rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        ${CHART_CSS}
        .head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
        [part~="caption"], [part~="scale"], .cell-caption {
          font-size: calc(0.62rem * var(--talos-type-scale, 1)); text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em); color: var(--_muted);
        }
        [part~="caption"]:empty { display: none; }
        [part~="grid"] {
          position: relative; display: grid; gap: 0.75rem 1rem;
          grid-template-columns: var(--_cols, repeat(auto-fill, minmax(9rem, 1fr)));
          outline-offset: 3px;
        }
        [part~="grid"]:focus-visible { outline: 1px solid var(--talos-focus-ring, currentColor); }
        [part~="cell"] { display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; --_c: var(--_fg); }
        .cell-head { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; }
        .cell-caption { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cell-value { font-size: 0.85rem; font-variant-numeric: tabular-nums; color: var(--_c); white-space: nowrap; }
        .cell .series { color: var(--_c); }
        .area { fill: currentColor; fill-opacity: 0.18; }
      </style>
      <div class="head"><span part="caption"></span><span part="scale"></span></div>
      <div part="grid" role="listbox" tabindex="0"><div class="sr" role="option" aria-selected="true"></div></div>`;
    this.grid = this.root.querySelector("[part~='grid']")!;
    this.scaleNote = this.root.querySelector("[part~='scale']")!;
    this.caption = this.root.querySelector("[part~='caption']")!;
    this.option = this.root.querySelector(".sr")!;
  }

  /** One cell per series. */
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
    this.grid.addEventListener("keydown", this.onKey);
    this.grid.addEventListener("blur", this.onBlur);
    this.render();
  }

  disconnectedCallback(): void {
    this.grid.removeEventListener("keydown", this.onKey);
    this.grid.removeEventListener("blur", this.onBlur);
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  private onKey = (e: KeyboardEvent): void => {
    const v = this.view;
    if (!v) return;
    const next = e.key === "Escape" ? -1 : stepIndex(e.key, this.readIdx, v.xs.length);
    if (next === null) return;
    e.preventDefault();
    this.readIdx = next;
    this.render();
    if (next >= 0) {
      this.dispatchEvent(new CustomEvent("talos:hover", {
        detail: { index: next, x: v.xs[next], values: readingAt(v.series, v.xs[next]) }, bubbles: true, composed: true,
      }));
    }
  };

  private onBlur = (): void => {
    if (this.readIdx < 0) return;
    this.readIdx = -1;
    this.render();
  };

  private render(): void {
    const kind = this.getAttribute("kind") === "area" ? "area" : "line";
    const series = normalizeSeries(this._series ?? [], { x: this._x, kind });
    const hasData = series.some((s) => s.points.some((p) => p.y !== null));
    syncState(this, this.root, { hasData, rerender: () => this.render() });

    const cols = Math.round(num(this, "columns", NaN));
    if (Number.isFinite(cols) && cols > 0) this.grid.style.setProperty("--_cols", `repeat(${Math.min(MAX_COLUMNS, cols)}, minmax(0, 1fr))`);
    else this.grid.style.removeProperty("--_cols");

    const H = Math.max(16, num(this, "height", 48));
    const type: XType = this.getAttribute("x-type") === "time" ? "time" : "number";
    const xDomain = extentX(series) ?? [0, 1];
    const span = xDomain[1] - xDomain[0];
    const sx = linearScale(xDomain[0] === xDomain[1] ? [xDomain[0], xDomain[0] + 1] : xDomain, [2, W - 2]);
    const shared = this.getAttribute("scale") !== "independent";
    const domainOf = (ss: ChartSeries[]): [number, number] => {
      const ext = extentY(ss);
      const [lo, hi] = ext ? niceDomain(ext[0], ext[1], 3) : [0, 1];
      return [num(this, "min", lo), num(this, "max", hi)];
    };
    const sharedDomain = domainOf(series);
    const xs = xValues(series);
    if (this.readIdx >= xs.length) this.readIdx = -1;
    this.view = { xs, series, type, span };
    const at = this.readIdx >= 0 ? xs[this.readIdx] : null;

    this.scaleNote.textContent = shared
      ? `shared scale ${formatNumber(this, sharedDomain[0])} – ${formatNumber(this, sharedDomain[1])}`
      : "independent scales";
    this.caption.textContent = this.getAttribute("label") ?? "";

    const unit = this.getAttribute("unit") ?? "";
    const words: string[] = [];
    const cells = series.map((s) => {
        const sy = linearScale(shared ? sharedDomain : domainOf([s]), [H - 2, 2]);
        const reading = at === null ? lastReading(s.points)?.y ?? null : pointAt(s.points, at)?.y ?? null;
        const band: Band | null = reading === null ? null : bandOf(this, reading);
        const text = reading === null ? NO_DATA : `${formatNumber(this, reading)}${unit ? ` ${unit}` : ""}`;
        words.push(`${s.label} ${text}${band && band !== "nominal" ? ` ${band}` : ""}`);

        const cell = document.createElement("div");
        cell.className = "cell";
        cell.setAttribute("part", "cell");
        cell.dataset.id = s.id;
        if (band && band !== "nominal") cell.style.setProperty("--_c", `var(${bandColorVar(band)})`);
        const head = document.createElement("div");
        head.className = "cell-head";
        const cap = document.createElement("span");
        cap.className = "cell-caption";
        cap.textContent = s.label;
        const val = document.createElement("span");
        val.className = "cell-value";
        val.setAttribute("part", "cell-value");
        val.textContent = `${bandCue(band)}${text}`;
        head.append(cap, val);

        const svg = svgEl("svg", { viewBox: `0 0 ${W} ${coord(H)}`, preserveAspectRatio: "none", "aria-hidden": "true" });
        svg.appendChild(svgEl("line", { class: "axisline", x1: "0", x2: String(W), y1: coord(H - 1), y2: coord(H - 1) }));
        const g = svgEl("g", { class: "series" });
        if (kind === "area") {
          const base = Math.min(Math.max(0, sy.domain[0]), sy.domain[1]);
          g.appendChild(svgEl("path", { class: "area", d: areaPath(onBaseline(s.points, base), sx, sy) }));
        }
        const line = svgEl("path", { class: "line", d: linePath(s.points, sx, sy) });
        line.setAttribute("vector-effect", "non-scaling-stroke");
        g.appendChild(line);
        if (at !== null) {
          g.appendChild(svgEl("line", { class: "reading-line", x1: coord(sx(at), 1), x2: coord(sx(at), 1), y1: "0", y2: coord(H), "vector-effect": "non-scaling-stroke" }));
          if (reading !== null) g.appendChild(svgEl("path", { class: "mark", d: markPath("circle", sx(at), sy(reading), 2) }));
        }
        svg.appendChild(g);
        cell.append(head, svg);
        return cell;
      });
    this.grid.replaceChildren(...cells, this.option);

    const label = this.getAttribute("label");
    const prefix = label ? `${label}: ` : "";
    this.grid.setAttribute(
      "aria-label",
      hasData
        ? `${prefix}${series.length} charts, ${shared ? "shared scale" : "independent scales"}${stateNote(this)}`
        : `${prefix}no data${stateNote(this)}`,
    );
    if (at === null) setActiveOption(this.grid, this.option, null);
    else setActiveOption(this.grid, this.option, `reading-${this.readIdx}`, `${formatX(this, at, type, span)}: ${words.join(", ")}`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-multiples": TalosMultiples;
  }
}
