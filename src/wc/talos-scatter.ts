/**
 * <talos-scatter> — two measures against each other, one mark per item, on
 * the shared chart frame. It answers "do these two move together, and which
 * items sit apart?": x and y are the two measures, an optional third measure
 * sizes the mark (area, not radius, grows with it), and series split the items
 * into groups that differ by mark shape, never by colour alone.
 *
 *   - MARKS    a series' items share its point mark (circle, square, triangle…);
 *              `size` scales the mark's area up to `size-max`; an item without
 *              a size gets the default mark.
 *   - GAPS     an item with a missing or non-finite x or y has no place on the
 *              plot and is left out (the summary counts it), never drawn at 0.
 *   - FIT      with `fit`, a least-squares line through the shown items.
 *   - READING  hover picks the nearest item; focus the plot and use the arrows
 *              (one item, in x order), PageUp/PageDown (ten), Home/End: a
 *              cross-hair on the item and its values, announced through the
 *              listbox option.
 *
 * Attributes:
 *   x-label / y-label  axis titles (also name the values in the reading)
 *   x-type             {"number" | "time"} x as numbers, or as epoch ms or dates
 *                      (default number)
 *   min / max          y domain    (default auto, nice) (range -1000..1000 step 1)
 *   x-min / x-max      x domain                            (default auto, nice)
 *   size-max           radius in px of the largest size     (default 9) (range 2..30 step 1)
 *   fit                draw the least-squares line          (flag)
 *   legend             {"auto" | "on" | "off"} series legend; auto: on with two or
 *                      more series                         (default auto)
 *   width / height     viewBox size in px
 *                      (default 480 / 260) (range 120..1200 step 20)
 *   label              caption
 *   unit               appended to y values
 *
 * Properties: `.series` ({ id, label, mark, points: [{ x, y, size?, label? }] }[]).
 * Events: `talos:hover` {id, index, x, y, size, label} when the reading moves;
 * `talos:select` {id, visible} on a legend toggle.
 */
import { num, upgradeProps } from "./bands";
import { MAX_POINTS, MAX_SERIES, toX, toY, type ChartSeries } from "./chart-series";
import { markFilled, markPath, MARK_SHAPES, type MarkShape } from "./chart-marks";
import { formatX, linearScale, niceDomain, niceTicks, timeTicks, type XType } from "./chart-scale";
import { linearFit } from "./chart-stats";
import { stepIndex } from "./chart-reading";
import { CHART_CSS, renderLegend, renderTicks, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, NO_DATA } from "./format";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on `size-max` in px. */
export const MAX_RADIUS = 40;
/** Prefix of the shadow-root ids: the fit clip path and the legend swatch patterns. */
const P = "sc";

/** One item as a consumer passes it. */
export interface ScatterPointInput {
  x: unknown;
  y: unknown;
  size?: unknown;
  label?: string;
}

/** One group of items: one mark shape and one legend entry. */
export interface ScatterSeriesInput {
  id?: string;
  label?: string;
  mark?: MarkShape;
  hidden?: boolean;
  points?: ArrayLike<ScatterPointInput>;
}

interface Item {
  id: string;
  series: string;
  mark: MarkShape;
  x: number;
  y: number;
  size: number | null;
  label: string;
}

/** Detail of `talos:hover`. */
export interface ScatterHoverDetail {
  id: string;
  index: number;
  x: number;
  y: number;
  size: number | null;
  label: string;
}

