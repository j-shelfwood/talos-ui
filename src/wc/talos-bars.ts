import { STATE_ATTRS, syncState, releaseState, bandShown } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, bandColorVar, bandCue, bandOf, num, upgradeProps, type Band } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import { clamp } from "../util";
import { CHART_HOST_CSS, MAX_ITEMS, MOTION_ATTRS, chartItems, hasReading, motionCss, syncMotion, type ChartItem } from "./chart";

/**
 * <talos-bars> — amounts per category as bars: a bar chart, or with `ranked` a
 * ranked list (rank, label, bar, value per row, largest first). Bar length is
 * the value against a shared scale from zero; bar colour is that bar's band,
 * and a warning or critical bar also leads its value with ▲ or ■, so the band
 * reads without colour.
 *
 *   - ITEMS   `.items` (imperative) — `[{ label, value }]`, at most MAX_ITEMS.
 *             A missing value reads `—` with no bar, never a 0-length bar
 *             that looks like a reading of zero.
 *   - SCALE   from `min` to `max`; each defaults to the data range including 0,
 *             so negative values grow left (or down) from the zero line.
 *
 * Attributes:
 *   orientation  {"horizontal" | "vertical"} bar direction (default horizontal)
 *   ranked       sort largest first and show the rank column (flag)
 *   min / max    scale ends; absent: the data range with 0
 *                (range -1000..1000 step 1)
 *   warn / crit  per-bar band thresholds            (optional)
 *   invert       low = bad                          (flag)
 *   label        caption above the chart            (optional)
 *   unit         appended to each value             (optional)
 *   static       bars jump to new lengths, no tween (flag)
 *   duration     bar tween in ms        (default --talos-dur-mid) (range 0..2000 step 50)
 */
export class TalosBars extends elementBase() {
  static get observedAttributes(): string[] {
    return ["orientation", "ranked", "min", "max", "warn", "crit", "invert", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private plot: HTMLElement;
  private _items: ArrayLike<unknown> = [];

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          ${CHART_HOST_CSS}
          display: block;
          --_bar-h: 0.5rem;
          --_col-h: 8rem;
        }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
          margin-bottom: 0.5rem;
        }
        [part~="caption"]:empty { display: none; }
        .plot { display: grid; grid-template-columns: auto minmax(4rem, 1fr) auto; gap: 0.4rem 0.75rem; align-items: center; }
        :host([ranked]) .plot { grid-template-columns: auto auto minmax(4rem, 1fr) auto; }
        .row { display: contents; }
        .rank, .name, .val {
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .rank { display: none; color: var(--_muted); text-align: end; }
        :host([ranked]) .rank { display: block; }
        .name { color: var(--_muted); letter-spacing: 0.06em; overflow: hidden; text-overflow: ellipsis; }
        .val { text-align: end; color: var(--_c, var(--_ink)); }
        .track { position: relative; height: var(--_bar-h); background: var(--_edge);
          clip-path: polygon(0 0, 100% 0, 100% 100%, 4px 100%, 0 calc(100% - 4px)); }
        .bar { position: absolute; top: 0; bottom: 0; left: calc(var(--_a, 0) * 100%); width: calc(var(--_f, 0) * 100%);
          background: var(--_c, var(--_ink)); }
        .zero { position: absolute; top: -2px; bottom: -2px; width: 1px; left: calc(var(--_z, 0) * 100%); background: var(--_ink); opacity: 0.45; }
        :host([orientation="vertical"]) .plot { display: flex; align-items: stretch; gap: 0.5rem; }
        :host([orientation="vertical"]) .row { display: flex; flex: 1 1 0; min-width: 0; flex-direction: column; align-items: center; gap: 0.3rem; }
        :host([orientation="vertical"]) .rank { order: 0; }
        :host([orientation="vertical"]) .val { order: 1; text-align: center; }
        :host([orientation="vertical"]) .track { order: 2; width: 100%; height: var(--_col-h);
          clip-path: polygon(0 0, 100% 0, 100% 100%, 4px 100%, 0 calc(100% - 4px)); }
        :host([orientation="vertical"]) .bar { left: 0; right: 0; width: auto; top: auto;
          bottom: calc(var(--_a, 0) * 100%); height: calc(var(--_f, 0) * 100%); }
        :host([orientation="vertical"]) .zero { left: -2px; right: -2px; top: auto; width: auto; height: 1px; bottom: calc(var(--_z, 0) * 100%); }
        :host([orientation="vertical"]) .name { order: 3; max-width: 100%; }
        ${motionCss(".bar", ["width", "height", "left", "bottom", "background-color"])}
      </style>
      <div part="caption"></div>
      <div class="plot" part="plot"></div>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.plot = this.root.querySelector(".plot")!;
  }

