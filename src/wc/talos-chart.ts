/**
 * <talos-chart> — a multi-series time-series chart on the shared chart modules
 * (chart-series, chart-scale, chart-paths, chart-marks, chart-reading,
 * chart-stats, and chart-frame for the DOM): lines, filled or stacked areas and bars on one x axis, with
 * a second y axis for a series of another unit. Where <talos-trend> is one live
 * sparkline, this is the reading instrument: axes, a reading line that names
 * every series' exact value at one x, a legend that switches series off, a brush
 * that zooms to a range, a ghost series for the previous period, and a forecast
 * to a limit.
 *
 * Form encodes function, and colour is never the only carrier:
 *   - SERIES   each series differs by dash, point mark and fill pattern; the
 *              ink stays monochrome. Status colour appears only when the primary
 *              series (the first plain one) is in its warning or critical band,
 *              and the band also shows as ▲/■ before the readout.
 *   - GAPS     a null or non-finite reading breaks the line; nothing is drawn
 *              as 0 that was not measured as 0.
 *   - READING  hover, or focus the plot and use the arrow keys (one x),
 *              PageUp/PageDown (ten), Home/End: a line at that x and every
 *              series' value there, announced through the listbox option.
 *   - BRUSH    with `brush`, drag across the plot (or Shift+arrows, then Enter)
 *              to zoom to that x range; Escape or the reset button zooms out.
 *   - COMPARE  a series with `ghost: true` is the previous period, drawn faint
 *              under the first plain series and aligned by position; the head
 *              shows the like-for-like delta and the reading line each delta.
 *   - FORECAST with `limit` and `forecast`, a dashed projection runs from the
 *              last reading at the fitted slope to the limit, and the head names
 *              the x where it gets there.
 *   - STACKS   `stacked` piles the area series from 0; `stacked="expand"`
 *              shows each layer as its share of the x's total (an x with no
 *              total is a gap, never 0 %); `stacked="stream"` centres the pile
 *              on 0 so layers drift as a streamgraph, read by thickness. The
 *              reading line names each value and, for expand, its share.
 *              Lines and bars next to such a stack read on the right axis.
 *   - REPLAY   with `replay` (or `replay()`), the series draw in x order over
 *              `duration`; `static` or reduced motion shows the whole chart at once.
 *
 * Attributes:
 *   data           one series, comma/space separated (when `.series` is unset)
 *   kind           {"line" | "area" | "bar"} default series kind (default line)
 *   stacked        {"on" | "expand" | "stream"} stack the area series: on stacks from
 *                  0 (also the bare attribute or any other value), expand shows
 *                  shares of the whole (0-100 %), stream centres the layers (no y scale)
 *   x-type         {"number" | "time"} x as numbers, or as epoch ms or dates (default number)
 *   min / max      left y domain        (default auto, nice) (range 0..100 step 1)
 *   warn / crit    band thresholds on the primary series' current reading; drawn as rules
 *   invert         low = bad                                    (flag)
 *   limit          a ceiling (or floor) drawn as a rule
 *   forecast       project the primary series to `limit`; a number fits only the last N readings
 *   marks          {"auto" | "on" | "off"} point marks; auto: on up to 60 points per series
 *                  (default auto)
 *   legend         {"auto" | "on" | "off"} series legend; auto: on with two or more series
 *                  (default auto)
 *   brush          drag to zoom                                 (flag)
 *   replay         draw the series in time order on connect     (flag)
 *   duration       replay length in ms   (default 2400) (range 0..10000 step 100)
 *   static         no replay animation                          (flag)
 *   width / height viewBox size in px; the chart scales to its box (default 480 / 220)
 *                  (range 120..1200 step 20)
 *   label          caption
 *   unit           appended to the readout
 *
 * Properties: `.series` (ChartSeriesInput[]), `.x` (shared x for `values`
 * series), `.zoom` (read-only [from, to] or null). Methods: `zoomTo(from, to)`,
 * `resetZoom()`, `replay()`.
 * Events: `talos:hover` {index, x, values} when the reading line moves,
 * `talos:select` {id, visible} on a legend toggle, `talos:zoom` {from, to}
 * (null, null on reset), `talos:band`.
 */
