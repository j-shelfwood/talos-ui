import { STATE_ATTRS, syncState, releaseState, bandShown } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, emitBand, markRange, num, rangeState, readValue, upgradeProps, writeValue } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import {
  CHART_HOST_CSS, KEY_CSS, MAX_ITEMS, MOTION_ATTRS, SERIES_CSS, apportion, chartItems, motionCss, renderKey,
  sectorPath, seriesClass, seriesDefs, seriesFill, syncMotion, type ChartItem, shareText } from "./chart";

/** The shapes a share can take. */
export type ShareShape = "donut" | "pie" | "bar" | "waffle";
const SHAPES: ReadonlySet<string> = new Set(["donut", "pie", "bar", "waffle"]);

/** Tiles in a waffle: a 10 × 10 grid, one tile per percent. */
export const WAFFLE_TILES = 100;

/**
 * <talos-share> — parts of one whole. The same data draws as a donut, a pie,
 * a single split bar or a 10 × 10 waffle (one tile per percent), chosen by
 * `shape`. Each part gets a series fill that differs in pattern as well as
 * tone, and the key names every part with its value and share, so the parts
 * read apart without colour.
 *
 *   - PARTS   `.items` (imperative) — `[{ label, value }]`; the readout is
 *             the total. A part with no value is listed as `—` and takes no
 *             share; a negative part takes none either.
 *   - SHARE   without items, `value` of `max` is one share: the filled part
 *             takes the band colour from warn/crit, the readout is the value,
 *             and the host emits `talos:band` and leads the readout with
 *             ▲ / ■ on a warning or critical band.
 *
 * Attributes:
 *   shape        {"donut" | "pie" | "bar" | "waffle"} chart form (default donut)
 *   value        the one share, when there are no items (range 0..max step 1)
 *   max          the whole the value is a share of
 *                (default 100) (range 1..1000 step 1)
 *   warn / crit  band thresholds for the one share   (range 0..max step 1)
 *   invert       low = bad                           (flag)
 *   label        caption above the chart             (optional)
 *   unit         appended to the readout             (optional)
 *   static       parts jump to new sizes, no tween   (flag)
 *   duration     tween in ms  (default --talos-dur-mid) (range 0..2000 step 50)
 */
export class TalosShare extends elementBase() {
  static get observedAttributes(): string[] {
    return ["shape", "value", "max", "warn", "crit", "invert", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private figure: HTMLElement;
  private readout: HTMLElement;
  private key: HTMLElement;
  private built: ShareShape | null = null;
  private _items: ArrayLike<unknown> | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          ${CHART_HOST_CSS}
          --_c: var(--_ink);
          display: inline-flex;
          flex-direction: column;
          gap: 0.6rem;
          width: var(--talos-share-size, 10rem);
        }
        :host([shape="bar"]) { width: var(--talos-share-size, 100%); }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
        }
        [part~="caption"]:empty { display: none; }
        .body { position: relative; display: flex; flex-direction: column; gap: 0.4rem; }
        [part~="readout"] { font-weight: 300; font-variant-numeric: tabular-nums; line-height: 1;
          font-size: calc(1.1rem * var(--talos-type-scale, 1)); color: var(--_c); }
        :host(:not([shape])) [part~="readout"], :host([shape="donut"]) [part~="readout"] {
          position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
        :host(:not([shape])) .body, :host([shape="donut"]) .body { aspect-ratio: 1; }
        svg { display: block; width: 100%; height: auto; overflow: visible; color: var(--_ink); }
        .part { stroke: var(--_bg); stroke-width: 0.8; }
        .part.rest { fill: var(--_edge); }
        .part.one { fill: var(--_c); }
        .split { display: flex; height: 0.75rem; background: var(--_edge);
          clip-path: polygon(0 0, 100% 0, 100% 100%, 4px 100%, 0 calc(100% - 4px)); }
        .split .part { flex: 0 0 auto; width: calc(var(--_f, 0) * 100%); box-shadow: inset -1px 0 var(--_bg); }
        .split .part.one { background: var(--_c); }
        .waffle { display: grid; grid-template-columns: repeat(10, 1fr); gap: 2px; }
        .tile { aspect-ratio: 1; background: var(--_edge); }
        .tile.one { background: var(--_c); }
        ${SERIES_CSS}
        ${KEY_CSS}
        ${motionCss(".part", ["d", "width", "background-color", "fill"])}
        ${motionCss(".tile", ["background-color"])}
        ${BAND_CUE_CSS}
      </style>
      <div part="caption"></div>
      <div class="body"><div class="figure" part="figure"></div><div part="readout"></div></div>
      <ul part="key"></ul>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.figure = this.root.querySelector(".figure")!;
    this.readout = this.root.querySelector('[part~="readout"]')!;
    this.key = this.root.querySelector('[part~="key"]')!;
  }

