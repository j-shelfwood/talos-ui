import { motionOff, num } from "./bands";
import { coord, formatValue } from "./format";

/**
 * The categorical chart kit: what bars, share, treemap, rings, sunburst,
 * waterfall and ribbon have in common, so each instrument file holds only its
 * own geometry. A time-series chart adopts the same pieces (series fills, the
 * key, motion) rather than writing its own.
 *
 *   - ITEMS   `chartItems(raw)` normalises a property value into labelled
 *             items. A missing or non-numeric value stays NaN: it is no data,
 *             shown as `—` and never drawn as a fabricated 0.
 *   - SERIES  `seriesFill(i)` (SVG) and `seriesClass(i)` (HTML) give each
 *             series a fill that differs in pattern as well as tone, so series
 *             read apart without hue: monochrome, forced colours, colour blind.
 *   - KEY     `renderKey(box, rows)` draws the swatch + label + value list.
 *   - MOTION  `syncMotion(el, node)` sets the `.animate` class (motionOff
 *             gate) and `--_dur` from `duration`; CSS transitions do the rest.
 */

/** One categorical datum. `src` is the caller's object, for extra fields (goal, children). */
export interface ChartItem {
  label: string;
  value: number;
  src: Record<string, unknown>;
}

/** Upper bound on items per chart: one DOM node or path each, far past any readable chart. */
export const MAX_ITEMS = 256;