export class TalosScatter extends elementBase() {
  static get observedAttributes(): string[] {
    return [
      "x-label", "y-label", "x-type", "min", "max", "x-min", "x-max", "size-max", "fit", "legend", "width", "height",
      "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS,
    ];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"grid" | "x" | "titles" | "fit" | "marks" | "reading", SVGGElement>;
  private els: Record<"caption" | "values" | "legend", HTMLElement>;
  private _series: ScatterSeriesInput[] | null = null;
  private hiddenIds = new Set<string>();
  private readIdx = -1;
  private view: { items: Item[]; sx: (v: number) => number; sy: (v: number) => number } | null = null;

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
        .item { color: var(--_fg); }
        .item .mark { fill-opacity: 0.35; }
        .item .mark--stroke { fill: none; }
        .fit { fill: none; stroke: var(--_fg); stroke-width: 1; stroke-dasharray: 5 3; opacity: 0.7; }
        .axis-title { fill: var(--_muted); font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; }
        .reading-line { pointer-events: none; }
        .reading .mark { fill-opacity: 1; }
      </style>
      <div class="head"><span part="caption"></span></div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <g class="grid" part="grid"></g>
          <g class="axis-x" part="axis"></g>
          <g class="titles"></g>
          <defs><clipPath id="${P}-clip"><rect></rect></clipPath></defs>
          <g class="fit-layer" part="fit" clip-path="url(#${P}-clip)"></g>
          <g class="marks" part="marks"></g>
          <g class="reading" part="reading-line"></g>
        </svg>
        <div class="sr" role="option" aria-selected="true"></div>
      </div>
      <div part="values" aria-hidden="true"></div>
      <div part="legend"></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.svg = q("svg");
    this.plot = q(".plot");
    this.option = q(".sr");
    this.g = { grid: q(".grid"), x: q(".axis-x"), titles: q(".titles"), fit: q(".fit-layer"), marks: q(".marks"), reading: q(".reading") };
    this.els = { caption: q("[part~='caption']"), values: q("[part~='values']"), legend: q("[part~='legend']") };
  }

  /** The item groups; each `{ id, label, mark, points: [{ x, y, size, label }] }`. */
  get series(): ScatterSeriesInput[] | null {
    return this._series;
  }
  set series(v: ScatterSeriesInput[] | null) {
    this._series = v;
    this.hiddenIds = new Set((v ?? []).map((s, i) => (s?.hidden ? (s.id ?? `s${i}`) : "")).filter(Boolean));
    this.readIdx = -1;
    this.render();
  }

  connectedCallback(): void {
    upgradeProps(this, ["series"]);
    this.plot.addEventListener("keydown", this.onKey);
    this.plot.addEventListener("blur", this.onBlur);
    this.svg.addEventListener("pointermove", this.onPointerMove);
    this.svg.addEventListener("pointerleave", this.onPointerLeave);
    this.els.legend.addEventListener("click", this.onLegend);
    this.render();
  }