  /** The bars: `[{ label, value }]`. */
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

  /** The items in display order: as given, or largest first with no data last when ranked. */
  private ordered(): ChartItem[] {
    const items = chartItems(this._items, MAX_ITEMS);
    if (!this.hasAttribute("ranked")) return items;
    return items
      .map((it, i) => ({ it, i }))
      .sort((a, b) => {
        const fa = Number.isFinite(a.it.value), fb = Number.isFinite(b.it.value);
        if (fa !== fb) return fa ? -1 : 1;
        return (fa ? b.it.value - a.it.value : 0) || a.i - b.i;
      })
      .map((x) => x.it);
  }

  /** The value as text with the unit; no data reads `—` without a unit. */
  private valueText(v: number): string {
    const text = formatNumber(this, v);
    const unit = this.getAttribute("unit");
    return Number.isFinite(v) && unit ? `${text} ${unit}` : text;
  }

  private render(): void {
    const items = this.ordered();
    const state = syncState(this, this.root, { hasData: hasReading(items), rerender: () => this.render() });
    syncMotion(this, this.plot);
    const showBand = bandShown(state);

    const finiteVals = items.map((it) => it.value).filter(Number.isFinite);
    const lo = num(this, "min", Math.min(0, ...finiteVals));
    let hi = num(this, "max", Math.max(0, ...finiteVals));
    if (hi <= lo) hi = lo + 1;
    const span = hi - lo;
    const zero = clamp(0, lo, hi);
    const frac = (v: number) => (v - lo) / span;

    const rows = this.plot.children;
    items.forEach((it, i) => {
      let row = rows[i] as HTMLElement | undefined;
      if (!row) {
        row = document.createElement("div");
        row.className = "row";
        row.setAttribute("part", "row");
        row.innerHTML = `<span class="rank" part="rank"></span><span class="name" part="name"></span><span class="track" part="track"><span class="bar" part="bar"></span><span class="zero"></span></span><span class="val" part="value"></span>`;
        this.plot.appendChild(row);
      }
      const has = Number.isFinite(it.value);
      const band: Band | null = has ? bandOf(this, it.value) : null;
      const v = has ? clamp(it.value, lo, hi) : zero;
      row.style.setProperty("--_a", coord(frac(Math.min(v, zero)), 4));
      row.style.setProperty("--_f", coord(Math.abs(frac(v) - frac(zero)), 4));
      row.style.setProperty("--_z", coord(frac(zero), 4));
      if (band && band !== "nominal" && showBand) row.style.setProperty("--_c", `var(${bandColorVar(band)})`);
      else row.style.removeProperty("--_c");
      row.toggleAttribute("data-nodata", !has);
      if (band) row.setAttribute("data-band", band);
      else row.removeAttribute("data-band");
      (row.querySelector(".rank") as HTMLElement).textContent = String(i + 1);
      (row.querySelector(".name") as HTMLElement).textContent = it.label;
      (row.querySelector(".val") as HTMLElement).textContent = (showBand ? bandCue(band) : "") + this.valueText(it.value);
    });
    for (let i = rows.length - 1; i >= items.length; i--) rows[i].remove();

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const ranked = this.hasAttribute("ranked");
    const parts = items.map((it, i) => {
      const band = Number.isFinite(it.value) ? bandOf(this, it.value) : null;
      const word = band && band !== "nominal" && showBand ? ` ${band}` : "";
      return `${ranked ? `${i + 1}. ` : ""}${it.label} ${this.valueText(it.value)}${word}`;
    });
    setImageA11y(this, {
      label,
      summary: items.length ? `${ranked ? "ranked " : ""}${items.length} bars: ${parts.join(", ")}` : "no data",
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-bars": TalosBars;
  }
}
