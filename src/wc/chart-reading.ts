/**
 * The reading line: the x positions a chart can be read at, every series'
 * reading at one x, and the keyboard model that steps between positions
 * (arrows, Page keys, Home/End).
 */
import type { MarkShape } from "./chart-marks";
import type { ChartPoint, ChartSeries } from "./chart-series";
import { clamp } from "../util";

/** Sorted unique x over the series' points (gaps included: a gap is a position with no reading). */
export function xValues(series: readonly ChartSeries[], domain?: readonly [number, number]): number[] {
  const set = new Set<number>();
  for (const s of series) for (const p of s.points) set.add(p.x);
  let xs = [...set].sort((a, b) => a - b);
  if (domain) xs = xs.filter((x) => x >= domain[0] && x <= domain[1]);
  return xs;
}

/** Index of the x in sorted `xs` nearest to `x`; -1 when empty. */
export function nearestIndex(xs: readonly number[], x: number): number {
  if (!xs.length) return -1;
  let lo = 0;
  let hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return Math.abs(xs[hi] - x) < Math.abs(xs[lo] - x) ? hi : lo;
}

/** The point with exactly this x in sorted points, or undefined. */
export function pointAt(points: readonly ChartPoint[], x: number): ChartPoint | undefined {
  let lo = 0;
  let hi = points.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].x === x) return points[mid];
    if (points[mid].x < x) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

export interface ReadingValue {
  id: string;
  label: string;
  /** null = no reading for this series at x. */
  y: number | null;
  ghost: boolean;
  mark: MarkShape | "none";
}

/** Every series' reading at `x`: the reading line's content. */
export function readingAt(series: readonly ChartSeries[], x: number): ReadingValue[] {
  return series.map((s) => ({ id: s.id, label: s.label, y: pointAt(s.points, x)?.y ?? null, ghost: s.ghost, mark: s.mark }));
}

/** Rows moved by PageUp/PageDown. */
export const PAGE_STEP = 10;

/**
 * The reading line's keyboard model: the next index for `key` from `index`
 * (-1 = no reading yet) over `count` positions, or null for a key it does not
 * handle. Arrows step one x, PageUp/PageDown step {@link PAGE_STEP}, Home/End
 * jump to the ends; from no reading, ArrowLeft starts at the newest x.
 */
export function stepIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return index < 0 ? 0 : clamp(index + 1, 0, last);
    case "ArrowLeft":
    case "ArrowDown":
      return index < 0 ? last : clamp(index - 1, 0, last);
    case "PageUp":
      return index < 0 ? 0 : clamp(index + PAGE_STEP, 0, last);
    case "PageDown":
      return index < 0 ? last : clamp(index - PAGE_STEP, 0, last);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}