  /** The parts: `[{ label, value }]`. Null or empty uses `value` of `max` instead. */
  set items(v: ArrayLike<unknown> | null) {
    this._items = v;
    this.render();
  }
  get items(): ArrayLike<unknown> | null {
    return this._items;
  }

  /** The one share, mirroring the `value` attribute. */
  set value(v: number | null) {
    writeValue(this, v);
  }
  get value(): number | null {
    return readValue(this);
  }

  connectedCallback(): void {
    upgradeProps(this, ["items", "value"]);
    this.render();
  }
  disconnectedCallback(): void {
    releaseState(this);
  }
  attributeChangedCallback(): void {
    this.render();
  }

  private shape(): ShareShape {
    const s = (this.getAttribute("shape") ?? "").trim();
    return (SHAPES.has(s) ? s : "donut") as ShareShape;
  }

  private withUnit(text: string, v: number): string {
    const unit = this.getAttribute("unit");
    return Number.isFinite(v) && unit ? `${text} ${unit}` : text;
  }

  private render(): void {
    const items = chartItems(this._items, MAX_ITEMS);
    const single = items.length === 0;
    const raw = num(this, "value", NaN);
    const max = num(this, "max", 100);
    const weights = items.map((it) => (it.value > 0 ? it.value : 0));
    const total = weights.reduce((a, b) => a + b, 0);
    const hasData = single ? Number.isFinite(raw) : items.some((it) => Number.isFinite(it.value));
    const state = syncState(this, this.root, { hasData, rerender: () => this.render() });
    syncMotion(this, this.figure);

    // One share: the filled fraction and its band. Parts: each part's fraction of the total.
    const oneFrac = Number.isFinite(raw) && max > 0 ? Math.max(0, Math.min(1, raw / max)) : 0;
    const band = single && Number.isFinite(raw) ? bandOf(this, raw) : null;
    const showBand = band !== null && bandShown(state);
    if (showBand && band !== "nominal") this.style.setProperty("--_c", `var(${bandColorVar(band)})`);
    else this.style.removeProperty("--_c");
    emitBand(this, showBand ? band : null, raw);
    markRange(this, single && Number.isFinite(raw) ? rangeState(raw, 0, max) : null);
    const fracs = single ? [oneFrac] : weights.map((w) => (total > 0 ? w / total : 0));

    const shape = this.shape();
    this.draw(shape, single, fracs);

    const readVal = single ? raw : hasData ? total : NaN;
    this.readout.textContent = this.withUnit(formatNumber(this, readVal), readVal);
    renderKey(
      this.key,
      single ? [] : items.map((it, i) => ({ swatch: seriesClass(i), label: it.label, text: this.partText(it, fracs[i]) })),
    );

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const summary = single
      ? Number.isFinite(raw)
        ? `${this.withUnit(formatNumber(this, raw), raw)} of ${formatNumber(this, max)} (${shareText(this, oneFrac)})${showBand && band !== "nominal" ? `, ${band}` : ""}`
        : "no data"
      : hasData
        ? `${items.length} parts of ${this.withUnit(formatNumber(this, total), total)}: ${items.map((it, i) => `${it.label} ${this.partText(it, fracs[i])}`).join(", ")}`
        : "no data";
    setImageA11y(this, { label, summary });
  }

