/**
 * The chart frame's DOM, shared by every x/y chart element: axis ticks and
 * grid lines, the series legend with its no-colour swatches, the listbox option
 * that announces the reading, pointer-to-viewBox mapping, and the styles for
 * these parts plus marks, patterns, reading line and brush.
 */
import { coord } from "./format";
import { svgEl } from "./render";
import { markFilled, markPath, patternFill } from "./chart-marks";
import type { ChartSeries } from "./chart-series";

export interface Tick {
  value: number;
  /** Position along the axis in px. */
  pos: number;
  text: string;
}

/**
 * Write axis ticks into `g`: text labels and, when `grid` is given, one grid
 * line per tick across it. `left`/`right` place labels beside x = `at`;
 * `bottom` places them under y = `at`.
 */
export function renderTicks(
  g: SVGGElement,
  ticks: readonly Tick[],
  orient: "left" | "right" | "bottom",
  at: number,
  grid?: readonly [number, number],
): void {
  g.replaceChildren();
  for (const t of ticks) {
    if (grid) {
      const line =
        orient === "bottom"
          ? svgEl("line", { x1: coord(t.pos, 1), x2: coord(t.pos, 1), y1: coord(grid[0], 1), y2: coord(grid[1], 1) })
          : svgEl("line", { x1: coord(grid[0], 1), x2: coord(grid[1], 1), y1: coord(t.pos, 1), y2: coord(t.pos, 1) });
      line.setAttribute("class", "gridline");
      g.appendChild(line);
    }
    const text =
      orient === "bottom"
        ? svgEl("text", { x: coord(t.pos, 1), y: coord(at + 12, 1), "text-anchor": "middle" })
        : svgEl("text", {
            x: coord(orient === "left" ? at - 5 : at + 5, 1),
            y: coord(t.pos + 3, 1),
            "text-anchor": orient === "left" ? "end" : "start",
          });
    text.setAttribute("class", "tick");
    text.textContent = t.text;
    g.appendChild(text);
  }
}

/** A small swatch for a series: its line dash and mark, or its fill pattern. */
export function swatch(s: ChartSeries, prefix: string): SVGSVGElement {
  const svg = svgEl("svg", { viewBox: "0 0 20 10", width: "20", height: "10", "aria-hidden": "true", class: "swatch" });
  if (s.kind === "line") {
    const line = svgEl("line", { x1: "1", y1: "5", x2: "19", y2: "5", class: "swatch-line" });
    if (s.dash) line.setAttribute("stroke-dasharray", s.dash);
    svg.appendChild(line);
    if (s.mark !== "none") {
      svg.appendChild(svgEl("path", { d: markPath(s.mark, 10, 5, 2.6), class: markFilled(s.mark) ? "mark" : "mark mark--stroke" }));
    }
  } else {
    svg.appendChild(svgEl("rect", { x: "2", y: "1", width: "16", height: "8", class: `swatch-fill pat-${s.pattern}`, fill: patternFill(prefix, s.pattern) }));
  }
  return svg;
}

/**
 * The series legend: one toggle button per series (`part="legend-item"`,
 * `aria-pressed` = shown, `data-id`), each with its swatch so the key reads
 * without colour. The element listens for clicks on the container.
 */
export function renderLegend(container: HTMLElement, series: readonly ChartSeries[], prefix: string): void {
  container.replaceChildren(
    ...series.map((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("part", "legend-item");
      b.dataset.id = s.id;
      b.setAttribute("aria-pressed", String(!s.hidden));
      if (s.ghost) b.classList.add("ghost");
      const text = document.createElement("span");
      text.textContent = s.label;
      b.append(swatch(s, prefix), text);
      return b;
    }),
  );
}

/**
 * Point a listbox at its one visually hidden option: `id` and `label` name the
 * focused item, null clears it. The option is the announced reading of every
 * chart's keyboard model.
 */
export function setActiveOption(listbox: Element, option: Element, id: string | null, label = ""): void {
  if (id === null) {
    option.removeAttribute("id");
    option.removeAttribute("aria-label");
    listbox.removeAttribute("aria-activedescendant");
    return;
  }
  option.id = id;
  option.setAttribute("aria-label", label);
  listbox.setAttribute("aria-activedescendant", id);
}

