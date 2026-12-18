/**
 * <talos-ridge> — the distribution of a measure in each of several groups, as
 * stacked, overlapping density curves on one shared value axis (a ridgeline
 * chart). It answers "how does the spread shift from group to group?": a peak
 * further right is a higher typical value, a wider ridge is more spread.
 *
 *   - SHAPE    each ridge is a kernel density estimate (chart-stats `density`)
 *              of its group's values over the shared axis; all ridges share one
 *              height scale, so a taller peak is a more concentrated group.
 *   - MEDIAN   a tick at each group's median; the reading names the median, the
 *              middle half (25th to 75th percentile) and the count.
 *   - GAPS     non-finite values are left out of their group; a group with no
 *              values draws no ridge and reads "no data", never a flat 0.
 *   - READING  hover a row, or focus the plot and use Up/Down (one group),
 *              PageUp/PageDown (ten), Home/End; the option names the group.
 *
 * Attributes:
 *   min / max      value axis domain  (default auto, nice) (range -1000..1000 step 1)
 *   overlap        ridge height in rows   (default 1.6) (range 0.5..4 step 0.1)
 *   row-height     px per group            (default 26) (range 12..96 step 2)
 *   width          viewBox width in px    (default 480) (range 120..1200 step 20)
 *   label          caption
 *   unit           appended to values
 *
 * Properties: `.groups` ({ id?, label, values: number[] }[], at most MAX_GROUPS).
 * Events: `talos:hover` {index, id, label, n, median, q1, q3} when the reading moves.
 */
import { num, upgradeProps } from "./bands";
import { MAX_POINTS, toY } from "./chart-series";
import { linearScale, niceDomain, niceTicks } from "./chart-scale";
import { density, quantile } from "./chart-stats";
import { stepIndex } from "./chart-reading";
import { CHART_CSS, renderTicks, setActiveOption, svgPoint } from "./chart-frame";
import { coord, FORMAT_ATTRS, formatNumber, NO_DATA } from "./format";
import { svgEl } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";

/** Upper bound on groups: one ridge and one row each. */
export const MAX_GROUPS = 40;
/** Upper bound on `overlap`, in rows. */
export const MAX_OVERLAP = 4;
/** Points sampled along each ridge. */
const SAMPLES = 96;

/** One group as a consumer passes it. */
export interface RidgeGroupInput {
  id?: string;
  label?: string;
  values?: ArrayLike<unknown>;
}

interface Group {
  id: string;
  label: string;
  values: number[];
  median: number;
  q1: number;
  q3: number;
}

/** Up/Down walk the rows top to bottom; mapped onto the frame's keyboard model. */
const ROW_KEYS: Record<string, string> = {
  ArrowDown: "ArrowRight", ArrowUp: "ArrowLeft", PageDown: "PageUp", PageUp: "PageDown", Home: "Home", End: "End",
};

