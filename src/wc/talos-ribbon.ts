import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { upgradeProps } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import {
  CHART_HOST_CSS, KEY_CSS, MOTION_ATTRS, SERIES_CSS, finite, motionCss, renderKey, seriesClass, seriesDefs,
  seriesFill, syncMotion,
} from "./chart";

/** Upper bound on series (ribbons) and on categories (columns). */
export const MAX_SERIES = 12;
export const MAX_CATEGORIES = 24;

/** One series: a label and one value per category (by position). */
export interface RibbonSeries {
  label: string;
  values: ArrayLike<number | null | undefined>;
}

const W = 160;
const H = 80;
const GAP = 0.6;

/** A placed segment: series `s` in category `c`, its rank there and its span. */
interface Segment {
  s: number;
  c: number;
  value: number;
  rank: number;
  y0: number;
  y1: number;
}

/**
 * <talos-ribbon> — ranking and total together. Each category is a column
 * stacked from its parts, largest on top, so the column height is the total
 * and the stacking order is the ranking. A ribbon joins each series from one
 * column to the next: where ribbons cross, the ranking changed. Series carry a
 * fill pattern as well as a tone, the key names them, and every column states
 * its total, so nothing rides on hue.
 *
 *   - DATA    `.categories` (imperative) — the column labels, at most
 *             MAX_CATEGORIES; `.series` — `[{ label, values }]` with one value
 *             per category, at most MAX_SERIES.
 *   - HONEST  a missing value has no segment and no ribbon to or from it, and
 *             its column total reads `—`: the parts that are known are drawn,
 *             their sum is not passed off as the total.
 *
 * Attributes:
 *   label     caption above the chart              (optional)
 *   unit      appended to each value               (optional)
 *   static    segments jump, no tween              (flag)
 *   duration  tween in ms                          (default --talos-dur-mid)
 */
export class TalosRibbon extends elementBase() {
  static get observedAttributes(): string[] {
    return ["label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private svg: SVGSVGElement;
  private gRibbons: SVGGElement;
  private gSegments: SVGGElement;
  private totals: HTMLElement;
  private key: HTMLElement;
  private _categories: ArrayLike<string> = [];
  private _series: ArrayLike<RibbonSeries> = [];

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${CHART_HOST_CSS}
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
        }
        [part~="caption"]:empty { display: none; }
        svg { display: block; width: 100%; height: auto; color: var(--_ink); overflow: visible; }
        .seg { stroke: var(--_bg); stroke-width: 0.4; }
        .ribbon { fill-opacity: 0.3; }
        .totals { display: grid; grid-template-columns: repeat(var(--_n, 1), 1fr); text-align: center;
          font-size: calc(0.62rem * var(--talos-type-scale, 1)); letter-spacing: 0.06em; }
        .totals .name { color: var(--_muted); display: block; }
        .totals .sum { font-variant-numeric: tabular-nums; }
        ${SERIES_CSS}
        ${KEY_CSS}
        ${motionCss(".seg", ["y", "height"])}
        ${motionCss(".ribbon", ["d"])}
      </style>
      <div part="caption"></div>
      <svg viewBox="0 0 ${W} ${H}" part="svg">${seriesDefs()}<g class="ribbons"></g><g class="segments"></g></svg>
      <div class="totals" part="totals"></div>
      <ul part="key"></ul>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.svg = this.root.querySelector("svg")!;
    this.gRibbons = this.root.querySelector(".ribbons")!;
    this.gSegments = this.root.querySelector(".segments")!;
    this.totals = this.root.querySelector(".totals")!;
    this.key = this.root.querySelector('[part~="key"]')!;
  }

  /** The column labels. */
  set categories(v: ArrayLike<string>) {
    this._categories = v;
    this.render();
  }
  get categories(): ArrayLike<string> {
    return this._categories;
  }

  /** The series: `[{ label, values }]`, one value per category. */
  set series(v: ArrayLike<RibbonSeries>) {
    this._series = v;
    this.render();
  }
  get series(): ArrayLike<RibbonSeries> {
    return this._series;
  }

