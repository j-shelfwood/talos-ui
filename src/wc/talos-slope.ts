/**
 * <talos-slope> — named items across a few ordered columns (dates, periods):
 * one line per item from column to column, labelled at both ends. With two
 * columns it is a before-and-after (slope) chart: which rose, which fell, which
 * crossed. With `rank` it plots positions instead of values (a bump chart):
 * who leads at each step and how places changed.
 *
 *   - LINES    each item keeps its dash and point mark (chart-marks), so items
 *              differ without colour; labels at the first and last column are
 *              spread so they never overlap.
 *   - MOVES    the last column names each item's change since its last
 *              earlier reading (the reading names that column): ▲ 2 / ▼ 1 / = places with `rank`, ▲ +12 / ▼ −3 by value.
 *              The glyph carries the direction, never colour alone.
 *   - RANK     `rank` (or `rank="desc"`): 1 = highest value; `rank="asc"`: 1 = lowest.
 *              Ties share the better place. Rank 1 sits at the top.
 *   - GAPS     an item with no reading in a column has no point there; its line
 *              breaks and it takes no place in that column's ranking.
 *   - READING  hover, or focus the plot: Up/Down pick an item (in its order at
 *              the read column), Left/Right/Home/End pick the column; the item
 *              is drawn bold, the rest dimmed, and the option names its value,
 *              place and move.
 *
 * Attributes:
 *   rank           {boolean | "desc" | "asc"} plot places, not values; the bare
 *                  attribute or any other value ranks desc
 *   x-type         {"number" | "time"} x as numbers, or as epoch ms or dates
 *                  (default number)
 *   min / max      value domain in value mode
 *                  (default auto, nice) (range -1000..1000 step 1)
 *   width / height viewBox size in px
 *                  (default 480 / 260) (range 120..1200 step 20)
 *   label          caption
 *   unit           appended to values
 *
 * Properties: `.series` (ChartSeriesInput[], one per item), `.x` (the columns).
 * Events: `talos:hover` {id, label, index, x, value, rank, change} when the
 * reading moves (`rank` null in value mode; `change` null in the first column).
 */
import { num, upgradeProps } from "./bands";
import { normalizeSeries, rankSeries, type ChartPoint, type ChartSeries, type ChartSeriesInput } from "./chart-series";
import { markFilled, markPath } from "./chart-marks";
import { formatX, linearScale, niceDomain, type XType } from "./chart-scale";
import { linePath } from "./chart-paths";
import { nearestIndex, pointAt, stepIndex, xValues } from "./chart-reading";
import { CHART_CSS, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, NO_DATA } from "./format";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on columns: one guide and one tick label each. */
export const MAX_COLUMNS = 60;
/** Px between two end labels. */
const LABEL_GAP = 11;

/**
 * Spread label positions (px, any order) so neighbours are at least `gap`
 * apart, moving each as little as possible, kept inside [lo, hi] when they fit.
 */
export function spreadLabels(ys: readonly number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = order.map((o) => o.y);
  for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k], out[k - 1] + gap);
  const over = out.length ? out[out.length - 1] - hi : 0;
  if (over > 0) {
    out[out.length - 1] -= over;
    for (let k = out.length - 2; k >= 0; k--) out[k] = Math.min(out[k], out[k + 1] - gap);
  }
  if (out.length && out[0] < lo) {
    const shift = Math.min(lo - out[0], Math.max(0, hi - out[out.length - 1]));
    for (let k = 0; k < out.length; k++) out[k] += shift;
  }
  const res = new Array<number>(ys.length);
  order.forEach((o, k) => (res[o.i] = out[k]));
  return res;
}

/** One item's reading at a column. */
interface Cell {
  value: number | null;
  rank: number | null;
  /** Change since the previous column with a reading: places gained (rank) or value delta; null when none. */
  change: number | null;
  /** The column the change is measured from; -1 when none. */
  from: number;
}