export class TalosRidge extends elementBase() {
  static get observedAttributes(): string[] {
    return ["min", "max", "overlap", "row-height", "width", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private plot: HTMLElement;
  private option: HTMLElement;
  private g: Record<"axis" | "ridges", SVGGElement>;
  private els: Record<"caption" | "values", HTMLElement>;
  private _groups: RidgeGroupInput[] | null = null;
  private readIdx = -1;
  private view: { groups: Group[]; top: number; row: number } | null = null;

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
        .ridge .area { fill: var(--talos-background, #0b0c0e); }
        .ridge .shade { fill: currentColor; fill-opacity: 0.16; stroke: none; }
        .ridge .line { stroke-width: 1.25; }
        .ridge.dim { opacity: 0.4; }
        .ridge.selected .line { stroke-width: 2; }
        .ridge.selected .shade { fill-opacity: 0.32; }
        .median-tick { stroke: currentColor; stroke-width: 1.5; }
        .ridge .row-label { text-anchor: end; }
        .ridge.selected .row-label { fill: var(--_fg); }
      </style>
      <div class="head"><span part="caption"></span></div>
      <div class="plot" part="plot" role="listbox" tabindex="0">
        <svg part="svg">
          <g class="axis" part="axis"></g>
          <g class="ridges" part="ridges"></g>
        </svg>
        <div class="sr" role="option" aria-selected="true"></div>
      </div>
      <div part="values" aria-hidden="true"></div>`;
    const q = <T extends Element>(s: string) => this.root.querySelector(s) as T;
    this.svg = q("svg");
    this.plot = q(".plot");
    this.option = q(".sr");
    this.g = { axis: q(".axis"), ridges: q(".ridges") };
    this.els = { caption: q("[part~='caption']"), values: q("[part~='values']") };
  }

  /** The groups; each `{ id, label, values }`. */
  get groups(): RidgeGroupInput[] | null {
    return this._groups;
  }
  set groups(v: RidgeGroupInput[] | null) {
    this._groups = v;
    this.readIdx = -1;
    this.render();
  }

  connectedCallback(): void {
    upgradeProps(this, ["groups"]);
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
    const g = this.view?.groups[i];
    if (g) {
      this.dispatchEvent(new CustomEvent("talos:hover", {
        detail: { index: i, id: g.id, label: g.label, n: g.values.length, median: g.median, q1: g.q1, q3: g.q3 },
        bubbles: true, composed: true,
      }));
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    const mapped = ROW_KEYS[e.key];
    const next = e.key === "Escape" ? -1 : mapped ? stepIndex(mapped, this.readIdx, this.view?.groups.length ?? 0) : null;
    if (next === null) return;
    e.preventDefault();
    this.setReading(next);
  };

  private onBlur = (): void => this.setReading(-1);

  private onPointerMove = (e: PointerEvent): void => {
    const p = svgPoint(this.svg, e);
    const v = this.view;
    if (!p || !v || !v.groups.length) return;
    this.setReading(Math.max(0, Math.min(v.groups.length - 1, Math.floor((p.y - v.top) / v.row))));
  };

  private onPointerLeave = (): void => {
    if (this.root.activeElement !== this.plot) this.setReading(-1);
  };

  private collect(): Group[] {
    return (this._groups ?? []).slice(0, MAX_GROUPS).map((g, i) => {
      const raw = g?.values ?? [];
      const values: number[] = [];
      for (let j = 0; j < Math.min(raw.length, MAX_POINTS); j++) {
        const v = toY(raw[j]);
        if (v !== null) values.push(v);
      }
      values.sort((a, b) => a - b);
      return {
        id: g?.id ? String(g.id) : `g${i}`, label: g?.label ?? g?.id ?? `Group ${i + 1}`, values,
        median: quantile(values, 0.5), q1: quantile(values, 0.25), q3: quantile(values, 0.75),
      };
    });
  }

  private render(): void {
    const W = Math.max(160, num(this, "width", 480));
    const groups = this.collect();
    const hasData = groups.some((g) => g.values.length > 0);
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    this.els.caption.textContent = this.getAttribute("label") ?? "";

    const row = Math.max(10, num(this, "row-height", 26));
    const overlap = Math.min(MAX_OVERLAP, Math.max(0.2, num(this, "overlap", 1.6)));
    const L = 96, R = 14, B = 22;
    const T = Math.ceil(row * Math.max(0, overlap - 1)) + 4;
    const H = T + groups.length * row + B;
    this.svg.setAttribute("viewBox", `0 0 ${coord(W)} ${coord(H)}`);

    const all = groups.flatMap((g) => g.values);
    const [lo, hi] = all.length ? niceDomain(Math.min(...all), Math.max(...all)) : [0, 1];
    const sx = linearScale([num(this, "min", lo), num(this, "max", hi)], [L, W - R]);
    const at = Array.from({ length: SAMPLES }, (_, i) => sx.domain[0] + ((sx.domain[1] - sx.domain[0]) * i) / (SAMPLES - 1));
    const curves = groups.map((g) => (g.values.length ? density(g.values, at) : null));
    const peak = Math.max(1e-12, ...curves.flatMap((c) => c ?? []));
    const amp = row * overlap;

    renderTicks(this.g.axis, niceTicks(sx.domain[0], sx.domain[1], Math.max(2, Math.floor((W - L) / 80))).map((v) => ({ value: v, pos: sx(v), text: formatNumber(this, v) })), "bottom", H - B, [4, H - B]);
    this.g.axis.prepend(svgEl("line", { class: "axisline", x1: coord(L), x2: coord(W - R), y1: coord(H - B), y2: coord(H - B) }));

    if (this.readIdx >= groups.length) this.readIdx = -1;
    this.g.ridges.replaceChildren(
      ...groups.map((g, i) => {
        const base = T + (i + 1) * row;
        const cls = this.readIdx < 0 ? "" : i === this.readIdx ? " selected" : " dim";
        const grp = svgEl("g", { class: `ridge series${cls}`, "data-id": g.id });
        const name = svgEl("text", { class: "row-label", x: coord(L - 8), y: coord(base - 2, 1) });
        name.textContent = g.label;
        grp.appendChild(name);
        const c = curves[i];
        if (!c) {
          grp.appendChild(svgEl("line", { class: "gridline", x1: coord(L), x2: coord(W - R), y1: coord(base, 1), y2: coord(base, 1), "stroke-dasharray": "2 3" }));
          return grp;
        }
        const ys = c.map((d) => base - (d / peak) * amp);
        const top = at.map((x, k) => `${k ? "L" : "M"}${coord(sx(x), 1)} ${coord(ys[k], 1)}`).join("");
        const closed = `${top}L${coord(sx(at[at.length - 1]), 1)} ${coord(base, 1)}L${coord(sx(at[0]), 1)} ${coord(base, 1)}Z`;
        grp.append(
          svgEl("path", { class: "area", d: closed }),
          svgEl("path", { class: "shade", d: closed }),
          svgEl("path", { class: "line", d: top }),
        );
        const mx = sx(g.median);
        const my = base - (density(g.values, [g.median])[0] / peak) * amp;
        grp.appendChild(svgEl("line", { class: "median-tick", x1: coord(mx, 1), x2: coord(mx, 1), y1: coord(base, 1), y2: coord(my, 1) }));
        return grp;
      }),
    );
    this.view = { groups, top: T, row };

    const unit = this.getAttribute("unit");
    const u = (n: number) => `${formatNumber(this, n)}${unit ? ` ${unit}` : ""}`;
    const g = groups[this.readIdx];
    if (g) {
      const text = g.values.length
        ? `${g.label}: median ${u(g.median)}, middle half ${u(g.q1)} – ${u(g.q3)}, ${formatNumber(this, g.values.length)} values`
        : `${g.label}: ${NO_DATA}`;
      this.els.values.textContent = text;
      setActiveOption(this.plot, this.option, `group-${this.readIdx}`, text);
    } else {
      this.els.values.textContent = "";
      setActiveOption(this.plot, this.option, null);
    }

    const label = this.getAttribute("label");
    const head = label ? `${label}: ` : "";
    const withData = groups.filter((x) => x.values.length);
    const hiMed = withData.reduce<Group | null>((m, x) => (!m || x.median > m.median ? x : m), null);
    const loMed = withData.reduce<Group | null>((m, x) => (!m || x.median < m.median ? x : m), null);
    this.plot.setAttribute("aria-label", hasData
      ? `${head}${groups.length} groups; highest median ${hiMed!.label} ${u(hiMed!.median)}, lowest ${loMed!.label} ${u(loMed!.median)}${stateNote(this)}`
      : `${head}no data${stateNote(this)}`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-ridge": TalosRidge;
  }
}