  connectedCallback(): void {
    upgradeProps(this, ["categories", "series"]);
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
    const cats = Array.from(this._categories ?? []).slice(0, MAX_CATEGORIES).map(String);
    const series = Array.from(this._series ?? []).slice(0, MAX_SERIES).map((s, i) => ({
      label: s?.label == null ? String(i + 1) : String(s.label),
      values: cats.map((_, c) => {
        const v = finite(s?.values?.[c]);
        return Number.isFinite(v) ? v : NaN;
      }),
    }));
    const hasData = series.some((s) => s.values.some(Number.isFinite));
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    syncMotion(this, this.svg);

    // Per column: the known parts ranked largest first, and the total (NaN when a part is missing).
    const n = Math.max(1, cats.length);
    const columns = cats.map((_, c) => {
      const parts = series.map((s, i) => ({ s: i, value: s.values[c] })).filter((p) => Number.isFinite(p.value) && p.value > 0);
      parts.sort((a, b) => b.value - a.value || a.s - b.s);
      const complete = series.every((s) => Number.isFinite(s.values[c]));
      const known = parts.reduce((a, p) => a + p.value, 0);
      return { parts, known, total: complete ? series.reduce((a, s) => a + Math.max(0, s.values[c]), 0) : NaN };
    });
    const peak = Math.max(0, ...columns.map((col) => col.known));
    const scale = peak > 0 ? H / peak : 0;
    const slot = W / n;
    const cw = slot * 0.55;
    const colX = (c: number) => c * slot + (slot - cw) / 2;

    const segs: Segment[] = [];
    columns.forEach((col, c) => {
      let y = H - col.known * scale;
      col.parts.forEach((p, rank) => {
        const h = p.value * scale;
        segs.push({ s: p.s, c, value: p.value, rank: rank + 1, y0: y, y1: y + h });
        y += h;
      });
    });
    const at = new Map(segs.map((g) => [`${g.s}:${g.c}`, g]));

    this.reconcile(this.gSegments, segs.length, (r, k) => {
      const g = segs[k];
      r.setAttribute("class", "seg");
      r.setAttribute("part", "segment");
      r.setAttribute("x", coord(colX(g.c)));
      r.setAttribute("y", coord(g.y0 + GAP / 2));
      r.setAttribute("width", coord(cw));
      r.setAttribute("height", coord(Math.max(0, g.y1 - g.y0 - GAP)));
      r.setAttribute("fill", seriesFill(g.s));
      r.setAttribute("data-series", String(g.s));
      r.setAttribute("data-rank", String(g.rank));
    }, "rect");

    const ribbons: Array<{ a: Segment; b: Segment }> = [];
    for (const g of segs) {
      const next = at.get(`${g.s}:${g.c + 1}`);
      if (next) ribbons.push({ a: g, b: next });
    }
    this.reconcile(this.gRibbons, ribbons.length, (p, k) => {
      const { a, b } = ribbons[k];
      const xr = colX(a.c) + cw;
      const xl = colX(b.c);
      const mx = (xr + xl) / 2;
      const [ya, yb, yc, yd] = [a.y0 + GAP / 2, a.y1 - GAP / 2, b.y0 + GAP / 2, b.y1 - GAP / 2].map((v) => coord(v));
      p.setAttribute("class", "ribbon");
      p.setAttribute("part", "ribbon");
      p.setAttribute("fill", seriesFill(a.s));
      p.setAttribute("data-series", String(a.s));
      p.setAttribute(
        "d",
        `M${coord(xr)} ${ya}C${coord(mx)} ${ya} ${coord(mx)} ${yc} ${coord(xl)} ${yc}` +
          `L${coord(xl)} ${yd}C${coord(mx)} ${yd} ${coord(mx)} ${yb} ${coord(xr)} ${yb}Z`,
      );
    }, "path");

    this.totals.style.setProperty("--_n", String(n));
    this.totals.replaceChildren(
      ...cats.map((name, c) => {
        const cell = document.createElement("span");
        cell.setAttribute("part", "total");
        cell.innerHTML = `<span class="name"></span><span class="sum"></span>`;
        (cell.firstElementChild as HTMLElement).textContent = name;
        (cell.lastElementChild as HTMLElement).textContent = this.valueText(columns[c].total);
        return cell;
      }),
    );
    renderKey(this.key, series.map((s, i) => ({ swatch: seriesClass(i), label: s.label, text: "" })));

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const summary = hasData
      ? cats
          .map((name, c) => {
            const ranked = columns[c].parts.map((p, r) => `${r + 1} ${series[p.s].label} ${this.valueText(p.value)}`);
            const missing = series.filter((s) => !Number.isFinite(s.values[c])).map((s) => `${s.label} —`);
            return `${name} total ${this.valueText(columns[c].total)}: ${[...ranked, ...missing].join(", ")}`;
          })
          .join("; ")
      : "no data";
    setImageA11y(this, { label, summary });
  }

  /** Keep exactly `count` children of `tag` in `g` (reused by index so they tween), then update each. */
  private reconcile<K extends "rect" | "path">(g: SVGGElement, count: number, update: (el: SVGElementTagNameMap[K], k: number) => void, tag: K): void {
    while (g.children.length > count) g.lastElementChild!.remove();
    while (g.children.length < count) g.appendChild(document.createElementNS("http://www.w3.org/2000/svg", tag));
    for (let k = 0; k < count; k++) update(g.children[k] as SVGElementTagNameMap[K], k);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-ribbon": TalosRibbon;
  }
}
