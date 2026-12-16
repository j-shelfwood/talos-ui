import { STATE_ATTRS, syncState, releaseState, bandShown } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, bandColorVar, bandCue, bandOf, num, upgradeProps, type Band } from "./bands";
import { setImageA11y } from "./a11y";
import { elementBase } from "./base";
import { CHART_HOST_CSS, MAX_ITEMS, MOTION_ATTRS, chartItems, hasReading, motionCss, syncMotion, shareText } from "./chart";

/** A laid-out tile, in layout units. */
export interface TreemapRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Squarified treemap layout (Bruls, Huizing, van Wijk): `areas` (sorted
 * largest first, all positive) fill the `w × h` box in rows along its short
 * side, each row grown while that keeps its worst aspect ratio falling.
 */
export function squarify(areas: readonly { index: number; value: number }[], w: number, h: number): TreemapRect[] {
  const total = areas.reduce((a, b) => a + b.value, 0);
  if (total <= 0 || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const out: TreemapRect[] = [];
  let x = 0, y = 0;
  let i = 0;
  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    const mx = Math.max(...row), mn = Math.min(...row);
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (i < areas.length) {
    const side = Math.min(w, h);
    const row = [areas[i].value * scale];
    let j = i + 1;
    while (j < areas.length && worst([...row, areas[j].value * scale], side) <= worst(row, side)) {
      row.push(areas[j].value * scale);
      j++;
    }
    const sum = row.reduce((a, b) => a + b, 0);
    const thick = j === areas.length ? (w >= h ? w : h) : sum / side;
    let along = 0;
    row.forEach((a, k) => {
      const len = (a / sum) * side;
      out.push(w >= h
        ? { index: areas[i + k].index, x, y: y + along, w: thick, h: len }
        : { index: areas[i + k].index, x: x + along, y, w: len, h: thick });
      along += len;
    });
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    i = j;
  }
  return out;
}

/**
 * <talos-treemap> — parts by area. Each item is a tile whose area is its
 * value, laid out squarified so tiles stay close to square and comparable;
 * the largest sits top-left. Every tile carries its label, value and share as
 * text, so identity never rides on colour. A tile whose value crosses
 * warn/crit gets a band outline and leads its value with ▲ or ■.
 *
 *   - ITEMS   `.items` (imperative) — `[{ label, value }]`. A missing,
 *             zero or negative value has no area: no tile, listed in the
 *             accessible summary as `—` (no data) or its value.
 *
 * Attributes:
 *   ratio        width / height of the map              (default 1.6) (range 0.5..3 step 0.1)
 *   warn / crit  per-tile band thresholds    (range 0..1000 step 1)
 *   invert       low = bad                              (flag)
 *   label        caption above the map                  (optional)
 *   unit         appended to each value                 (optional)
 *   static       tiles jump to new places, no tween     (flag)
 *   duration     tween in ms    (default --talos-dur-mid) (range 0..2000 step 50)
 */
export class TalosTreemap extends elementBase() {
  static get observedAttributes(): string[] {
    return ["ratio", "warn", "crit", "invert", "label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private caption: HTMLElement;
  private map: HTMLElement;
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
        }
        [part~="caption"] {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--_muted);
          margin-bottom: 0.5rem;
        }
        [part~="caption"]:empty { display: none; }
        .map { position: relative; width: 100%; aspect-ratio: var(--_ratio, 1.6); }
        .tile { position: absolute; box-sizing: border-box; overflow: hidden; padding: 0.3rem 0.4rem;
          left: calc(var(--_x) * 1%); top: calc(var(--_y) * 1%); width: calc(var(--_w) * 1%); height: calc(var(--_h) * 1%);
          background: color-mix(in srgb, var(--_ink) var(--_tone, 12%), transparent);
          border: 1px solid var(--_bg);
          display: flex; flex-direction: column; gap: 0.15rem;
          font-size: calc(0.62rem * var(--talos-type-scale, 1)); letter-spacing: 0.06em; }
        .tile[data-band="warning"], .tile[data-band="critical"] { box-shadow: inset 0 0 0 2px var(--_c); }
        .name { color: var(--_ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .val { color: var(--_c, var(--_muted)); font-variant-numeric: tabular-nums; white-space: nowrap; }
        ${motionCss(".tile", ["left", "top", "width", "height", "background-color"])}
      </style>
      <div part="caption"></div>
      <div class="map" part="map"></div>`;
    this.caption = this.root.querySelector('[part~="caption"]')!;
    this.map = this.root.querySelector(".map")!;
  }

  /** The tiles: `[{ label, value }]`. */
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

  private valueText(v: number): string {
    const text = formatNumber(this, v);
    const unit = this.getAttribute("unit");
    return Number.isFinite(v) && unit ? `${text} ${unit}` : text;
  }

  private render(): void {
    const items = chartItems(this._items, MAX_ITEMS);
    const state = syncState(this, this.root, { hasData: hasReading(items), rerender: () => this.render() });
    syncMotion(this, this.map);
    const showBand = bandShown(state);
    const ratio = Math.max(0.1, num(this, "ratio", 1.6));
    this.style.setProperty("--_ratio", coord(ratio, 3));

    const areas = items
      .map((it, index) => ({ index, value: it.value }))
      .filter((a) => a.value > 0)
      .sort((a, b) => b.value - a.value || a.index - b.index);
    const total = areas.reduce((a, b) => a + b.value, 0);
    const rects = squarify(areas, ratio * 100, 100);

    const tiles = this.map.children;
    rects.forEach((r, k) => {
      let tile = tiles[k] as HTMLElement | undefined;
      if (!tile) {
        tile = document.createElement("div");
        tile.className = "tile";
        tile.setAttribute("part", "tile");
        tile.innerHTML = `<span class="name" part="name"></span><span class="val" part="value"></span>`;
        this.map.appendChild(tile);
      }
      const it = items[r.index];
      const band: Band = bandOf(this, it.value);
      tile.style.setProperty("--_x", coord(r.x / ratio, 3));
      tile.style.setProperty("--_y", coord(r.y, 3));
      tile.style.setProperty("--_w", coord(r.w / ratio, 3));
      tile.style.setProperty("--_h", coord(r.h, 3));
      tile.style.setProperty("--_tone", `${coord(10 + 22 * (1 - k / Math.max(1, rects.length)), 1)}%`);
      if (showBand && band !== "nominal") {
        tile.setAttribute("data-band", band);
        tile.style.setProperty("--_c", `var(${bandColorVar(band)})`);
      } else {
        tile.removeAttribute("data-band");
        tile.style.removeProperty("--_c");
      }
      tile.dataset.index = String(r.index);
      (tile.querySelector(".name") as HTMLElement).textContent = it.label;
      (tile.querySelector(".val") as HTMLElement).textContent =
        `${showBand ? bandCue(band) : ""}${this.valueText(it.value)} · ${shareText(this, it.value / total)}`;
    });
    for (let k = tiles.length - 1; k >= rects.length; k--) tiles[k].remove();

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const parts = items.map((it) => {
      const band = Number.isFinite(it.value) ? bandOf(this, it.value) : null;
      const share = it.value > 0 ? ` (${shareText(this, it.value / total)})` : "";
      return `${it.label} ${this.valueText(it.value)}${share}${showBand && band && band !== "nominal" ? ` ${band}` : ""}`;
    });
    setImageA11y(this, { label, summary: items.length && total > 0 ? `${rects.length} tiles by area: ${parts.join(", ")}` : "no data" });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-treemap": TalosTreemap;
  }
}
