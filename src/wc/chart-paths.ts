/**
 * SVG path geometry for series: lines that break at gaps, filled areas between
 * a base and a top, and the bar width that fits between neighbouring xs.
 */
import { coord } from "./format";
import type { ChartPoint, StackedPoint } from "./chart-series";

type Scale = (v: number) => number;

/** An SVG path through the points; a gap ends the run and the next reading starts a new one. */
export function linePath(points: readonly ChartPoint[], sx: Scale, sy: Scale): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (p.y === null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${coord(sx(p.x), 1)} ${coord(sy(p.y), 1)}`;
    pen = true;
  }
  return d;
}

/** Closed regions between `y0` and `y1` for each run of readings. */
export function areaPath(points: readonly StackedPoint[], sx: Scale, sy: Scale): string {
  let d = "";
  let run: StackedPoint[] = [];
  const flush = () => {
    if (!run.length) return;
    const top = run.map((p, i) => `${i ? "L" : "M"}${coord(sx(p.x), 1)} ${coord(sy(p.y1!), 1)}`).join("");
    const bottom = [...run].reverse().map((p) => `L${coord(sx(p.x), 1)} ${coord(sy(p.y0), 1)}`).join("");
    d += `${top}${bottom}Z`;
    run = [];
  };
  for (const p of points) {
    if (p.y1 === null) flush();
    else run.push(p);
  }
  flush();
  return d;
}

/** Points on a fixed baseline, for an unstacked area. */
export const onBaseline = (points: readonly ChartPoint[], base: number): StackedPoint[] =>
  points.map((p) => ({ x: p.x, y0: base, y1: p.y }));

/** The smallest gap between neighbouring xs in px, for bar widths; `fallback` with fewer than two. */
export function minGap(xs: readonly number[], sx: Scale, fallback: number): number {
  let gap = Infinity;
  for (let i = 1; i < xs.length; i++) gap = Math.min(gap, Math.abs(sx(xs[i]) - sx(xs[i - 1])));
  return Number.isFinite(gap) && gap > 0 ? gap : fallback;
}
