/**
 * <talos-stat-chart> — a number that opens into its chart. At rest it is a stat:
 * caption, the current reading of a series, its unit and band. Activate it (click,
 * Enter or Space) and it expands into the full <talos-chart> of that series,
 * replaying the line so the number is seen arriving at its value; activate again
 * to fold it back. The number is the summary, the chart is its evidence.
 *
 *   - VALUE    the last reading of the first plain series; a series with no
 *              reading shows — and no band.
 *   - BAND     warn/crit/invert on that reading, as colour and as the ▲/■ cue.
 *   - OPEN     the `open` attribute is the state; the toggle is a button with
 *              aria-expanded, and the element fires talos:open / talos:close.
 *   - MOTION   the fold and the replay run only when motion is on (`static`
 *              or reduced motion: the chart appears whole).
 *
 * Attributes:
 *   data           one series, comma/space separated (when `.series` is unset)
 *   open           the chart is shown                                  (flag)
 *   label          caption
 *   unit           appended to the number
 *   warn / crit    band thresholds on the current reading
 *   invert         low = bad                                           (flag)
 *   min / max      the chart's y domain; absent: auto, nice (range -1000..1000 step 1)
 *   x-type         number | time, passed to the chart
 *   duration       replay length in ms, passed to the chart (range 0..10000 step 100)
 *   static         no fold or replay animation                         (flag)
 *
 * Properties: `.series`, `.x` (as on <talos-chart>). Requires <talos-chart>
 * registered (the barrel and this element's per-tag entry both register it).
 */
import { BAND_CUE_CSS, BAND_TOKENS_CSS, bandColorVar, bandOf, emitBand, motionOff, upgradeProps } from "./bands";
import { lastReading, normalizeSeries, primarySeries, type ChartSeriesInput } from "./chart-frame";
import { FORMAT_ATTRS, formatNumber, formatValue, NO_DATA } from "./format";
import { parseNumberList } from "./parse";
import { replaceTextWithUnit } from "./render";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { elementBase } from "./base";
import type { TalosChart } from "./talos-chart";

/** Attributes copied onto the inner chart. */
const FORWARDED = ["data", "label", "unit", "warn", "crit", "invert", "min", "max", "x-type", "duration", "static", ...FORMAT_ATTRS, ...STATE_ATTRS] as const;

export class TalosStatChart extends elementBase() {
  static get observedAttributes(): string[] {
    return ["open", ...FORWARDED];
  }

