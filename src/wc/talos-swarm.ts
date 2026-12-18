/**
 * <talos-swarm> — every item as one dot along a value axis (a beeswarm). Where
 * <talos-histogram> counts items into bins, the swarm keeps each one: a dense
 * stretch piles dots up and down from the centre line, a lone outlier sits by
 * itself, and every dot can be read.
 *
 *   - LAYOUT   dots keep their exact x; each takes the free spot nearest the
 *              centre line, so the pile's height is the local density. The
 *              view grows taller when the pile needs it, never overlapping dots.
 *   - GROUPS   an item's `group` picks its mark shape (circle, square, triangle…),
 *              named in the legend, so groups read without colour.
 *   - MEDIAN   a rule at the median, labelled with its value.
 *   - GAPS     an item without a finite value has no place on the axis; it is
 *              left out and counted in the summary, never drawn at 0.
 *   - READING  hover picks the nearest dot; focus the plot and use the arrows
 *              (one dot, in value order), PageUp/PageDown (ten), Home/End;
 *              the option names the dot.
 *
 * Attributes:
 *   data           values, comma/space separated (when `.items` is unset)
 *   min / max      axis domain       (default auto, nice) (range -1000..1000 step 1)
 *   radius         dot radius in px        (default 3.5) (range 1..10 step 0.5)
 *   legend         {"auto" | "on" | "off"} group legend; auto: on with two or more
 *                  groups                                       (default auto)
 *   width / height viewBox size in px; height grows to fit
 *                  (default 480 / 120) (range 80..1200 step 20)
 *   label          caption
 *   unit           appended to values
 *
 * Properties: `.items` ({ value, label?, group? }[], at most MAX_ITEMS).
 * Events: `talos:hover` {index, value, label, group} when the reading moves;
 * `talos:select` {id, visible} on a legend toggle.
 */
import { num, upgradeProps } from "./bands";
import { MAX_SERIES, toY, type ChartSeries } from "./chart-series";
import { markFilled, markPath, MARK_SHAPES, type MarkShape } from "./chart-marks";
import { linearScale, niceDomain, niceTicks } from "./chart-scale";
import { quantile } from "./chart-stats";
import { stepIndex } from "./chart-reading";
import { CHART_CSS, renderLegend, renderTicks, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber } from "./format";
import { parseNumberList } from "./parse";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on dots: the layout is quadratic in the dots of one pile. */
export const MAX_ITEMS = 2000;
/** Upper bound on `radius` in px. */
export const MAX_RADIUS = 12;
/** Prefix of the pattern ids the legend swatches reference. */
const P = "sw";

/** One item as a consumer passes it. */
export interface SwarmItemInput {
  value: unknown;
  label?: string;
  group?: string;
}

interface Dot {
  value: number;
  label: string;
  group: string;
  mark: MarkShape;
  /** Offset from the centre line in px, after layout. */
  dy: number;
}

/**
 * Beeswarm layout: for dots sorted by x (px), each gets the offset from the
 * centre line nearest 0 at which it overlaps no dot already placed. Dots are
 * `2r + gap` apart centre to centre.
 */
export function swarmOffsets(xs: readonly number[], r: number, gap = 0.6): number[] {
  const d = 2 * r + gap;
  const placed: { x: number; y: number }[] = [];
  const out: number[] = [];
  let from = 0;
  for (const x of xs) {
    while (from < placed.length && placed[from].x < x - d) from++;
    const near = placed.slice(from);
    const candidates = [0];
    for (const p of near) {
      const h = Math.sqrt(Math.max(0, d * d - (x - p.x) ** 2));
      candidates.push(p.y + h, p.y - h);
    }
    candidates.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
    const y = candidates.find((c) => near.every((p) => (p.x - x) ** 2 + (p.y - c) ** 2 >= d * d - 1e-6)) ?? 0;
    placed.push({ x, y });
    out.push(y);
  }
  return out;
}