  disconnectedCallback(): void {
    this.plot.removeEventListener("keydown", this.onKey);
    this.plot.removeEventListener("blur", this.onBlur);
    this.svg.removeEventListener("pointermove", this.onPointerMove);
    this.svg.removeEventListener("pointerleave", this.onPointerLeave);
    this.els.legend.removeEventListener("click", this.onLegend);
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  private setReading(i: number): void {
    if (i === this.readIdx) return;
    this.readIdx = i;
    this.render();
    const it = this.view?.items[i];
    if (!it) return;
    this.dispatchEvent(new CustomEvent("talos:hover", {
      detail: { id: it.series, index: i, x: it.x, y: it.y, size: it.size, label: it.label } satisfies ScatterHoverDetail,
      bubbles: true, composed: true,
    }));
  }

  private onKey = (e: KeyboardEvent): void => {
    const n = this.view?.items.length ?? 0;
    const next = e.key === "Escape" ? -1 : stepIndex(e.key, this.readIdx, n);
    if (next === null) return;
    e.preventDefault();
    this.setReading(next);
  };

  private onBlur = (): void => this.setReading(-1);

  private onPointerMove = (e: PointerEvent): void => {
    const p = svgPoint(this.svg, e);
    const v = this.view;
    if (!p || !v || !v.items.length) return;
    let best = -1;
    let bestD = Infinity;
    v.items.forEach((it, i) => {
      const d = (v.sx(it.x) - p.x) ** 2 + (v.sy(it.y) - p.y) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    });
    this.setReading(best);
  };

  private onPointerLeave = (): void => {
    if (this.root.activeElement !== this.plot) this.setReading(-1);
  };

  private onLegend = (e: Event): void => {
    const id = ((e.target as Element).closest?.("[part~='legend-item']") as HTMLElement | null)?.dataset.id;
    if (!id) return;
    const shown = this.hiddenIds.has(id);
    if (shown) this.hiddenIds.delete(id);
    else this.hiddenIds.add(id);
    this.readIdx = -1;
    this.render();
    this.dispatchEvent(new CustomEvent("talos:select", { detail: { id, visible: shown }, bubbles: true, composed: true }));
  };

  /** Groups with their placeable items, and how many items had no place. */
  private groups(): { series: ChartSeries[]; items: Item[]; dropped: number } {
    const raw = this._series ?? [];
    const series: ChartSeries[] = [];
    const items: Item[] = [];
    let dropped = 0;
    let budget = MAX_POINTS;
    for (let i = 0; i < Math.min(MAX_SERIES, raw.length); i++) {
      const s = raw[i] ?? {};
      const id = s.id ? String(s.id) : `s${i}`;
      const mark = s.mark && MARK_SHAPES.includes(s.mark) ? s.mark : MARK_SHAPES[i % MARK_SHAPES.length];
      const hidden = this.hiddenIds.has(id);
      series.push({
        id, label: s.label ?? id, points: [], kind: "line", axis: "left", mark, pattern: "solid", dash: "", ghost: false, hidden, index: i,
      });
      const pts = s.points ?? [];
      for (let j = 0; j < pts.length && budget > 0; j++, budget--) {
        const p = pts[j] ?? ({} as ScatterPointInput);
        const x = toX(p.x);
        const y = toY(p.y);
        if (x === null || y === null) {
          dropped++;
          continue;
        }
        if (!hidden) items.push({ id: `${id}-${j}`, series: id, mark, x, y, size: toY(p.size), label: p.label ?? "" });
      }
    }
    items.sort((a, b) => a.x - b.x || a.y - b.y);
    return { series, items, dropped };
  }

  private render(): void {
    const W = Math.max(120, num(this, "width", 480));
    const H = Math.max(80, num(this, "height", 260));
    const type: XType = this.getAttribute("x-type") === "time" ? "time" : "number";
    const { series, items, dropped } = this.groups();
    syncState(this, this.root, { hasData: items.length > 0, rerender: () => this.render() });
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    const yl = this.getAttribute("y-label");
    const L = 44, R = 14, T = yl ? 22 : 10, B = 34;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);
    const xs = items.map((i) => i.x);
    const ys = items.map((i) => i.y);
    const [nx0, nx1] = xs.length ? niceDomain(Math.min(...xs), Math.max(...xs)) : [0, 1];
    const [ny0, ny1] = ys.length ? niceDomain(Math.min(...ys), Math.max(...ys)) : [0, 1];
    const sx = linearScale([num(this, "x-min", nx0), num(this, "x-max", nx1)], [L, W - R]);
    const sy = linearScale([num(this, "min", ny0), num(this, "max", ny1)], [H - B, T]);
    const span = sx.domain[1] - sx.domain[0];

    renderTicks(this.g.grid, niceTicks(sy.domain[0], sy.domain[1], 5).map((v) => ({ value: v, pos: sy(v), text: formatNumber(this, v) })), "left", L, [L, W - R]);
    const xCount = Math.max(2, Math.floor((W - L - R) / 80));
    const xt = type === "time" ? timeTicks(sx.domain[0], sx.domain[1], xCount) : niceTicks(sx.domain[0], sx.domain[1], xCount);
    renderTicks(this.g.x, xt.map((v) => ({ value: v, pos: sx(v), text: formatX(this, v, type, span) })), "bottom", H - B, [T, H - B]);
    this.g.x.prepend(svgEl("line", { class: "axisline", x1: coord(L), x2: coord(W - R), y1: coord(H - B), y2: coord(H - B) }));
    this.g.titles.replaceChildren();
    const xl = this.getAttribute("x-label");
    if (xl) this.g.titles.appendChild(Object.assign(svgEl("text", { class: "axis-title", x: coord(W - R), y: coord(H - 4), "text-anchor": "end" }), { textContent: xl }));
    if (yl) this.g.titles.appendChild(Object.assign(svgEl("text", { class: "axis-title", x: coord(L - 40), y: coord(T - 10) }), { textContent: yl }));

    // Marks: area grows with size, so the radius grows with its square root.
    const sizes = items.map((i) => i.size).filter((s): s is number => s !== null && s > 0);
    const sMax = sizes.length ? Math.max(...sizes) : 0;
    const rMax = Math.min(MAX_RADIUS, Math.max(2, num(this, "size-max", 9)));
    const radius = (it: Item) => (it.size === null || sMax === 0 ? 3 : Math.max(1.5, rMax * Math.sqrt(Math.max(0, it.size) / sMax)));
    this.g.marks.replaceChildren(
      ...series.filter((s) => !s.hidden).map((s) => {
        const grp = svgEl("g", { class: "item series", "data-id": s.id });
        const mark = s.mark as MarkShape;
        const d = items.filter((it) => it.series === s.id).map((it) => markPath(mark, sx(it.x), sy(it.y), radius(it))).join("");
        if (d) grp.appendChild(svgEl("path", { class: markFilled(mark) ? "mark" : "mark mark--stroke", d }));
        return grp;
      }),
    );

    const clip = this.root.querySelector("clipPath rect")!;
    for (const [k, v] of Object.entries({ x: L, y: T, width: W - L - R, height: H - B - T })) clip.setAttribute(k, coord(v));
    const fit = this.hasAttribute("fit") ? linearFit(items) : null;
    this.g.fit.replaceChildren();
    if (fit) {
      const [a, b] = sx.domain;
      this.g.fit.appendChild(svgEl("path", { class: "fit", d: `M${coord(sx(a), 1)} ${coord(sy(fit.intercept + fit.slope * a), 1)}L${coord(sx(b), 1)} ${coord(sy(fit.intercept + fit.slope * b), 1)}` }));
    }

    const legend = this.getAttribute("legend");
    if (legend === "on" || (legend !== "off" && series.length > 1)) renderLegend(this.els.legend, series, P);
    else this.els.legend.replaceChildren();

    if (this.readIdx >= items.length) this.readIdx = -1;
    this.view = { items, sx, sy };
    this.drawReading(series, sx, sy, radius, type, span, L, H - B);

    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    const xName = xl ?? "x";
    const yName = yl ?? "y";
    const extra = [
      dropped ? `${dropped} without a reading` : "",
      fit ? `fit slope ${formatNumber(this, fit.slope * (type === "time" ? 864e5 : 1))}${type === "time" ? " per day" : ""}` : "",
      series.some((s) => s.hidden) ? `${series.filter((s) => s.hidden).length} hidden` : "",
    ].filter(Boolean);
    this.plot.setAttribute("aria-label", items.length
      ? `${head}${items.length} items, ${xName} against ${yName}${extra.length ? `; ${extra.join("; ")}` : ""}${stateNote(this)}`
      : `${head}no data${stateNote(this)}`);
  }