export class TalosSlope extends elementBase() {
  static get observedAttributes(): string[] {
    return ["rank", "x-type", "min", "max", "width", "height", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"columns" | "lines" | "labels", SVGGElement>;
  private els: Record<"caption" | "values", HTMLElement>;
  private _series: ChartSeriesInput[] | null = null;
  private _x: ArrayLike<unknown> | undefined;
  /** The selected item id (null: none) and column index (-1: the last). */
  private sel: string | null = null;
  private col = -1;
  private view: { xs: number[]; series: ChartSeries[]; shown: Map<string, ChartPoint[]>; sx: (v: number) => number; sy: (v: number) => number; order: string[] } | null = null;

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
        .column { stroke: var(--_grid); stroke-width: 1; }
        .column.read { stroke: var(--_fg); stroke-dasharray: 2 2; opacity: 0.6; }
        .column-label { fill: var(--_muted); font-size: 9px; text-anchor: middle; }
        .item.dim { opacity: 0.25; }
        .item.selected .line { stroke-width: 2.5; }
        .end-label { fill: var(--_fg); font-size: 9px; font-variant-numeric: tabular-nums; }
        .end-label.dim { fill: var(--_muted); opacity: 0.5; }
        .move { fill: var(--_muted); }
      </style>
      <div class="head"><span part="caption"></span></div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <g class="columns" part="axis"></g>
          <g class="lines" part="lines"></g>
          <g class="labels" part="labels"></g>
        </svg>
        <div class="sr" role="option" aria-selected="true"></div>
      </div>
      <div part="values" aria-hidden="true"></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.svg = q("svg");
    this.plot = q(".plot");
    this.option = q(".sr");
    this.g = { columns: q(".columns"), lines: q(".lines"), labels: q(".labels") };
    this.els = { caption: q("[part~='caption']"), values: q("[part~='values']") };
  }

  /** One series per item. */
  get series(): ChartSeriesInput[] | null {
    return this._series;
  }
  set series(v: ChartSeriesInput[] | null) {
    this._series = v;
    this.sel = null;
    this.render();
  }

  /** The columns (shared x for `values` series). */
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

  private select(id: string | null, col: number): void {
    if (id === this.sel && col === this.col) return;
    this.sel = id;
    this.col = col;
    this.render();
    const v = this.view;
    if (!v || id === null) return;
    const ci = this.colIndex();
    const s = v.series.find((q) => q.id === id)!;
    const c = this.cell(s, ci);
    this.dispatchEvent(new CustomEvent("talos:hover", {
      detail: { id, label: s.label, index: ci, x: v.xs[ci], value: c.value, rank: c.rank, change: c.change },
      bubbles: true, composed: true,
    }));
  }

  /** The column being read: the chosen one, else the last. */
  private colIndex(): number {
    const n = this.view?.xs.length ?? 0;
    return this.col >= 0 && this.col < n ? this.col : n - 1;
  }

  private onKey = (e: KeyboardEvent): void => {
    const v = this.view;
    if (!v || !v.xs.length) return;
    if (e.key === "Escape") {
      e.preventDefault();
      this.select(null, -1);
      return;
    }
    const ci = this.colIndex();
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const order = this.orderAt(ci);
      if (!order.length) return;
      const i = this.sel === null ? -1 : order.indexOf(this.sel);
      const next = i < 0 ? 0 : Math.max(0, Math.min(order.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      e.preventDefault();
      this.select(order[next], ci);
      return;
    }
    const nextCol = stepIndex(e.key, ci, v.xs.length);
    if (nextCol === null) return;
    e.preventDefault();
    this.select(this.sel ?? this.orderAt(nextCol)[0] ?? null, nextCol);
  };

  private onBlur = (): void => this.select(null, -1);

  private onPointerMove = (e: PointerEvent): void => {
    const p = svgPoint(this.svg, e);
    const v = this.view;
    if (!p || !v || !v.xs.length) return;
    const xsPx = v.xs.map((x) => v.sx(x));
    const ci = nearestIndex(xsPx, p.x);
    let best: string | null = null;
    let bestD = Infinity;
    for (const s of v.series) {
      const y = pointAt(v.shown.get(s.id)!, v.xs[ci])?.y;
      if (y === null || y === undefined) continue;
      const d = Math.abs(v.sy(y) - p.y);
      if (d < bestD) [best, bestD] = [s.id, d];
    }
    this.select(best, ci);
  };

  private onPointerLeave = (): void => {
    if (this.root.activeElement !== this.plot) this.select(null, -1);
  };

  /** Item ids with a reading at column `ci`, top to bottom. */
  private orderAt(ci: number): string[] {
    const v = this.view;
    if (!v) return [];
    const x = v.xs[ci];
    return v.series
      .map((s) => ({ id: s.id, y: pointAt(v.shown.get(s.id)!, x)?.y ?? null }))
      .filter((r): r is { id: string; y: number } => r.y !== null)
      .sort((a, b) => v.sy(a.y) - v.sy(b.y))
      .map((r) => r.id);
  }

  /** An item's value, place and change at column `ci`. */
  private cell(s: ChartSeries, ci: number): Cell {
    const v = this.view!;
    const ranked = this.hasAttribute("rank");
    const value = pointAt(s.points, v.xs[ci])?.y ?? null;
    const shown = v.shown.get(s.id)!;
    const here = pointAt(shown, v.xs[ci])?.y ?? null;
    let prev: number | null = null;
    let from = -1;
    for (let k = ci - 1; k >= 0 && prev === null; k--) {
      prev = pointAt(shown, v.xs[k])?.y ?? null;
      if (prev !== null) from = k;
    }
    const change = here === null || prev === null ? null : ranked ? prev - here : here - prev;
    return { value, rank: ranked ? here : null, change, from: change === null ? -1 : from };
  }

  /** "▲ 2" / "▼ 1" / "=" (rank) or "▲ +12" / "▼ -3" / "= 0" (value). */
  private moveText(change: number | null): string {
    if (change === null) return "";
    const glyph = change > 0 ? "▲" : change < 0 ? "▼" : "=";
    if (this.hasAttribute("rank")) return change === 0 ? "=" : `${glyph} ${Math.abs(change)}`;
    return `${glyph} ${change > 0 ? "+" : ""}${formatNumber(this, change)}`;
  }

  private render(): void {
    const W = Math.max(160, num(this, "width", 480));
    const H = Math.max(80, num(this, "height", 260));
    const type: XType = this.getAttribute("x-type") === "time" ? "time" : "number";
    const series = normalizeSeries(this._series ?? [], { x: this._x });
    let xs = xValues(series);
    if (xs.length > MAX_COLUMNS) {
      xs = xs.slice(-MAX_COLUMNS);
      for (const s of series) s.points = s.points.filter((p) => p.x >= xs[0]);
    }
    const hasData = series.some((s) => s.points.some((p) => p.y !== null));
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    const rankAttr = this.getAttribute("rank");
    const ranked = rankAttr !== null;
    const shown = ranked ? rankSeries(series, rankAttr === "asc" ? "asc" : "desc") : new Map(series.map((s) => [s.id, s.points]));
    const unit = this.getAttribute("unit");
    const u = (n: number) => `${formatNumber(this, n)}${unit ? ` ${unit}` : ""}`;
    const fmt = (s: ChartSeries, ci: number) => {
      const c = this.cell(s, ci);
      return ranked ? (c.rank === null ? NO_DATA : `${c.rank}.`) : c.value === null ? NO_DATA : formatNumber(this, c.value);
    };

    const T = 24, B = 10;
    const L = 120, R = 150;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);
    const span = xs.length > 1 ? xs[xs.length - 1] - xs[0] : 0;
    const sx = xs.length > 1 ? linearScale([xs[0], xs[xs.length - 1]], [L, W - R]) : () => (L + W - R) / 2;
    let sy: (v: number) => number;
    if (ranked) {
      const places = Math.max(1, ...[...shown.values()].flatMap((ps) => ps.map((p) => p.y ?? 0)));
      sy = linearScale(places === 1 ? [0, 2] : [1, places], [T + 6, H - B - 6]);
    } else {
      const ys = series.flatMap((s) => s.points.map((p) => p.y).filter((y): y is number => y !== null));
      const [lo, hi] = ys.length ? niceDomain(Math.min(...ys), Math.max(...ys)) : [0, 1];
      sy = linearScale([num(this, "min", lo), num(this, "max", hi)], [H - B - 6, T + 6]);
    }
    this.view = { xs, series, shown, sx, sy, order: [] };
    if (this.sel !== null && !series.some((s) => s.id === this.sel)) this.sel = null;
    const ci = this.colIndex();
    const reading = this.sel !== null;

    this.g.columns.replaceChildren(
      ...xs.flatMap((x, i) => {
        const px = coord(sx(x), 1);
        const t = svgEl("text", { class: "column-label", x: px, y: coord(T - 10) });
        t.textContent = formatX(this, x, type, span);
        return [svgEl("line", { class: `column${reading && i === ci ? " read" : ""}`, x1: px, x2: px, y1: coord(T - 4), y2: coord(H - B) }), t];
      }),
    );

    this.g.lines.replaceChildren(
      ...series.map((s) => {
        const cls = !reading ? "" : s.id === this.sel ? " selected" : " dim";
        const grp = svgEl("g", { class: `item series${cls}`, "data-id": s.id });
        const pts = shown.get(s.id)!;
        const line = svgEl("path", { class: "line", d: linePath(pts, sx, sy) });
        if (s.dash) line.setAttribute("stroke-dasharray", s.dash);
        grp.appendChild(line);
        if (s.mark !== "none") {
          const d = pts.filter((p) => p.y !== null).map((p) => markPath(s.mark as Exclude<typeof s.mark, "none">, sx(p.x), sy(p.y!), 2.6)).join("");
          if (d) grp.appendChild(svgEl("path", { class: markFilled(s.mark) ? "mark" : "mark mark--stroke", d }));
        }
        return grp;
      }),
    );

    // End labels: first column on the left, last column on the right with the move.
    this.g.labels.replaceChildren();
    if (xs.length) {
      const ends: [number, "start" | "end"][] = xs.length > 1 ? [[0, "end"], [xs.length - 1, "start"]] : [[0, "start"]];
      for (const [k, anchor] of ends) {
        const items = series.filter((s) => pointAt(shown.get(s.id)!, xs[k])?.y != null);
        const ys = spreadLabels(items.map((s) => sy(pointAt(shown.get(s.id)!, xs[k])!.y!)), LABEL_GAP, T, H - B);
        items.forEach((s, j) => {
          const dim = reading && s.id !== this.sel ? " dim" : "";
          const t = svgEl("text", {
            class: `end-label${dim}`, x: coord(sx(xs[k]) + (anchor === "end" ? -8 : 8), 1), y: coord(ys[j] + 3, 1), "text-anchor": anchor, "data-id": s.id,
          });
          const move = anchor === "start" && xs.length > 1 ? this.moveText(this.cell(s, k).change) : "";
          t.textContent = anchor === "end" ? `${s.label} ${fmt(s, k)}` : `${fmt(s, k)} ${s.label}`;
          if (move) {
            const m = svgEl("tspan", { class: "move", dx: "6" });
            m.textContent = move;
            t.appendChild(m);
          }
          this.g.labels.appendChild(t);
        });
      }
    }
    this.view.order = this.orderAt(ci);

    // Reading.
    const s = series.find((q) => q.id === this.sel);
    if (s) {
      const c = this.cell(s, ci);
      const parts = [
        c.value === null ? NO_DATA : u(c.value),
        ranked && c.rank !== null ? `place ${c.rank}` : "",
        c.change === null ? "" : `${this.moveText(c.change)} since ${formatX(this, xs[c.from], type, span)}`,
      ].filter(Boolean);
      const text = `${s.label}, ${formatX(this, xs[ci], type, span)}: ${parts.join(", ")}`;
      this.els.values.textContent = text;
      setActiveOption(this.plot, this.option, `item-${s.index}-${ci}`, text);
    } else {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
    }

    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    let summary = `${head}no data`;
    if (hasData) {
      const last = xs.length - 1;
      const moves = series.map((q) => ({ q, c: this.cell(q, last) })).filter((r) => r.c.change !== null);
      const up = moves.filter((r) => r.c.change! > 0).length;
      const down = moves.filter((r) => r.c.change! < 0).length;
      const leader = ranked ? this.orderAt(last)[0] : undefined;
      summary = `${head}${series.length} items across ${xs.length} columns, ${formatX(this, xs[0], type, span)} to ${formatX(this, xs[last], type, span)}`
        + (xs.length > 1 ? `; ${up} up, ${down} down` : "")
        + (leader ? `; first ${series.find((q) => q.id === leader)!.label}` : "");
    }
    this.plot.setAttribute("aria-label", `${summary}${stateNote(this)}`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-slope": TalosSlope;
  }
}