  private root: ShadowRoot;
  private toggle: HTMLButtonElement;
  private panel: HTMLElement;
  private readout: HTMLElement;
  private caption: HTMLElement;
  private chart: TalosChart | null = null;
  private _series: ChartSeriesInput[] | null = null;
  private _x: ArrayLike<unknown> | undefined;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_c: var(--talos-foreground, #e7e9ec);
          display: block;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        [part~="toggle"] {
          all: unset; box-sizing: border-box; cursor: pointer; width: 100%;
          display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 0.25rem 1rem;
        }
        [part~="toggle"]:focus-visible { outline: 1px solid var(--talos-focus-ring, currentColor); outline-offset: 3px; }
        [part~="caption"] {
          grid-column: 1 / -1; font-size: calc(0.62rem * var(--talos-type-scale, 1)); text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em); color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        [part~="caption"]:empty { display: none; }
        [part~="readout"] { font-size: 2rem; font-weight: 300; line-height: 1; font-variant-numeric: tabular-nums; color: var(--_c); }
        .unit { font-size: 0.45em; color: var(--talos-muted-foreground, hsl(0 0% 60%)); margin-left: 0.15em; }
        .chevron { font-size: 0.7rem; color: var(--talos-muted-foreground, hsl(0 0% 60%)); }
        .chevron::before { content: "\\25B8"; display: inline-block; }
        :host([open]) .chevron::before { transform: rotate(90deg); }
        [part~="panel"] { display: grid; grid-template-rows: 0fr; }
        :host([open]) [part~="panel"] { grid-template-rows: 1fr; margin-top: 0.6rem; }
        [part~="panel"] > div { overflow: hidden; min-height: 0; }
        .animate[part~="panel"] { transition: var(--talos-still, grid-template-rows var(--talos-dur-mid, 320ms) var(--talos-ease-out, ease)); }
        .animate .chevron::before { transition: var(--talos-still, transform 180ms ease); }
        @media (prefers-reduced-motion: reduce) { [part~="panel"], .chevron::before { transition: none !important; } }
        /* The stat above already shows the caption and the number. */
        [part~="chart"]::part(caption), [part~="chart"]::part(readout) { display: none; }
        ${BAND_CUE_CSS}
      </style>
      <button type="button" part="toggle" aria-expanded="false" aria-controls="panel">
        <span part="caption"></span>
        <span part="readout"></span>
        <span class="chevron" aria-hidden="true"></span>
      </button>
      <div part="panel" id="panel"><div></div></div>`;
    this.toggle = this.root.querySelector("[part~='toggle']")!;
    this.panel = this.root.querySelector("[part~='panel']")!;
    this.readout = this.root.querySelector("[part~='readout']")!;
    this.caption = this.root.querySelector("[part~='caption']")!;
  }

  /** The series, as on <talos-chart>; the number is the last reading of the first plain one. */
  get series(): ChartSeriesInput[] | null {
    return this._series;
  }
  set series(v: ChartSeriesInput[] | null) {
    this._series = v;
    if (this.chart) this.chart.series = v;
    this.render();
  }

  /** Shared x for `values` series. */
  get x(): ArrayLike<unknown> | undefined {
    return this._x;
  }
  set x(v: ArrayLike<unknown> | undefined) {
    this._x = v;
    if (this.chart) this.chart.x = v;
    this.render();
  }

  /** Whether the chart is shown; mirrors the `open` attribute. */
  get open(): boolean {
    return this.hasAttribute("open");
  }
  set open(v: boolean) {
    this.toggleAttribute("open", !!v);
  }

  connectedCallback(): void {
    upgradeProps(this, ["series", "x", "open"]);
    this.toggle.addEventListener("click", this.onToggle);
    this.render();
    if (this.open) this.ensureChart();
  }

  disconnectedCallback(): void {
    this.toggle.removeEventListener("click", this.onToggle);
    releaseState(this);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected) return;
    if (name === "open") {
      if ((old === null) === (value === null)) return;
      this.render();
      if (value !== null) {
        this.ensureChart();
        if (!motionOff(this)) this.chart?.replay();
      }
      if (value !== null) this.dispatchEvent(new CustomEvent("talos:open", { bubbles: true, composed: true }));
      else this.dispatchEvent(new CustomEvent("talos:close", { bubbles: true, composed: true }));
      return;
    }
    if (this.chart) this.forward(name);
    this.render();
  }

  private onToggle = (): void => {
    this.open = !this.open;
  };

  private forward(name: string): void {
    const v = this.getAttribute(name);
    if (v === null) this.chart!.removeAttribute(name);
    else this.chart!.setAttribute(name, v);
  }

  /** Create the inner chart on first open, so a closed stat costs one readout. */
  private ensureChart(): void {
    if (this.chart) return;
    const chart = document.createElement("talos-chart") as TalosChart;
    chart.setAttribute("part", "chart");
    for (const a of FORWARDED) if (this.hasAttribute(a)) chart.setAttribute(a, this.getAttribute(a)!);
    this.panel.firstElementChild!.appendChild(chart);
    // The stat reports the band itself; the inner chart's talos:band would repeat it.
    chart.addEventListener("talos:band", (e) => e.stopPropagation());
    this.chart = chart;
    if (this._x) chart.x = this._x;
    if (this._series) chart.series = this._series;
  }

  private render(): void {
    const raw = this._series ?? (this.hasAttribute("data") ? [{ values: parseNumberList(this.getAttribute("data")) }] : []);
    const primary = primarySeries(normalizeSeries(raw, { x: this._x }));
    const current = (primary && lastReading(primary.points)?.y) ?? NaN;
    const hasData = Number.isFinite(current);
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    const band = hasData ? bandOf(this, current) : null;
    emitBand(this, band, current);
    this.style.setProperty("--_c", band && band !== "nominal" ? `var(${bandColorVar(band)})` : "var(--talos-foreground, #e7e9ec)");
    const unit = this.getAttribute("unit") ?? "";
    replaceTextWithUnit(this.readout, hasData ? formatNumber(this, current) : NO_DATA, hasData ? unit : "");
    const label = this.getAttribute("label") ?? "";
    this.caption.textContent = label;
    this.panel.classList.toggle("animate", !motionOff(this));
    this.panel.inert = !this.open;
    this.toggle.setAttribute("aria-expanded", String(this.open));
    const reading = hasData ? `${formatValue(this, current)}${band && band !== "nominal" ? `, ${band}` : ""}` : "no data";
    this.toggle.setAttribute("aria-label", `${label ? `${label}: ` : ""}${reading}${stateNote(this)}; ${this.open ? "hide" : "show"} chart`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-stat-chart": TalosStatChart;
  }
}
