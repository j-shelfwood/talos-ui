import { STATE_ATTRS, syncState, releaseState, bandShown } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, emitBand, num, upgradeProps } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import { clamp } from "../util";
import { CHART_HOST_CSS, MAX_ITEMS, MOTION_ATTRS, SERIES_CSS, chartItems, motionCss, seriesClass, syncMotion } from "./chart";

/** One drawn column. */
interface Column {
  label: string;
  kind: "up" | "down" | "total";
  /** The step (for up/down) or the running total (for total); NaN is no data. */
  value: number;
  from: number;
  to: number;
}

/**
 * <talos-waterfall> — how steps add up to a total. Each step floats from the
 * running total before it to the one after; increases are solid, decreases
 * hatched, totals outlined from zero, so direction reads without colour. A
 * thin level line carries each running total across to the next column.
 *
 *   - STEPS   `.items` (imperative) — `[{ label, value }]` steps; an item with
 *             `total: true` is a subtotal column (its value is ignored, the
 *             running total is drawn). A final total column always closes it.
 *   - HONEST  a step with no value reads `—`, and every total after it is no
 *             data: the sum is unknown, so it is not drawn or banded.
 *   - BAND    the final total is the one reading: it takes the band colour
 *             from warn/crit, emits `talos:band`, and the readout leads with
 *             ▲ / ■ on a warning or critical band.
 *   - FIT     a value label is never cut mid-number: when one is wider than
 *             its column the labels read compact (€11.2K), and when that still
 *             does not fit only the totals keep a label, or the final total
 *             alone when totals collide (`data-fit` on the plot: absent,
 *             `compact`, `totals`, `final`). Refits on resize.
 *
 * Attributes:
 *   total-label  label of the closing column          (default "Total")
 *   min / max    scale ends   (default levels with 0) (range 0..20000 step 100)
 *   warn / crit  band thresholds for the total        (optional)
 *   invert       low = bad                            (flag)
 *   label        caption above the chart              (optional)
 *   unit         appended to each value               (optional)
 *   static       columns jump, no tween               (flag)
 *   duration     tween in ms  (default --talos-dur-mid) (range 0..2000 step 50)
 */
export class TalosWaterfall extends elementBase() {
  static get observedAttributes(): string[] {
    return ["total-label", "min", "max", "warn", "crit", "invert", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private readout: HTMLElement;
  private plot: HTMLElement;
  private _items: ArrayLike<unknown> = [];
  private cols: Column[] = [];
  private resize: ResizeObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          ${CHART_HOST_CSS}
          --_c: var(--_ink);
          --_col-h: 8rem;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
        }
        [part~="readout"] { font-weight: 300; font-variant-numeric: tabular-nums; line-height: 1;
          font-size: calc(1.1rem * var(--talos-type-scale, 1)); color: var(--_c); }
        .plot { display: flex; gap: 0.5rem; align-items: stretch; }
        .col { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 0.3rem; }
        .val, .name { font-size: calc(0.62rem * var(--talos-type-scale, 1)); font-variant-numeric: tabular-nums;
          white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
        .val { text-overflow: clip; }
        .plot[data-fit="totals"] .col:not([data-kind="total"]) .val,
        .plot[data-fit="final"] .col:not(:last-child) .val { visibility: hidden; }
        .plot:is([data-fit="totals"], [data-fit="final"]) .val { overflow: visible; max-width: none; }
        .plot:is([data-fit="totals"], [data-fit="final"]) .col:last-child .val { align-self: flex-end; }
        .name { color: var(--_muted); letter-spacing: 0.06em; }
        .track { position: relative; width: 100%; height: var(--_col-h); }
        .bar { position: absolute; left: 0; right: 0; bottom: calc(var(--_a, 0) * 100%); height: calc(var(--_f, 0) * 100%); }
        .col[data-kind="total"] .bar { background: transparent; box-shadow: inset 0 0 0 1.5px var(--_tc, var(--_ink)); }
        .col[data-kind="total"]:last-child .bar { --_tc: var(--_c); }
        .level { position: absolute; left: 0; right: calc(-0.5rem - 1px); height: 0; bottom: calc(var(--_l, 0) * 100%);
          border-top: 1px dashed var(--_muted); opacity: 0.6; }
        .col:last-child .level, .col[data-nodata] .level { display: none; }
        .col[data-nodata] .bar { display: none; }
        ${SERIES_CSS}
        ${motionCss(".bar", ["bottom", "height"])}
        ${motionCss(".level", ["bottom"])}
        ${BAND_CUE_CSS}
      </style>
      <div class="head"><span part="caption"></span><span part="readout"></span></div>
      <div class="plot" part="plot"></div>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.readout = this.root.querySelector('[part~="readout"]')!;
    this.plot = this.root.querySelector(".plot")!;
  }

  /** The steps: `[{ label, value }]`, `{ label, total: true }` for a subtotal. */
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
    if (typeof ResizeObserver === "function") {
      this.resize ??= new ResizeObserver(() => this.fitValues());
      this.resize.observe(this.plot);
    }
  }
  disconnectedCallback(): void {
    releaseState(this);
    this.resize?.disconnect();
  }
  attributeChangedCallback(): void {
    this.render();
  }