/** A pointer position in the SVG's viewBox units, or null when the SVG has no layout box. */
export function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }): { x: number; y: number } | null {
  const box = svg.getBoundingClientRect();
  const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (!box.width || !box.height || vb.length !== 4 || !vb.every(Number.isFinite)) return null;
  return { x: vb[0] + ((e.clientX - box.left) / box.width) * vb[2], y: vb[1] + ((e.clientY - box.top) / box.height) * vb[3] };
}

/** Styles for the frame's shared parts: axes, grid, marks, patterns, reading line, brush, legend. */
export const CHART_CSS = /* css */ `
  :host {
    --_fg: var(--talos-foreground, #e7e9ec);
    --_muted: var(--talos-muted-foreground, hsl(0 0% 60%));
    --_grid: var(--talos-edge-subtle, hsl(0 0% 100% / 0.08));
    --_pattern-ink: hsl(0 0% 90% / 0.7);
  }
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .tick { fill: var(--_muted); font-size: 9px; font-variant-numeric: tabular-nums; }
  .gridline, .axisline { stroke: var(--_grid); stroke-width: 1; }
  .series { color: var(--_fg); }
  .series.ghost { opacity: 0.45; }
  .line { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
  .area { stroke: none; }
  .area.pat-solid, .bar.pat-solid { fill-opacity: 0.22; }
  .area.pat-outline, .bar.pat-outline { stroke: currentColor; stroke-width: 1; }
  .bar { stroke: currentColor; stroke-width: 0.75; stroke-opacity: 0.7; }
  .mark { fill: currentColor; stroke: currentColor; stroke-width: 1; }
  .mark--stroke { fill: none; stroke-width: 1.4; }
  .reading-line { stroke: var(--_fg); stroke-width: 1; stroke-dasharray: 2 2; opacity: 0.7; }
  .reading-dot { fill: var(--talos-background, #0b0c0e); stroke: currentColor; stroke-width: 1.5; }
  .brush { fill: hsl(0 0% 100% / 0.08); stroke: var(--_fg); stroke-width: 1; stroke-dasharray: 3 2; }
  .swatch { display: inline-block; flex: none; width: 20px; height: 10px; vertical-align: middle; color: var(--_fg); overflow: visible; }
  .swatch-line { stroke: currentColor; stroke-width: 1.5; }
  .swatch-fill { stroke: currentColor; stroke-width: 0.75; }
  .swatch-fill.pat-solid { fill-opacity: 0.5; }
  [part~="legend"] { display: flex; flex-wrap: wrap; gap: 0.25rem 0.75rem; }
  [part~="legend-item"] {
    all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4em;
    font-size: calc(0.62rem * var(--talos-type-scale, 1)); letter-spacing: 0.06em; color: var(--_fg);
  }
  [part~="legend-item"][aria-pressed="false"] { color: var(--_muted); text-decoration: line-through; }
  [part~="legend-item"][aria-pressed="false"] .swatch { opacity: 0.35; }
  [part~="legend-item"]:focus-visible { outline: 1px solid var(--talos-focus-ring, currentColor); outline-offset: 2px; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  [part~="caption"] {
    font-size: calc(0.62rem * var(--talos-type-scale, 1)); text-transform: uppercase;
    letter-spacing: var(--talos-tracking-hud, 0.18em); color: var(--_muted);
  }
  [part~="caption"]:empty, [part~="values"]:empty { display: none; }
  [part~="values"] {
    font-size: calc(0.68rem * var(--talos-type-scale, 1)); color: var(--_muted); font-variant-numeric: tabular-nums;
  }
  .plot { position: relative; outline-offset: 2px; }
  .plot:focus-visible { outline: 1px solid var(--talos-focus-ring, currentColor); }
  .row-label { fill: var(--_muted); font-size: 9px; letter-spacing: 0.04em; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);
        clip-path: inset(50%); white-space: nowrap; }`;