  private drawReading(
    series: ChartSeries[], sx: (v: number) => number, sy: (v: number) => number, radius: (it: Item) => number,
    type: XType, span: number, left: number, bottom: number,
  ): void {
    const g = this.g.reading;
    g.replaceChildren();
    const it = this.view!.items[this.readIdx];
    if (!it) {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
      return;
    }
    const [px, py] = [sx(it.x), sy(it.y)];
    g.append(
      svgEl("line", { class: "reading-line", x1: coord(left), x2: coord(px, 1), y1: coord(py, 1), y2: coord(py, 1) }),
      svgEl("line", { class: "reading-line", x1: coord(px, 1), x2: coord(px, 1), y1: coord(py, 1), y2: coord(bottom) }),
      svgEl("path", { class: "reading-dot", d: markPath(it.mark, px, py, radius(it) + 1.5) }),
    );
    const unit = this.getAttribute("unit");
    const group = series.length > 1 ? series.find((s) => s.id === it.series)?.label : "";
    const text = [
      [it.label, group].filter(Boolean).join(", "),
      `${this.getAttribute("x-label") ?? "x"} ${formatX(this, it.x, type, span)}`,
      `${this.getAttribute("y-label") ?? "y"} ${formatNumber(this, it.y)}${unit ? ` ${unit}` : ""}`,
      it.size === null ? "" : `size ${formatNumber(this, it.size)}`,
    ].filter(Boolean).join(", ");
    this.els.values.textContent = text || NO_DATA;
    setActiveOption(this.plot, this.option, `item-${this.readIdx}`, text);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-scatter": TalosScatter;
  }
}
