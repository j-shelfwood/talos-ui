/**
 * Chart statistics over plain readings: kernel density with its bandwidth and
 * quantiles (distributions), a least-squares fit with its projection to a limit
 * (forecast), and like-for-like totals of two aligned periods (compare).
 */
import type { ChartPoint } from "./chart-series";
import { clamp } from "../util";

/**
 * Silverman's rule-of-thumb bandwidth for a Gaussian kernel density estimate:
 * 0.9 · min(sd, IQR / 1.34) · n^(-1/5); falls back to the sd, then to 1, when
 * the spread is zero.
 */
export function bandwidth(values: readonly number[]): number {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = v.length;
  if (n < 2) return 1;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const iqr = quantile(v, 0.75) - quantile(v, 0.25);
  const spread = iqr > 0 ? Math.min(sd, iqr / 1.34) : sd;
  return spread > 0 ? 0.9 * spread * n ** -0.2 : 1;
}

/** The q-quantile (0..1) of sorted values by linear interpolation; NaN when empty. */
export function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/**
 * A Gaussian kernel density estimate of `values`, evaluated at each of `at`:
 * the estimated share of the readings per unit of x (it integrates to 1).
 * Non-finite values are skipped; no readings is a density of 0 everywhere.
 */
export function density(values: readonly number[], at: readonly number[], bw = bandwidth(values)): number[] {
  const v = values.filter(Number.isFinite);
  if (!v.length || !(bw > 0)) return at.map(() => 0);
  const k = 1 / (v.length * bw * Math.sqrt(2 * Math.PI));
  return at.map((x) => {
    let sum = 0;
    for (const xi of v) sum += Math.exp(-0.5 * ((x - xi) / bw) ** 2);
    return sum * k;
  });
}

export interface Fit {
  slope: number;
  intercept: number;
}

/** Least-squares line through the readings; null under two distinct x. */
export function linearFit(points: readonly ChartPoint[]): Fit | null {
  const ps = points.filter((p) => p.y !== null) as { x: number; y: number }[];
  if (ps.length < 2) return null;
  const mx = ps.reduce((a, p) => a + p.x, 0) / ps.length;
  const my = ps.reduce((a, p) => a + p.y, 0) / ps.length;
  let sxx = 0;
  let sxy = 0;
  for (const p of ps) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

export interface Forecast {
  fit: Fit;
  /** The last reading: the projection starts here and runs at the fit's slope. */
  from: { x: number; y: number };
  /** Where the projection meets `limit`; null when the trend runs away from it or is flat. */
  x: number | null;
}

/**
 * Project the last `window` readings toward `limit`: a line from the last
 * reading at the least-squares slope, and the x where it reaches the limit.
 * A reading already on the limit crosses at its own x.
 */
export function forecastCrossing(points: readonly ChartPoint[], limit: number, window = Infinity): Forecast | null {
  const readings = points.filter((p) => p.y !== null);
  const tail = Number.isFinite(window) ? readings.slice(-Math.max(2, Math.round(window))) : readings;
  const fit = linearFit(tail);
  const last = readings[readings.length - 1];
  if (!fit || !last || !Number.isFinite(limit)) return null;
  const from = { x: last.x, y: last.y! };
  const gap = limit - from.y;
  if (gap === 0) return { fit, from, x: from.x };
  if (fit.slope === 0 || Math.sign(fit.slope) !== Math.sign(gap)) return { fit, from, x: null };
  return { fit, from, x: from.x + gap / fit.slope };
}

export interface PeriodDelta {
  current: number;
  previous: number;
  delta: number;
  /** delta / |previous|; null when the previous total is 0. */
  ratio: number | null;
}

/**
 * Like-for-like totals of two aligned periods: the sum over the positions
 * where both have a reading, so a period in progress is compared with the same
 * stretch of the last one. Null when they share no reading.
 */
export function periodDelta(current: readonly ChartPoint[], previous: readonly ChartPoint[]): PeriodDelta | null {
  let c = 0;
  let p = 0;
  let n = 0;
  for (let i = 0; i < Math.min(current.length, previous.length); i++) {
    const a = current[i].y;
    const b = previous[i].y;
    if (a === null || b === null) continue;
    c += a;
    p += b;
    n++;
  }
  if (!n) return null;
  return { current: c, previous: p, delta: c - p, ratio: p === 0 ? null : (c - p) / Math.abs(p) };
}