/** A number from an untyped field; absent, empty or non-numeric is NaN, never 0. */
export function finite(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

/**
 * Normalise `{ label, value }` objects (or bare numbers, labelled by position)
 * into at most `max` items. Non-finite values are kept as NaN.
 */
export function chartItems(raw: unknown, max = MAX_ITEMS): ChartItem[] {
  if (!raw || typeof (raw as ArrayLike<unknown>).length !== "number") return [];
  const list = Array.from(raw as ArrayLike<unknown>).slice(0, max);
  return list.map((x, i) => {
    const src = (x && typeof x === "object" ? x : { value: x }) as Record<string, unknown>;
    const value = finite(src.value);
    const label = src.label == null || src.label === "" ? String(i + 1) : String(src.label);
    return { label, value: Number.isFinite(value) ? value : NaN, src };
  });
}

/** Whether any item carries a reading. */
export function hasReading(items: readonly ChartItem[]): boolean {
  return items.some((it) => Number.isFinite(it.value));
}

/** Attributes every chart observes for its motion. */
export const MOTION_ATTRS = ["static", "duration"] as const;

/** Set `.animate` on `node` unless motion is off, and `--_dur` on the host from `duration`. */
export function syncMotion(el: HTMLElement, node: Element): void {
  node.classList.toggle("animate", !motionOff(el));
  const dur = num(el, "duration", NaN);
  if (Number.isFinite(dur)) el.style.setProperty("--_dur", `${Math.max(0, dur)}ms`);
  else el.style.removeProperty("--_dur");
}

/** The transition list for `.animate` descendants: `props` tween over `--_dur`. */
export function motionCss(selector: string, props: readonly string[]): string {
  const t = props.map((p) => `${p} var(--_dur, var(--talos-dur-mid, 320ms)) var(--talos-ease-out, ease)`).join(", ");
  return `.animate ${selector} { transition: ${t}; }
  @media (prefers-reduced-motion: reduce) { ${selector} { transition: none !important; } }`;
}

// ── series fills without hue ────────────────────────────────────────────────

/** Distinct series styles; series past this repeat, and their labels still tell them apart. */
export const SERIES_STYLES = 6;

/** Series style names, in order: solid, hatch, dots, back-hatch, rules, cross. */
export const SERIES_NAMES = ["solid", "hatch", "dots", "backhatch", "rules", "cross"] as const;

/** The SVG fill for series `i`: a solid tone or a pattern from {@link seriesDefs}. */
export function seriesFill(i: number): string {
  const k = ((i % SERIES_STYLES) + SERIES_STYLES) % SERIES_STYLES;
  return k === 0 ? "var(--_ink)" : `url(#talos-series-${k})`;
}

/** The HTML class for series `i` (styled by {@link SERIES_CSS}). */
export function seriesClass(i: number): string {
  return `series s${((i % SERIES_STYLES) + SERIES_STYLES) % SERIES_STYLES}`;
}

/**
 * The SVG `<defs>` behind {@link seriesFill}: one pattern per style, drawn in
 * the svg's `color` (`--_ink`), at `scale` user units per tile.
 */
export function seriesDefs(scale = 1): string {
  const s = (n: number) => coord(n * scale, 2);
  const tile = (id: number, body: string, rotate = 0) =>
    `<pattern id="talos-series-${id}" patternUnits="userSpaceOnUse" width="${s(4)}" height="${s(4)}"${rotate ? ` patternTransform="rotate(${rotate})"` : ""}>` +
    `<rect width="${s(4)}" height="${s(4)}" fill="currentColor" fill-opacity="0.16"></rect>${body}</pattern>`;
  return (
    `<defs>` +
    tile(1, `<rect width="${s(1.5)}" height="${s(4)}" fill="currentColor"></rect>`, 45) +
    tile(2, `<circle cx="${s(2)}" cy="${s(2)}" r="${s(0.9)}" fill="currentColor"></circle>`) +
    tile(3, `<rect width="${s(1.5)}" height="${s(4)}" fill="currentColor"></rect>`, -45) +
    tile(4, `<rect width="${s(4)}" height="${s(1.2)}" fill="currentColor"></rect>`) +
    tile(5, `<rect width="${s(1)}" height="${s(4)}" fill="currentColor"></rect><rect width="${s(4)}" height="${s(1)}" fill="currentColor"></rect>`, 45) +
    `</defs>`
  );
}

/** HTML counterparts of the SVG series patterns, on `.series.s0` … `.s5`. */
export const SERIES_CSS = /* css */ `
  .series { --_tint: color-mix(in srgb, var(--_ink) 16%, transparent); background-color: var(--_tint); }
  .series.s0 { background: var(--_ink); }
  .series.s1 { background-image: repeating-linear-gradient(45deg, var(--_ink) 0 1.5px, transparent 1.5px 5px); }
  .series.s2 { background-image: radial-gradient(var(--_ink) 0.9px, transparent 1.2px); background-size: 4px 4px; }
  .series.s3 { background-image: repeating-linear-gradient(-45deg, var(--_ink) 0 1.5px, transparent 1.5px 5px); }
  .series.s4 { background-image: repeating-linear-gradient(0deg, var(--_ink) 0 1.2px, transparent 1.2px 4px); }
  .series.s5 { background-image: repeating-linear-gradient(45deg, var(--_ink) 0 1px, transparent 1px 5px),
                                 repeating-linear-gradient(-45deg, var(--_ink) 0 1px, transparent 1px 5px); }`;

/** The ink and text tokens a chart's `:host` opens with (after BAND_TOKENS_CSS). */
export const CHART_HOST_CSS = /* css */ `
  --_ink: var(--talos-foreground, hsl(0 0% 90%));
  --_muted: var(--talos-muted-foreground, hsl(0 0% 60%));
  --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
  --_bg: var(--talos-background, hsl(0 0% 4%));
  font-family: var(--talos-font-display, system-ui);
  color: var(--_ink);`;

// ── key (legend) ────────────────────────────────────────────────────────────

/** One key row: the swatch class, the label and the value text. */
export interface KeyRow {
  swatch: string;
  label: string;
  text: string;
}

/** The key's CSS: `part="key"` list, `part="swatch"` chips, tabular values. */
export const KEY_CSS = /* css */ `
  [part~="key"] { display: flex; flex-wrap: wrap; gap: 0.25rem 0.9rem; margin: 0; padding: 0; list-style: none;
    font-size: calc(0.62rem * var(--talos-type-scale, 1)); letter-spacing: 0.06em; color: var(--_muted); }
  [part~="key"] li { display: inline-flex; align-items: center; gap: 0.4em; }
  [part~="swatch"] { width: 0.8em; height: 0.8em; flex: none; outline: 1px solid var(--_edge); }
  [part~="key"] .v { color: var(--_ink); font-variant-numeric: tabular-nums; }`;

/** Rebuild the key list in `box` from `rows`. */
export function renderKey(box: HTMLElement, rows: readonly KeyRow[]): void {
  box.replaceChildren(
    ...rows.map((r) => {
      const li = document.createElement("li");
      const sw = document.createElement("span");
      sw.className = r.swatch;
      sw.setAttribute("part", "swatch");
      const label = document.createElement("span");
      label.textContent = r.label;
      const v = document.createElement("span");
      v.className = "v";
      v.textContent = r.text;
      li.append(sw, label, v);
      return li;
    }),
  );
}

// ── text and geometry ───────────────────────────────────────────────────────

/** "label value" for each item, formatted by the host; no data reads `—`. */
export function itemsSummary(el: Element, items: readonly ChartItem[], extra?: (it: ChartItem, i: number) => string): string {
  return items.map((it, i) => `${it.label} ${formatValue(el, it.value)}${extra ? extra(it, i) : ""}`).join(", ");
}

/**
 * Split `total` whole units across `weights` by the largest-remainder method,
 * so the parts always sum to `total` (a waffle of 100 tiles stays 100).
 */
export function apportion(weights: readonly number[], total: number): number[] {
  const sum = weights.reduce((a, w) => a + (w > 0 ? w : 0), 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => ((w > 0 ? w : 0) / sum) * total);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/** A point on a circle; `turn` 0 is 12 o'clock, clockwise, 1 is a full turn. */
function polar(cx: number, cy: number, r: number, turn: number): [number, number] {
  const a = turn * 2 * Math.PI;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

/**
 * The path of an annulus sector from turn `t0` to `t1` between radii `r0`
 * (inner, 0 for a pie slice) and `r1`. A full turn is drawn as two halves.
 */
export function sectorPath(cx: number, cy: number, r0: number, r1: number, t0: number, t1: number): string {
  const span = Math.max(0, Math.min(1, t1 - t0));
  if (span <= 0) return "";
  if (span >= 0.9999) {
    return sectorPath(cx, cy, r0, r1, t0, t0 + 0.5) + sectorPath(cx, cy, r0, r1, t0 + 0.5, t0 + 0.99999);
  }
  const large = span > 0.5 ? 1 : 0;
  const c = (n: number) => coord(n, 2);
  const [ax, ay] = polar(cx, cy, r1, t0);
  const [bx, by] = polar(cx, cy, r1, t0 + span);
  let d = `M${c(ax)} ${c(ay)}A${c(r1)} ${c(r1)} 0 ${large} 1 ${c(bx)} ${c(by)}`;
  if (r0 > 0) {
    const [ix, iy] = polar(cx, cy, r0, t0 + span);
    const [jx, jy] = polar(cx, cy, r0, t0);
    d += `L${c(ix)} ${c(iy)}A${c(r0)} ${c(r0)} 0 ${large} 0 ${c(jx)} ${c(jy)}Z`;
  } else {
    d += `L${c(cx)} ${c(cy)}Z`;
  }
  return d;
}