import { BAND_CUE_CSS, BAND_TOKENS_CSS, bandColorVar, bandOf, emitBand, markBand, motionOff, num, type Band, upgradeProps } from "./bands";
import {
  extentX, extentY, lastReading, normalizeSeries, primarySeries, stackSeries, visible, type ChartSeries,
  type ChartSeriesInput, type SeriesKind, type StackedPoint, type StackOffset,
} from "./chart-series";
import { markFilled, markPath, patternDefs, patternFill } from "./chart-marks";
import {
  brushDomain, formatX, linearScale, niceDomain, niceTicks, timeTicks, type LinearScale, type XType,
} from "./chart-scale";
import { areaPath, linePath, minGap, onBaseline } from "./chart-paths";
import { forecastCrossing, periodDelta } from "./chart-stats";
import { nearestIndex, readingAt, stepIndex, xValues, type ReadingValue } from "./chart-reading";
import { CHART_CSS, renderLegend, renderTicks, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, formatPlain, NO_DATA } from "./format";
import { parseNumberList } from "./parse";
import { replaceTextWithUnit, svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Above this many points per series, `marks="auto"` leaves the marks off. */
export const AUTO_MARKS_MAX = 60;
/** Upper bound on the replay length in ms. */
export const MAX_DURATION = 60_000;
/** Prefix of the shadow-root ids: fill patterns and the plot clip path. */
const P = "c";

/** Detail of `talos:hover`: the reading line's position and every series' value there. */
export interface ChartHoverDetail {
  index: number;
  x: number;
  values: ReadingValue[];
}

export class TalosChart extends elementBase() {
  static get observedAttributes(): string[] {
    return [
      "data", "kind", "stacked", "x-type", "min", "max", "warn", "crit", "invert", "limit", "forecast", "marks",
      "legend", "brush", "replay", "duration", "static", "width", "height", "label", "unit",
      ...FORMAT_ATTRS, ...STATE_ATTRS,
    ];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"grid" | "x" | "y2" | "rules" | "layers" | "reading", SVGGElement>;
  private clip: SVGRectElement;
  private brushRect: SVGRectElement;
  private hit: SVGRectElement;
  private els: Record<"caption" | "readout" | "delta" | "forecast" | "values" | "legend", HTMLElement>;
  private resetBtn: HTMLButtonElement;

  private _series: ChartSeriesInput[] | null = null;
  private _x: ArrayLike<unknown> | undefined;
  private hiddenIds = new Set<string>();
  private _zoom: [number, number] | null = null;
  private readIdx = -1;
  private anchor = -1;
  private progress = 1;
  private raf = 0;
  private dragFrom: number | null = null;

  /** Layout of the last render, for pointer and keyboard input. */
  private view: { sx: LinearScale; xs: number[]; vis: ChartSeries[]; type: XType; span: number } | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_c: var(--_fg);
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        ${CHART_CSS}
        .side { display: flex; align-items: baseline; gap: 0.75rem; }
        [part~="delta"]:empty, [part~="forecast"]:empty { display: none; }
        [part~="readout"] { font-size: 1.25rem; font-weight: 300; font-variant-numeric: tabular-nums; line-height: 1; color: var(--_c); }
        .unit { font-size: 0.6em; color: var(--_muted); margin-left: 0.1em; }
        [part~="delta"], [part~="forecast"] {
          font-size: calc(0.68rem * var(--talos-type-scale, 1)); color: var(--_muted); font-variant-numeric: tabular-nums;
        }
        [part~="values"] { min-height: 1.2em; }
        [part~="reset"] {
          all: unset; cursor: pointer; font-size: calc(0.62rem * var(--talos-type-scale, 1)); color: var(--_muted);
          text-transform: uppercase; letter-spacing: 0.12em; border-bottom: 1px dotted currentColor;
        }
        [part~="reset"][hidden] { display: none; }
        .series.primary { color: var(--_c); }
        .rule { stroke-width: 1; stroke-dasharray: 4 3; }
        .rule.warning { stroke: var(--_warning); }
        .rule.critical { stroke: var(--_critical); }
        .rule.limit { stroke: var(--_fg); stroke-dasharray: 1 2; }
        .rule-label { font-size: 8px; fill: var(--_muted); }
        .projection { fill: none; stroke: currentColor; stroke-width: 1.25; stroke-dasharray: 5 3; opacity: 0.8; }
        .hit { fill: transparent; }
        :host([brush]) .hit { cursor: crosshair; }
        ${BAND_CUE_CSS}
      </style>
      <div class="head">
        <span part="caption"></span>
        <span class="side">
          <span part="delta"></span>
          <span part="forecast"></span>
          <button type="button" part="reset" hidden>Reset zoom</button>
          <span part="readout"></span>
        </span>
      </div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <defs>${patternDefs(P)}<clipPath id="${P}-clip"><rect></rect></clipPath></defs>
          <g class="grid" part="grid"></g>
          <g class="axis-x" part="axis"></g>
          <g class="axis-y2" part="axis"></g>
          <g class="rules"></g>
          <g class="layers" clip-path="url(#${P}-clip)"></g>
          <g class="reading" part="reading-line"></g>
          <rect class="brush" part="brush" visibility="hidden"></rect>
          <rect class="hit"></rect>
        </svg>
        <div class="sr" role="option" aria-selected="true"></div>
      </div>
      <div part="values" aria-hidden="true"></div>
      <div part="legend"></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.svg = q("svg");
    this.plot = q(".plot");
    this.option = q(".sr");
    this.g = {
      grid: q(".grid"), x: q(".axis-x"), y2: q(".axis-y2"), rules: q(".rules"), layers: q(".layers"), reading: q(".reading"),
    };
    this.clip = q("clipPath rect");
    this.brushRect = q(".brush");
    this.hit = q(".hit");
    this.resetBtn = q("[part~='reset']");
    this.els = {
      caption: q("[part~='caption']"), readout: q("[part~='readout']"), delta: q("[part~='delta']"),
      forecast: q("[part~='forecast']"), values: q("[part~='values']"), legend: q("[part~='legend']"),
    };
  }

  /** The series; each `{ id, label, values | points, kind, axis, mark, pattern, ghost, hidden }`. */
  get series(): ChartSeriesInput[] | null {
    return this._series;
  }
  set series(v: ChartSeriesInput[] | null) {
    this._series = v;
    this.hiddenIds = new Set(normalizeSeries(v ?? []).filter((s) => s.hidden).map((s) => s.id));
    this.readIdx = -1;
    this.render();
  }

  /** Shared x for `values` series: numbers, Dates or ISO strings. */
  get x(): ArrayLike<unknown> | undefined {
    return this._x;
  }
  set x(v: ArrayLike<unknown> | undefined) {
    this._x = v;
    this.render();
  }

  /** The zoomed x range, or null when showing everything. */
  get zoom(): [number, number] | null {
    return this._zoom ? [...this._zoom] : null;
  }

  /** Zoom to the x range [from, to] and fire `talos:zoom`. */
  zoomTo(from: number, to: number): void {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
    this._zoom = from < to ? [from, to] : [to, from];
    this.readIdx = -1;
    this.render();
    this.fire("talos:zoom", { from: this._zoom[0], to: this._zoom[1] });
  }

  /** Show the whole x range again. */
  resetZoom(): void {
    if (!this._zoom) return;
    this._zoom = null;
    this.readIdx = -1;
    this.render();
    this.fire("talos:zoom", { from: null, to: null });
  }

  /** Draw the series again in x order over `duration`; immediate when motion is off. */
  replay(): void {
    cancelAnimationFrame(this.raf);
    if (motionOff(this)) {
      this.progress = 1;
      this.removeAttribute("data-replaying");
      this.render();
      return;
    }
    const dur = Math.min(MAX_DURATION, Math.max(0, num(this, "duration", 2400)));
    this.progress = 0;
    this.setAttribute("data-replaying", "");
    this.render();
    let t0: number | null = null;
    const tick = (now: number) => {
      t0 ??= now;
      this.progress = dur === 0 ? 1 : Math.min(1, (now - t0) / dur);
      if (this.progress >= 1) this.removeAttribute("data-replaying");
      this.render();
      if (this.progress < 1) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  connectedCallback(): void {
    upgradeProps(this, ["series", "x"]);
    this.plot.addEventListener("keydown", this.onKey);
    this.plot.addEventListener("blur", this.onBlur);
    this.hit.addEventListener("pointermove", this.onPointerMove);
    this.hit.addEventListener("pointerdown", this.onPointerDown);
    this.hit.addEventListener("pointerup", this.onPointerUp);
    this.hit.addEventListener("pointerleave", this.onPointerLeave);
    this.els.legend.addEventListener("click", this.onLegend);
    this.resetBtn.addEventListener("click", this.onReset);
    if (this.hasAttribute("replay")) this.replay();
    else this.render();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.progress = 1;
    this.removeAttribute("data-replaying");
    this.plot.removeEventListener("keydown", this.onKey);
    this.plot.removeEventListener("blur", this.onBlur);
    this.hit.removeEventListener("pointermove", this.onPointerMove);
    this.hit.removeEventListener("pointerdown", this.onPointerDown);
    this.hit.removeEventListener("pointerup", this.onPointerUp);
    this.hit.removeEventListener("pointerleave", this.onPointerLeave);
    this.els.legend.removeEventListener("click", this.onLegend);
    this.resetBtn.removeEventListener("click", this.onReset);
    releaseState(this);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected) return;
    if (name === "replay" && old === null && value !== null) this.replay();
    else this.render();
  }

  // ── input ───────────────────────────────────────────────────────────────

  private fire(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Move the reading line to index `i` of the visible xs (-1 clears it). */
  private setReading(i: number): void {
    if (i === this.readIdx) return;
    this.readIdx = i;
    this.render();
    const v = this.view;
    if (i >= 0 && v && i < v.xs.length) {
      this.fire("talos:hover", { index: i, x: v.xs[i], values: readingAt(v.vis, v.xs[i]) } satisfies ChartHoverDetail);
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    const v = this.view;
    if (!v) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (this.anchor >= 0) {
        this.anchor = -1;
        this.render();
      } else if (this.readIdx >= 0) this.setReading(-1);
      else this.resetZoom();
      return;
    }
    if (e.key === "Enter" && this.anchor >= 0 && this.readIdx >= 0 && this.anchor !== this.readIdx) {
      const [a, b] = [v.xs[this.anchor], v.xs[this.readIdx]];
      this.anchor = -1;
      e.preventDefault();
      this.zoomTo(a, b);
      return;
    }
    const next = stepIndex(e.key, this.readIdx, v.xs.length);
    if (next === null) return;
    e.preventDefault();
    if (e.shiftKey && this.hasAttribute("brush")) {
      if (this.anchor < 0) this.anchor = Math.max(0, this.readIdx < 0 ? next : this.readIdx);
    } else {
      this.anchor = -1;
    }
    this.setReading(next);
  };

  private onBlur = (): void => {
    this.anchor = -1;
    this.setReading(-1);
  };

  /** Pointer x in viewBox px, or null when the SVG has no layout box. */
  private px(e: PointerEvent): number | null {
    return svgPoint(this.svg, e)?.x ?? null;
  }

  private onPointerMove = (e: PointerEvent): void => {
    const x = this.px(e);
    const v = this.view;
    if (x === null || !v) return;
    if (this.dragFrom !== null) this.drawBrush(this.dragFrom, x);
    this.setReading(nearestIndex(v.xs, v.sx.invert(x)));
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.hasAttribute("brush")) return;
    this.dragFrom = this.px(e);
    this.hit.setPointerCapture?.(e.pointerId);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const from = this.dragFrom;
    this.dragFrom = null;
    this.brushRect.setAttribute("visibility", "hidden");
    const to = this.px(e);
    if (from === null || to === null || !this.view) return;
    const dom = brushDomain(this.view.sx, from, to);
    if (dom) this.zoomTo(dom[0], dom[1]);
  };

  private onPointerLeave = (): void => {
    if (this.dragFrom === null && this.root.activeElement !== this.plot) this.setReading(-1);
  };

  private onLegend = (e: Event): void => {
    const btn = (e.target as Element).closest?.("[part~='legend-item']") as HTMLElement | null;
    const id = btn?.dataset.id;
    if (!id) return;
    const visibleNow = this.hiddenIds.has(id);
    if (visibleNow) this.hiddenIds.delete(id);
    else this.hiddenIds.add(id);
    this.readIdx = -1;
    this.render();
    this.fire("talos:select", { id, visible: visibleNow });
    (this.els.legend.querySelector(`[data-id="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus();
  };

  private onReset = (): void => this.resetZoom();

  private drawBrush(a: number, b: number): void {
    const v = this.view;
    if (!v) return;
    const [r0, r1] = v.sx.range;
    const lo = Math.max(r0, Math.min(a, b));
    const hi = Math.min(r1, Math.max(a, b));
    this.brushRect.setAttribute("x", coord(lo, 1));
    this.brushRect.setAttribute("width", coord(Math.max(0, hi - lo), 1));
    this.brushRect.setAttribute("visibility", "visible");
  }

  // ── render ──────────────────────────────────────────────────────────────

  private inputs(): ChartSeries[] {
    const kindAttr = this.getAttribute("kind");
    const kind = (kindAttr === "area" || kindAttr === "bar" ? kindAttr : "line") as SeriesKind;
    const raw: ChartSeriesInput[] =
      this._series ?? (this.hasAttribute("data") ? [{ id: "data", label: this.getAttribute("label") ?? "Series 1", values: parseNumberList(this.getAttribute("data")) }] : []);
    const series = normalizeSeries(raw, { x: this._x, kind, hidden: this.hiddenIds });
    // A shares or stream stack has no value scale on the left, so a line or bar reads on the right axis.
    const offset = this.stackOffset();
    if (offset === "expand" || offset === "center") for (const s of series) if (s.kind !== "area") s.axis = "right";
    return series;
  }

  /** The `stacked` attribute as a stack offset; undefined when not stacked. */
  private stackOffset(): StackOffset | undefined {
    const v = this.getAttribute("stacked");
    if (v === null) return undefined;
    return v === "expand" ? "expand" : v === "stream" ? "center" : "zero";
  }

  private render(): void {
    const W = Math.max(80, num(this, "width", 480));
    const H = Math.max(60, num(this, "height", 220));
    const type: XType = this.getAttribute("x-type") === "time" ? "time" : "number";
    const series = this.inputs();
    const vis = visible(series);
    const hasData = vis.some((s) => s.points.some((p) => p.y !== null));
    syncState(this, this.root, { hasData, rerender: () => this.render() });

    const primary = primarySeries(vis);
    const ghost = vis.find((s) => s.ghost);
    const right = vis.some((s) => s.axis === "right");
    const L = 44, R = right ? 44 : 14, T = 10, B = 22;
    const plotW = W - L - R;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);

    // x domain: the zoom, else the data, widened for a forecast.
    const full = extentX(vis) ?? [0, 1];
    const limit = num(this, "limit", NaN);
    const fc = this.hasAttribute("forecast") && primary && Number.isFinite(limit)
      ? forecastCrossing(primary.points, limit, num(this, "forecast", Infinity))
      : null;
    let x1 = full[1];
    const span0 = full[1] - full[0] || 1;
    if (fc) x1 = Math.max(x1, Math.min(fc.x ?? full[1] + span0 * 0.25, full[1] + span0 * 3));
    const xDomain: [number, number] = this._zoom ?? [full[0], x1 === full[0] ? full[0] + 1 : x1];
    // Bars are centred on their x, so the outermost ones need half a slot of room inside the plot.
    const barXs = xValues(vis.filter((s) => s.kind === "bar"), xDomain);
    const inset = barXs.length ? plotW / (2 * Math.max(2, barXs.length)) : 0;
    const sx = linearScale(xDomain, [L + inset, W - R - inset]);

    // y domains.
    const areas = vis.filter((s) => s.kind === "area" && s.axis === "left");
    const offset = this.stackOffset();
    const stacked = offset ? stackSeries(areas, offset) : undefined;
    const extra = [num(this, "warn", NaN), num(this, "crit", NaN), limit].filter(Number.isFinite);
    const ext = extentY(vis, { axis: "left", stacked, xDomain });
    const fcEndY = fc ? fc.from.y + fc.fit.slope * ((fc.x ?? xDomain[1]) - fc.from.x) : NaN;
    const ys = [...(ext ?? []), ...extra, ...(Number.isFinite(fcEndY) ? [fcEndY] : [])];
    const [ny0, ny1] = offset === "expand" ? [0, 1] : ys.length ? niceDomain(Math.min(...ys), Math.max(...ys)) : [0, 1];
    const sy = linearScale([num(this, "min", ny0), num(this, "max", ny1)], [H - B, T]);
    const ext2 = right ? extentY(vis, { axis: "right", xDomain }) : null;
    const sy2 = right ? linearScale(ext2 ? niceDomain(ext2[0], ext2[1]) : [0, 1], [H - B, T]) : sy;

    // Axes.
    const yt = offset === "center" ? [] : niceTicks(sy.domain[0], sy.domain[1], 5);
    const yText = (v: number) => (offset === "expand" ? formatPlain(this, v, { style: "percent", maximumFractionDigits: 0 }) : formatNumber(this, v));
    renderTicks(this.g.grid, yt.map((v) => ({ value: v, pos: sy(v), text: yText(v) })), "left", L, [L, W - R]);
    const y2t = right ? niceTicks(sy2.domain[0], sy2.domain[1], 5) : [];
    renderTicks(this.g.y2, y2t.map((v) => ({ value: v, pos: sy2(v), text: formatNumber(this, v) })), "right", W - R);
    const xCount = Math.max(2, Math.floor(plotW / 80));
    const span = xDomain[1] - xDomain[0];
    const xt = type === "time" ? timeTicks(xDomain[0], xDomain[1], xCount) : niceTicks(xDomain[0], xDomain[1], xCount);
    renderTicks(this.g.x, xt.map((v) => ({ value: v, pos: sx(v), text: formatX(this, v, type, span) })), "bottom", H - B);
    this.g.x.prepend(svgEl("line", { class: "axisline", x1: coord(L), x2: coord(W - R), y1: coord(H - B), y2: coord(H - B) }));

    // Replay cutoff and clip.
    const cutoff = this.progress >= 1 ? Infinity : xDomain[0] + this.progress * span;
    this.clip.setAttribute("x", coord(L - 6));
    this.clip.setAttribute("y", "0");
    this.clip.setAttribute("width", coord(this.progress >= 1 ? plotW + 12 : this.progress * plotW + 6));
    this.clip.setAttribute("height", coord(H - B + 1));
    this.hit.setAttribute("x", coord(L));
    this.hit.setAttribute("y", coord(T));
    this.hit.setAttribute("width", coord(plotW));
    this.hit.setAttribute("height", coord(H - B - T));
    this.brushRect.setAttribute("y", coord(T));
    this.brushRect.setAttribute("height", coord(H - B - T));

    // Readout and band: the primary series' reading at the replay cutoff.
    const shownPrimary = primary ? lastReading(primary.points.filter((p) => p.x <= cutoff)) : undefined;
    const current = shownPrimary?.y ?? NaN;
    const band: Band | null = Number.isFinite(current) ? bandOf(this, current) : null;
    // A replay walks old readings: it shows their band but fires no talos:band,
    // so the event history only ever sees the data's current reading.
    if (this.progress >= 1) emitBand(this, band, current);
    else markBand(this, band);
    this.style.setProperty("--_c", band && band !== "nominal" ? `var(${bandColorVar(band)})` : "var(--_fg)");
    const unit = this.getAttribute("unit") ?? "";
    replaceTextWithUnit(this.els.readout, Number.isFinite(current) ? formatNumber(this, current) : NO_DATA, Number.isFinite(current) ? unit : "");
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    this.drawLayers(vis, primary, sx, sy, sy2, stacked, xDomain);
    this.drawRules(sy, L, W - R, limit);
    this.drawForecast(fc, sx, sy, xDomain, limit, type, span);
    this.drawDelta(primary, ghost);
    this.resetBtn.hidden = !this._zoom;

    // Legend.
    const legend = this.getAttribute("legend");
    const showLegend = legend === "on" || (legend !== "off" && series.length > 1);
    if (showLegend) renderLegend(this.els.legend, series, P);
    else this.els.legend.replaceChildren();

    // Reading line.
    const xs = xValues(vis, xDomain);
    this.view = { sx, xs, vis, type, span };
    if (this.readIdx >= xs.length) this.readIdx = -1;
    this.drawReading(vis, sx, sy, sy2, H - B, T, stacked);

    // Brush selection from the keyboard.
    if (this.anchor >= 0 && this.readIdx >= 0 && this.dragFrom === null) this.drawBrush(sx(xs[this.anchor]), sx(xs[this.readIdx]));
    else if (this.dragFrom === null) this.brushRect.setAttribute("visibility", "hidden");

    this.plot.setAttribute("aria-label", this.summary(series, vis, primary, current, xDomain, type, span));
  }

  private drawLayers(
    vis: ChartSeries[], primary: ChartSeries | undefined, sx: LinearScale, sy: LinearScale, sy2: LinearScale,
    stacked: Map<string, StackedPoint[]> | undefined, xDomain: [number, number],
  ): void {
    const g = this.g.layers;
    g.replaceChildren();
    const bars = vis.filter((s) => s.kind === "bar");
    const barXs = xValues(bars, xDomain);
    const slot = minGap(barXs, sx, (sx.range[1] - sx.range[0]) / Math.max(1, barXs.length));
    const bw = (slot * 0.72) / Math.max(1, bars.length);
    const marksAttr = this.getAttribute("marks");
    const order = [...vis.filter((s) => s.kind === "bar"), ...vis.filter((s) => s.kind === "area"), ...vis.filter((s) => s.kind === "line")];
    for (const s of order) {
      const y = s.axis === "right" ? sy2 : sy;
      const base = y(Math.min(Math.max(0, y.domain[0]), y.domain[1]));
      const grp = svgEl("g", { class: `series kind-${s.kind}${s.ghost ? " ghost" : ""}${s === primary ? " primary" : ""}`, "data-id": s.id });
      if (s.kind === "bar") {
        const j = bars.indexOf(s);
        for (const p of s.points) {
          if (p.y === null || p.x < xDomain[0] || p.x > xDomain[1]) continue;
          const top = y(p.y);
          grp.appendChild(svgEl("rect", {
            class: `bar pat-${s.pattern}`, fill: patternFill(P, s.pattern),
            x: coord(sx(p.x) - (slot * 0.72) / 2 + j * bw, 1), width: coord(Math.max(0.5, bw - 1), 1),
            y: coord(Math.min(top, base), 1), height: coord(Math.abs(base - top), 1),
          }));
        }
      } else {
        if (s.kind === "area") {
          const pts = stacked?.get(s.id) ?? onBaseline(s.points, y.invert(base));
          grp.appendChild(svgEl("path", { class: `area pat-${s.pattern}`, fill: patternFill(P, s.pattern), d: areaPath(pts, sx, y) }));
        }
        const linePts = stacked?.get(s.id)?.map((p) => ({ x: p.x, y: p.y1 })) ?? s.points;
        const line = svgEl("path", { class: "line", d: linePath(linePts, sx, y) });
        if (s.dash) line.setAttribute("stroke-dasharray", s.dash);
        grp.appendChild(line);
        const showMarks = marksAttr === "on" || (marksAttr !== "off" && s.points.length <= AUTO_MARKS_MAX);
        if (showMarks && s.mark !== "none") {
          const d = linePts
            .filter((p) => p.y !== null && p.x >= xDomain[0] && p.x <= xDomain[1])
            .map((p) => markPath(s.mark as Exclude<typeof s.mark, "none">, sx(p.x), y(p.y!), 2.4))
            .join("");
          if (d) grp.appendChild(svgEl("path", { class: markFilled(s.mark) ? "mark" : "mark mark--stroke", d, part: "marks" }));
        }
      }
      g.appendChild(grp);
    }
  }

  private drawRules(sy: LinearScale, x0: number, x1: number, limit: number): void {
    const g = this.g.rules;
    g.replaceChildren();
    const rule = (v: number, cls: string, text: string) => {
      if (!Number.isFinite(v) || v < Math.min(...sy.domain) || v > Math.max(...sy.domain)) return;
      g.appendChild(svgEl("line", { class: `rule ${cls}`, x1: coord(x0), x2: coord(x1), y1: coord(sy(v), 1), y2: coord(sy(v), 1) }));
      const t = svgEl("text", { class: "rule-label", x: coord(x1 - 2), y: coord(sy(v) - 3, 1), "text-anchor": "end" });
      t.textContent = `${text} ${formatNumber(this, v)}`;
      g.appendChild(t);
    };
    rule(num(this, "warn", NaN), "warning", "▲ warn");
    rule(num(this, "crit", NaN), "critical", "■ crit");
    rule(limit, "limit", "limit");
  }

  private drawForecast(
    fc: ReturnType<typeof forecastCrossing>, sx: LinearScale, sy: LinearScale, xDomain: [number, number],
    limit: number, type: XType, span: number,
  ): void {
    const out = this.els.forecast;
    if (!fc) {
      out.textContent = this.hasAttribute("forecast") && Number.isFinite(limit) ? "no forecast" : "";
      return;
    }
    const xEnd = fc.x ?? xDomain[1];
    const yEnd = fc.from.y + fc.fit.slope * (xEnd - fc.from.x);
    const grp = svgEl("g", { class: "series primary forecast", part: "forecast-line" });
    grp.appendChild(svgEl("path", { class: "projection", d: `M${coord(sx(fc.from.x), 1)} ${coord(sy(fc.from.y), 1)}L${coord(sx(xEnd), 1)} ${coord(sy(yEnd), 1)}` }));
    if (fc.x !== null) grp.appendChild(svgEl("path", { class: "mark", d: markPath("diamond", sx(fc.x), sy(limit), 3) }));
    this.g.layers.appendChild(grp);
    out.textContent = fc.x === null
      ? `not reaching ${formatNumber(this, limit)}`
      : `reaches ${formatNumber(this, limit)} at ${formatX(this, fc.x, type, span)}`;
  }

  private drawDelta(primary: ChartSeries | undefined, ghost: ChartSeries | undefined): void {
    const pd = primary && ghost ? periodDelta(primary.points, ghost.points) : null;
    if (!pd) {
      this.els.delta.textContent = "";
      return;
    }
    const arrow = pd.delta > 0 ? "▴" : pd.delta < 0 ? "▾" : "=";
    const pct = pd.ratio === null ? "" : ` (${formatPlain(this, pd.ratio, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" })})`;
    this.els.delta.textContent = `${arrow} ${pd.delta > 0 ? "+" : ""}${formatNumber(this, pd.delta)}${pct} vs ${ghost!.label}`;
  }

  private drawReading(
    vis: ChartSeries[], sx: LinearScale, sy: LinearScale, sy2: LinearScale, bottom: number, top: number,
    stacked: Map<string, StackedPoint[]> | undefined,
  ): void {
    const g = this.g.reading;
    g.replaceChildren();
    const v = this.view!;
    const i = this.readIdx;
    if (i < 0 || i >= v.xs.length) {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
      return;
    }
    const x = v.xs[i];
    const px = coord(sx(x), 1);
    g.appendChild(svgEl("line", { class: "reading-line", x1: px, x2: px, y1: coord(top), y2: coord(bottom) }));
    const values = readingAt(vis, x);
    for (const s of vis) {
      const r = values.find((r) => r.id === s.id)!;
      if (r.y === null) continue;
      const y = s.axis === "right" ? sy2 : sy;
      const yv = stacked?.get(s.id)?.find((p) => p.x === x)?.y1 ?? r.y;
      const shape = s.mark === "none" ? "circle" : s.mark;
      g.appendChild(svgEl("path", { class: `reading-dot series${s.ghost ? " ghost" : ""}`, d: markPath(shape, sx(x), y(yv), 3.4) }));
    }
    const text = this.readingText(x, values, stacked);
    this.els.values.textContent = text;
    setActiveOption(this.plot, this.option, `reading-${i}`, text);
  }

  /** "x: A 12, B —, Δ +3 vs previous" (with `stacked="expand"`, "A 12 (25 %)"): the reading as one line of text. */
  private readingText(x: number, values: ReadingValue[], stacked: Map<string, StackedPoint[]> | undefined): string {
    const v = this.view!;
    const expand = this.stackOffset() === "expand";
    const share = (id: string) => {
      const p = stacked?.get(id)?.find((q) => q.x === x);
      return expand && p && p.y1 !== null ? ` (${formatPlain(this, p.y1 - p.y0, { style: "percent", maximumFractionDigits: 1 })})` : "";
    };
    const parts = values.map((r) => `${r.label} ${r.y === null ? NO_DATA : `${formatNumber(this, r.y)}${share(r.id)}`}`);
    const cur = values.find((r) => !r.ghost);
    const prev = values.find((r) => r.ghost);
    if (cur && prev && cur.y !== null && prev.y !== null) {
      const d = cur.y - prev.y;
      parts.push(`Δ ${d > 0 ? "+" : ""}${formatNumber(this, d)} vs ${prev.label}`);
    }
    return `${formatX(this, x, v.type, v.span)}: ${parts.join(", ")}`;
  }

  private summary(
    series: ChartSeries[], vis: ChartSeries[], primary: ChartSeries | undefined, current: number,
    xDomain: [number, number], type: XType, span: number,
  ): string {
    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    if (!vis.some((s) => s.points.some((p) => p.y !== null))) return `${head}no data${stateNote(this)}`;
    const range = `${formatX(this, xDomain[0], type, span)} to ${formatX(this, xDomain[1], type, span)}`;
    const latest = vis
      .filter((s) => !s.ghost)
      .map((s) => {
        const r = s === primary ? current : (lastReading(s.points)?.y ?? NaN);
        return `${s.label} ${Number.isFinite(r) ? formatNumber(this, r) : NO_DATA}`;
      })
      .join(", ");
    const band = Number.isFinite(current) ? bandOf(this, current) : null;
    const offset = this.stackOffset();
    const extra = [
      offset === "expand" ? "shares of the total" : offset === "center" ? "stream, layers centred" : "",
      band && band !== "nominal" ? band : "",
      this.els.delta.textContent ?? "",
      this.els.forecast.textContent ?? "",
      this._zoom ? "zoomed" : "",
      series.length > vis.length ? `${series.length - vis.length} hidden` : "",
    ].filter(Boolean);
    return `${head}${vis.length} series, ${range}; latest ${latest}${extra.length ? `; ${extra.join("; ")}` : ""}${stateNote(this)}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-chart": TalosChart;
  }
}