export class TalosSwarm extends elementBase() {
  static get observedAttributes(): string[] {
    return ["data", "min", "max", "radius", "legend", "width", "height", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"axis" | "median" | "dots" | "reading", SVGGElement>;
  private els: Record<"caption" | "values" | "legend", HTMLElement>;
  private _items: SwarmItemInput[] | null = null;
  private hiddenIds = new Set<string>();
  private readIdx = -1;
  private view: { dots: Dot[]; sx: (v: number) => number; cy: number } | null = null;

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
        .dots .mark { fill-opacity: 0.55; }
        .median { stroke: var(--_fg); stroke-width: 1; stroke-dasharray: 2 2; opacity: 0.7; }
        .median-label { fill: var(--_muted); font-size: 8px; }
      </style>
      <div class="head"><span part="caption"></span></div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <g class="axis" part="axis"></g>
          <g class="median-layer" part="median"></g>
          <g class="dots" part="dots"></g>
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
    this.g = { axis: q(".axis"), median: q(".median-layer"), dots: q(".dots"), reading: q(".reading") };
    this.els = { caption: q("[part~='caption']"), values: q("[part~='values']"), legend: q("[part~='legend']") };
  }

  /** The items; each `{ value, label, group }`. */
  get items(): SwarmItemInput[] | null {
    return this._items;
  }
  set items(v: SwarmItemInput[] | null) {
    this._items = v;
    this.readIdx = -1;
    this.render();
  }

  connectedCallback(): void {
    upgradeProps(this, ["items"]);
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
    const d = this.view?.dots[i];
    if (d) {
      this.dispatchEvent(new CustomEvent("talos:hover", {
        detail: { index: i, value: d.value, label: d.label, group: d.group }, bubbles: true, composed: true,
      }));
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    const next = e.key === "Escape" ? -1 : stepIndex(e.key, this.readIdx, this.view?.dots.length ?? 0);
    if (next === null) return;
    e.preventDefault();
    this.setReading(next);
  };

  private onBlur = (): void => this.setReading(-1);

  private onPointerMove = (e: PointerEvent): void => {
    const p = svgPoint(this.svg, e);
    const v = this.view;
    if (!p || !v || !v.dots.length) return;
    let best = 0;
    let bestD = Infinity;
    v.dots.forEach((d, i) => {
      const dist = (v.sx(d.value) - p.x) ** 2 + (v.cy + d.dy - p.y) ** 2;
      if (dist < bestD) [best, bestD] = [i, dist];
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

  /** Items with a value, their groups as legend series, and how many had no value. */
  private collect(): { dots: Dot[]; groups: ChartSeries[]; dropped: number; overflow: number } {
    const raw: SwarmItemInput[] = this._items ?? parseNumberList(this.getAttribute("data")).map((value) => ({ value }));
    const groups: ChartSeries[] = [];
    const dots: Dot[] = [];
    let dropped = 0;
    let overflow = 0;
    for (const it of raw.slice(0, MAX_ITEMS)) {
      const value = toY(it?.value);
      if (value === null) {
        dropped++;
        continue;
      }
      const name = it.group ?? "";
      let g = groups.find((s) => s.id === name);
      if (!g && groups.length < MAX_SERIES) {
        const i = groups.length;
        g = {
          id: name, label: name || "Items", points: [], kind: "line", axis: "left", mark: MARK_SHAPES[i % MARK_SHAPES.length],
          pattern: "solid", dash: "", ghost: false, hidden: this.hiddenIds.has(name), index: i,
        };
        groups.push(g);
      }
      if (!g) overflow++;
      if (!g || g.hidden) continue;
      dots.push({ value, label: it.label ?? "", group: name, mark: g.mark as MarkShape, dy: 0 });
    }
    dots.sort((a, b) => a.value - b.value);
    return { dots, groups, dropped, overflow };
  }

  private render(): void {
    const W = Math.max(120, num(this, "width", 480));
    const { dots, groups, dropped, overflow } = this.collect();
    syncState(this, this.root, { hasData: dots.length > 0, rerender: () => this.render() });
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    const L = 14, R = 14, T = 12, B = 22;
    const r = Math.min(MAX_RADIUS, Math.max(1, num(this, "radius", 3.5)));
    const vals = dots.map((d) => d.value);
    const [n0, n1] = vals.length ? niceDomain(vals[0], vals[vals.length - 1]) : [0, 1];
    const sx = linearScale([num(this, "min", n0), num(this, "max", n1)], [L, W - R]);
    const offsets = swarmOffsets(dots.map((d) => sx(d.value)), r);
    dots.forEach((d, i) => (d.dy = offsets[i]));
    const reach = offsets.reduce((m, y) => Math.max(m, Math.abs(y)), 0) + r + 2;
    const H = Math.max(Math.max(40, num(this, "height", 120)), T + B + 2 * reach);
    const cy = T + (H - T - B) / 2;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);

    renderTicks(this.g.axis, niceTicks(sx.domain[0], sx.domain[1], Math.max(2, Math.floor(W / 80))).map((v) => ({ value: v, pos: sx(v), text: formatNumber(this, v) })), "bottom", H - B, [T, H - B]);
    this.g.axis.prepend(svgEl("line", { class: "axisline", x1: coord(L), x2: coord(W - R), y1: coord(cy, 1), y2: coord(cy, 1) }));

    this.g.dots.replaceChildren(
      ...groups.filter((g) => !g.hidden).map((g) => {
        const mark = g.mark as MarkShape;
        const d = dots.filter((t) => t.group === g.id).map((t) => markPath(mark, sx(t.value), cy + t.dy, r)).join("");
        const grp = svgEl("g", { class: "series", "data-id": g.id });
        if (d) grp.appendChild(svgEl("path", { class: markFilled(mark) ? "mark" : "mark mark--stroke", d }));
        return grp;
      }),
    );

    const median = quantile(vals, 0.5);
    this.g.median.replaceChildren();
    if (Number.isFinite(median)) {
      const x = coord(sx(median), 1);
      this.g.median.append(
        svgEl("line", { class: "median", x1: x, x2: x, y1: coord(T - 4), y2: coord(H - B) }),
        Object.assign(svgEl("text", { class: "median-label", x, y: coord(T - 5), "text-anchor": "middle" }), { textContent: `median ${formatNumber(this, median)}` }),
      );
    }

    const legend = this.getAttribute("legend");
    if (legend === "on" || (legend !== "off" && groups.length > 1)) renderLegend(this.els.legend, groups, P);
    else this.els.legend.replaceChildren();

    if (this.readIdx >= dots.length) this.readIdx = -1;
    this.view = { dots, sx, cy };
    this.drawReading(groups, r);

    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    const unit = this.getAttribute("unit");
    const u = unit ? ` ${unit}` : "";
    const extra = [
      dropped ? `${dropped} without a value` : "",
      overflow ? `${overflow} in groups past the first ${MAX_SERIES}` : "",
      groups.some((g) => g.hidden) ? `${groups.filter((g) => g.hidden).length} groups hidden` : "",
    ].filter(Boolean);
    this.plot.setAttribute("aria-label", dots.length
      ? `${head}${dots.length} items from ${formatNumber(this, vals[0])}${u} to ${formatNumber(this, vals[vals.length - 1])}${u}, median ${formatNumber(this, median)}${u}${extra.length ? `; ${extra.join("; ")}` : ""}${stateNote(this)}`
      : `${head}no data${stateNote(this)}`);
  }

  private drawReading(groups: ChartSeries[], r: number): void {
    const g = this.g.reading;
    g.replaceChildren();
    const v = this.view!;
    const d = v.dots[this.readIdx];
    if (!d) {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
      return;
    }
    const x = v.sx(d.value);
    g.append(
      svgEl("line", { class: "reading-line", x1: coord(x, 1), x2: coord(x, 1), y1: coord(v.cy + d.dy, 1), y2: coord(v.cy, 1) }),
      svgEl("path", { class: "reading-dot", d: markPath(d.mark, x, v.cy + d.dy, r + 1.5) }),
    );
    const unit = this.getAttribute("unit");
    const group = groups.length > 1 ? groups.find((s) => s.id === d.group)?.label : "";
    const text = [d.label, `${formatNumber(this, d.value)}${unit ? ` ${unit}` : ""}`, group].filter(Boolean).join(", ");
    this.els.values.textContent = text;
    setActiveOption(this.plot, this.option, `dot-${this.readIdx}`, text);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-swarm": TalosSwarm;
  }
}