  private valueText(v: number, signed = false, compact = false): string {
    const text = formatNumber(this, v, { compact });
    const unit = this.getAttribute("unit");
    const sign = signed && v > 0 ? "+" : "";
    return Number.isFinite(v) && unit ? `${sign}${text} ${unit}` : `${sign}${text}`;
  }

  /** Steps and totals in order; a running total that met a step without data is NaN from then on. */
  private columns(): Column[] {
    const items = chartItems(this._items, MAX_ITEMS - 1);
    const cols: Column[] = [];
    let run = 0;
    for (const it of items) {
      if (it.src.total === true) {
        cols.push({ label: it.label, kind: "total", value: run, from: 0, to: run });
        continue;
      }
      const next = run + it.value;
      cols.push({ label: it.label, kind: it.value < 0 ? "down" : "up", value: it.value, from: run, to: next });
      run = next;
    }
    if (items.length) cols.push({ label: this.getAttribute("total-label") || "Total", kind: "total", value: run, from: 0, to: run });
    return cols;
  }

  /**
   * Writes the column value labels in the widest form every one of them fits:
   * full, then compact, then the totals only. Unmeasurable (not laid out):
   * full text.
   */
  private fitValues(): void {
    const vals = [...this.plot.querySelectorAll<HTMLElement>(".val")];
    const fits = () => vals.every((v) => v.scrollWidth <= v.clientWidth + 0.5);
    delete this.plot.dataset.fit;
    let fit = "";
    for (const mode of ["", "compact"]) {
      fit = mode;
      this.cols.forEach((c, i) => {
        if (vals[i]) vals[i].textContent = this.valueText(c.value, c.kind !== "total", mode === "compact");
      });
      if (this.plot.clientWidth === 0 || fits()) break;
      fit = "totals";
    }
    if (fit === "totals") {
      // Totals spill into their hidden neighbours; two that still collide leave the final total alone.
      this.plot.dataset.fit = fit;
      const boxes = this.cols.flatMap((c, i) => (c.kind === "total" && vals[i] ? [vals[i].getBoundingClientRect()] : []));
      if (boxes.some((b, i) => i > 0 && b.left < boxes[i - 1].right)) fit = "final";
    }
    if (fit) this.plot.dataset.fit = fit;
    else delete this.plot.dataset.fit;
  }

  private render(): void {
    const cols = this.columns();
    const total = cols.length ? cols[cols.length - 1].value : NaN;
    const hasData = cols.some((c) => c.kind !== "total" && Number.isFinite(c.value));
    const state = syncState(this, this.root, { hasData, rerender: () => this.render() });
    syncMotion(this, this.plot);

    const band = Number.isFinite(total) && bandShown(state) ? bandOf(this, total) : null;
    if (band && band !== "nominal") this.style.setProperty("--_c", `var(${bandColorVar(band)})`);
    else this.style.removeProperty("--_c");
    emitBand(this, band, total);

    const levels = cols.flatMap((c) => [c.from, c.to]).filter(Number.isFinite);
    const lo = num(this, "min", Math.min(0, ...levels));
    let hi = num(this, "max", Math.max(0, ...levels));
    if (hi <= lo) hi = lo + 1;
    const frac = (v: number) => (clamp(v, lo, hi) - lo) / (hi - lo);

    const nodes = this.plot.children;
    cols.forEach((c, i) => {
      let col = nodes[i] as HTMLElement | undefined;
      if (!col) {
        col = document.createElement("div");
        col.className = "col";
        col.setAttribute("part", "column");
        col.innerHTML = `<span class="val" part="value"></span><span class="track"><span class="bar" part="bar"></span><span class="level"></span></span><span class="name" part="name"></span>`;
        this.plot.appendChild(col);
      }
      const known = Number.isFinite(c.from) && Number.isFinite(c.to);
      col.dataset.kind = c.kind;
      col.toggleAttribute("data-nodata", !known);
      const bar = col.querySelector(".bar") as HTMLElement;
      bar.className = c.kind === "total" ? "bar" : `bar ${seriesClass(c.kind === "up" ? 0 : 1)}`;
      col.style.setProperty("--_a", coord(known ? frac(Math.min(c.from, c.to)) : 0, 4));
      col.style.setProperty("--_f", coord(known ? Math.abs(frac(c.to) - frac(c.from)) : 0, 4));
      col.style.setProperty("--_l", coord(known ? frac(c.to) : 0, 4));
      (col.querySelector(".name") as HTMLElement).textContent = c.label;
    });
    for (let i = nodes.length - 1; i >= cols.length; i--) nodes[i].remove();
    this.cols = cols;
    this.fitValues();

    this.readout.textContent = this.valueText(total);
    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const steps = cols.map((c) => `${c.label} ${this.valueText(c.value, c.kind !== "total")}`);
    const word = band && band !== "nominal" ? `, ${band}` : "";
    setImageA11y(this, {
      label,
      summary: hasData ? `total ${this.valueText(total)}${word} from ${cols.length - 1} steps: ${steps.join(", ")}` : "no data",
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-waterfall": TalosWaterfall;
  }
}