  /** "30 (30%)", or "—" for a part with no value. */
  private partText(it: ChartItem, frac: number): string {
    const v = this.withUnit(formatNumber(this, it.value), it.value);
    return Number.isFinite(it.value) ? `${v} (${shareText(this, frac)})` : v;
  }

  private draw(shape: ShareShape, single: boolean, fracs: number[]): void {
    if (this.built !== shape) {
      this.figure.replaceChildren();
      this.built = shape;
    }
    if (shape === "bar") this.drawSplit(single, fracs);
    else if (shape === "waffle") this.drawWaffle(single, fracs);
    else this.drawRound(shape === "donut" ? 31 : 0, single, fracs);
  }

  /** Donut or pie: one sector per part (and a track for the rest of a single share). */
  private drawRound(r0: number, single: boolean, fracs: number[]): void {
    let svg = this.figure.querySelector("svg");
    if (!svg) {
      this.figure.innerHTML = `<svg viewBox="0 0 100 100" part="svg">${seriesDefs()}<g class="parts"></g></svg>`;
      svg = this.figure.querySelector("svg")!;
    }
    const g = svg.querySelector(".parts")!;
    const slices: Array<{ cls: string; fill: string | null; t0: number; t1: number }> = [];
    let t = 0;
    if (single) {
      slices.push({ cls: "part one", fill: null, t0: 0, t1: fracs[0] });
      slices.push({ cls: "part rest", fill: null, t0: fracs[0], t1: 1 });
    } else {
      fracs.forEach((f, i) => {
        slices.push({ cls: "part", fill: seriesFill(i), t0: t, t1: t + f });
        t += f;
      });
    }
    const paths = g.querySelectorAll("path");
    slices.forEach((s, i) => {
      let p = paths[i];
      if (!p) {
        p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        g.appendChild(p);
      }
      p.setAttribute("class", s.cls);
      p.setAttribute("part", "part");
      if (s.fill) p.setAttribute("fill", s.fill);
      else p.removeAttribute("fill");
      p.setAttribute("d", sectorPath(50, 50, r0, 48, s.t0, s.t1));
    });
    for (let i = paths.length - 1; i >= slices.length; i--) paths[i].remove();
  }

  /** One bar split into parts, each part's width its share. */
  private drawSplit(single: boolean, fracs: number[]): void {
    let bar = this.figure.querySelector<HTMLElement>(".split");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "split";
      this.figure.appendChild(bar);
    }
    const n = fracs.length;
    while (bar.children.length > n) bar.lastElementChild!.remove();
    while (bar.children.length < n) bar.appendChild(document.createElement("span"));
    fracs.forEach((f, i) => {
      const seg = bar!.children[i] as HTMLElement;
      seg.className = single ? "part one" : `part ${seriesClass(i)}`;
      seg.setAttribute("part", "part");
      seg.style.setProperty("--_f", coord(f, 4));
    });
  }

  /** 100 tiles, one per percent, handed out by largest remainder so they always total 100. */
  private drawWaffle(single: boolean, fracs: number[]): void {
    let grid = this.figure.querySelector<HTMLElement>(".waffle");
    if (!grid) {
      grid = document.createElement("div");
      grid.className = "waffle";
      for (let i = 0; i < WAFFLE_TILES; i++) {
        const tile = document.createElement("span");
        tile.setAttribute("part", "tile");
        grid.appendChild(tile);
      }
      this.figure.appendChild(grid);
    }
    const counts = single ? [Math.round(fracs[0] * WAFFLE_TILES)] : apportion(fracs, WAFFLE_TILES);
    const classes: string[] = [];
    counts.forEach((c, i) => {
      for (let k = 0; k < c; k++) classes.push(single ? "tile one" : `tile ${seriesClass(i)}`);
    });
    [...grid.children].forEach((tile, i) => {
      tile.className = classes[i] ?? "tile";
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-share": TalosShare;
  }
}
