/**
 * The time-series chart frame: the pieces every x/y chart in talos shares, as
 * pure functions over generic series data plus a few DOM renderers. The
 * elements (`<talos-chart>`, `<talos-multiples>`, `<talos-stat-chart>`) own
 * layout and interaction; this module owns the maths and the vocabulary, so a
 * scatter, swarm, ridge, stream, horizon, bump or slope chart builds on the same
 * scales, ticks, reading line, legend, patterns and point marks.
 *
 *   - SERIES    {@link normalizeSeries}: `{ values }` (y per index or per shared
 *               x) or `{ points: [{x, y}] }`; a null or non-finite y is a gap,
 *               never a fabricated 0; capped at {@link MAX_SERIES} series and
 *               {@link MAX_POINTS} points each.
 *   - SCALES    {@link linearScale}, {@link niceDomain}, {@link niceTicks},
 *               {@link timeTicks}, {@link extentX}, {@link extentY}, {@link stackSeries}
 *               (zero, expand = shares, center = stream).
 *   - SPREAD    {@link density} (kernel estimate), {@link quantile}, {@link rankSeries}.
 *   - PATHS     {@link linePath} (breaks at gaps), {@link areaPath}, {@link markPath}.
 *   - NO COLOUR series differ by dash ({@link DASHES}), point mark
 *               ({@link MARK_SHAPES}) and fill pattern ({@link CHART_PATTERNS},
 *               the timeline's solid/outline/hatched/dotted set plus crosshatch);
 *               status colour stays the only chroma.
 *   - READING   {@link xValues}, {@link nearestIndex}, {@link readingAt},
 *               {@link stepIndex} (the keyboard model: arrows, Page keys, Home/End).
 *   - BRUSH     {@link brushDomain}.
 *   - FORECAST  {@link linearFit}, {@link forecastCrossing}.
 *   - COMPARE   {@link periodDelta}.
 *   - DOM       {@link renderTicks}, {@link renderLegend}, {@link patternDefs},
 *               {@link setActiveOption}, {@link svgPoint}, {@link CHART_CSS}.
 */
import { coord, formatPlain, localeOf } from "./format";
import { dateFormat } from "./date";
import { svgEl } from "./render";
import { clamp } from "../util";

/** Upper bound on series per chart: one legend button and one path group each. */
export const MAX_SERIES = 24;
/** Upper bound on points per series: one path vertex each; the newest are kept. */
export const MAX_POINTS = 10_000;
/** Upper bound on ticks per axis, whatever `count` asks for. */
export const MAX_TICKS = 50;

export type SeriesKind = "line" | "area" | "bar";
export type MarkShape = "circle" | "square" | "triangle" | "diamond" | "cross" | "plus";
export type ChartPattern = "solid" | "hatched" | "dotted" | "crosshatch" | "outline";
export type Axis = "left" | "right";

/** Point marks in assignment order: series i gets MARK_SHAPES[i % n]. */
export const MARK_SHAPES: readonly MarkShape[] = ["circle", "square", "triangle", "diamond", "cross", "plus"];
/** Fill patterns in assignment order; the first four are the timeline's bar vocabulary. */
export const CHART_PATTERNS: readonly ChartPattern[] = ["solid", "hatched", "dotted", "outline", "crosshatch"];
/** Stroke dash arrays in assignment order (the empty string is a solid line). */
export const DASHES: readonly string[] = ["", "6 3", "2 3", "8 3 2 3", "1 3", "12 4"];
/** Shapes drawn as strokes only (no fill). */
const STROKED: ReadonlySet<MarkShape> = new Set(["cross", "plus"]);

export interface ChartPoint {
  x: number;
  /** null = gap: no reading at this x. */
  y: number | null;
}

/** One series as a consumer passes it on the `.series` property. */
export interface ChartSeriesInput {
  id?: string;
  label?: string;
  /** y per index, or per entry of the chart's shared `.x` when it has one. */
  values?: ArrayLike<number | null | undefined>;
  /** Explicit points; x may be a number, a Date or an ISO string. Wins over `values`. */
  points?: ArrayLike<{ x: unknown; y: unknown } | readonly [unknown, unknown]>;
  kind?: SeriesKind;
  axis?: Axis;
  mark?: MarkShape | "none";
  pattern?: ChartPattern;
  dash?: string;
  /** The comparison period: drawn faint, aligned by index onto the first plain series. */
  ghost?: boolean;
  /** Start hidden (the legend can show it). */
  hidden?: boolean;
}

/** A normalized series: sorted finite x, gaps as null y, style resolved. */
export interface ChartSeries {
  id: string;
  label: string;
  points: ChartPoint[];
  kind: SeriesKind;
  axis: Axis;
  mark: MarkShape | "none";
  pattern: ChartPattern;
  dash: string;
  ghost: boolean;
  hidden: boolean;
  /** Position in the input, which picks the default mark, pattern and dash. */
  index: number;
}

const KINDS: ReadonlySet<string> = new Set(["line", "area", "bar"]);

/** A number from a number, a Date or a numeric/ISO string; null when none. */
export function toX(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : null;
  if (typeof raw === "string" && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/** A reading: a finite number, else null (a gap). */
export function toY(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function pointsOf(input: ChartSeriesInput, xs: ArrayLike<unknown> | undefined): ChartPoint[] {
  const out: ChartPoint[] = [];
  if (input.points) {
    for (let i = 0; i < input.points.length; i++) {
      const p = input.points[i] as { x: unknown; y: unknown } | readonly [unknown, unknown];
      const [rx, ry] = Array.isArray(p) ? p : [(p as { x: unknown }).x, (p as { y: unknown }).y];
      const x = toX(rx);
      if (x !== null) out.push({ x, y: toY(ry) });
    }
  } else if (input.values) {
    for (let i = 0; i < input.values.length; i++) {
      const x = xs ? toX(xs[i]) : i;
      if (x !== null) out.push({ x, y: toY(input.values[i]) });
    }
  }
  out.sort((a, b) => a.x - b.x);
  return out.length > MAX_POINTS ? out.slice(-MAX_POINTS) : out;
}

/**
 * Normalize consumer series. `opts.x` is the shared x for `values` series
 * (timestamps, Dates or ISO strings); without it x is the index. `opts.hidden`
 * (ids) overrides each series' `hidden`. A ghost series is re-indexed onto the
 * x of the first shown non-ghost series, so last week's Monday sits under this
 * week's Monday.
 */
export function normalizeSeries(
  input: ArrayLike<ChartSeriesInput> | null | undefined,
  opts: { x?: ArrayLike<unknown>; kind?: SeriesKind; hidden?: ReadonlySet<string> } = {},
): ChartSeries[] {
  if (!input) return [];
  const n = Math.min(MAX_SERIES, input.length);
  const out: ChartSeries[] = [];
  for (let i = 0; i < n; i++) {
    const s = input[i] ?? {};
    const kind = s.kind && KINDS.has(s.kind) ? s.kind : (opts.kind ?? "line");
    out.push({
      id: s.id ? String(s.id) : `s${i}`,
      label: s.label ?? s.id ?? `Series ${i + 1}`,
      points: pointsOf(s, opts.x),
      kind,
      axis: s.axis === "right" ? "right" : "left",
      mark: s.mark === "none" || (s.mark && MARK_SHAPES.includes(s.mark)) ? s.mark : MARK_SHAPES[i % MARK_SHAPES.length],
      pattern: s.pattern && CHART_PATTERNS.includes(s.pattern) ? s.pattern : CHART_PATTERNS[i % CHART_PATTERNS.length],
      dash: typeof s.dash === "string" ? s.dash : s.ghost ? "3 3" : DASHES[i % DASHES.length],
      ghost: !!s.ghost,
      hidden: opts.hidden ? opts.hidden.has(s.id ? String(s.id) : `s${i}`) : !!s.hidden,
      index: i,
    });
  }
  const base = out.find((s) => !s.ghost && !s.hidden) ?? out.find((s) => !s.ghost);
  if (base) {
    for (const s of out) {
      if (!s.ghost) continue;
      s.points = s.points.slice(0, base.points.length).map((p, i) => ({ x: base.points[i].x, y: p.y }));
    }
  }
  return out;
}

/** The series currently drawn. */
export const visible = (series: readonly ChartSeries[]): ChartSeries[] => series.filter((s) => !s.hidden);

/** The first visible non-ghost series: the one the readout, band and forecast follow. */
export function primarySeries(series: readonly ChartSeries[]): ChartSeries | undefined {
  return series.find((s) => !s.hidden && !s.ghost) ?? series.find((s) => !s.ghost);
}

/** The last point with a reading, or undefined. */
export function lastReading(points: readonly ChartPoint[]): ChartPoint | undefined {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].y !== null) return points[i];
  return undefined;
}

// ── scales and ticks ──────────────────────────────────────────────────────

export interface LinearScale {
  (v: number): number;
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
  invert(px: number): number;
}

/** Map `domain` onto `range` linearly; a zero-width domain maps to the range start. */
export function linearScale(domain: readonly [number, number], range: readonly [number, number]): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  const f = ((v: number) => (span === 0 ? r0 : r0 + ((v - d0) / span) * (r1 - r0))) as LinearScale;
  return Object.assign(f, {
    domain,
    range,
    invert: (px: number) => (r1 === r0 ? d0 : d0 + ((px - r0) / (r1 - r0)) * span),
  });
}

const clean = (v: number) => +v.toPrecision(12);

/** A 1-2-5 step that splits `span` into about `count` intervals. */
export function niceStep(span: number, count = 5): number {
  if (!(span > 0)) return 1;
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

/** `[lo, hi]` widened outward to whole steps; a flat domain widens by one either side. */
export function niceDomain(lo: number, hi: number, count = 5): [number, number] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (hi < lo) [lo, hi] = [hi, lo];
  if (hi === lo) return lo === 0 ? [0, 1] : [lo - Math.abs(lo) * 0.1, hi + Math.abs(hi) * 0.1];
  const step = niceStep(hi - lo, count);
  return [clean(Math.floor(lo / step) * step), clean(Math.ceil(hi / step) * step)];
}

/** Round-number ticks inside `[lo, hi]`, at most {@link MAX_TICKS}. */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (hi < lo) [lo, hi] = [hi, lo];
  if (hi === lo) return [lo];
  const step = niceStep(hi - lo, Math.min(count, MAX_TICKS));
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9 && out.length < MAX_TICKS; v += step) {
    out.push(clean(v));
  }
  return out;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TIME_STEPS = [
  SECOND, 5 * SECOND, 15 * SECOND, 30 * SECOND, MINUTE, 5 * MINUTE, 15 * MINUTE, 30 * MINUTE,
  HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY, 365 * DAY,
];

/** Ticks for epoch-ms x on whole UTC seconds, minutes, hours or days. */
export function timeTicks(lo: number, hi: number, count = 5): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return Number.isFinite(lo) ? [lo] : [];
  const raw = (hi - lo) / Math.max(1, count);
  const step = TIME_STEPS.find((s) => s >= raw) ?? Math.ceil(raw / (365 * DAY)) * 365 * DAY;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi && out.length < MAX_TICKS; v += step) out.push(v);
  return out;
}

export type XType = "number" | "time";

/**
 * An x value as text: a number in the element's locale, or for `time` a UTC
 * date/time whose precision follows the visible `span` (ms).
 */
export function formatX(el: Element, x: number, type: XType, span = 0): string {
  if (type !== "time") return formatPlain(el, x, { maximumFractionDigits: 2 });
  const locale = localeOf(el);
  const opts: Intl.DateTimeFormatOptions =
    span < 5 * MINUTE ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }
    : span < 2 * DAY ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    : span < 300 * DAY ? { day: "numeric", month: "short" }
    : { month: "short", year: "numeric" };
  return dateFormat(locale, opts).format(new Date(x));
}

/** `[min, max]` of x over the series' points (gaps included), or null when empty. */
export function extentX(series: readonly ChartSeries[]): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of series) {
    if (!s.points.length) continue;
    lo = Math.min(lo, s.points[0].x);
    hi = Math.max(hi, s.points[s.points.length - 1].x);
  }
  return lo <= hi ? [lo, hi] : null;
}

export interface StackedPoint {
  x: number;
  y0: number;
  /** null = gap. */
  y1: number | null;
}

/**
 * How a stack sits on the y axis: `zero` stacks up from 0; `expand` divides
 * each x by its total so the stack fills 0..1 (shares of a whole); `center`
 * shifts each x down by half its total so the layers flow around 0 (a stream).
 */
export type StackOffset = "zero" | "expand" | "center";

/**
 * Stack series in order: each point sits on the running total at its x. A gap
 * contributes nothing to the series above it and draws as a gap itself. With
 * `expand`, an x whose readings total 0 has no share and every layer is a gap there.
 */
export function stackSeries(series: readonly ChartSeries[], offset: StackOffset = "zero"): Map<string, StackedPoint[]> {
  const total = new Map<number, number>();
  if (offset !== "zero") {
    for (const s of series) for (const p of s.points) if (p.y !== null) total.set(p.x, (total.get(p.x) ?? 0) + p.y);
  }
  const base = (x: number) => (offset === "center" ? -(total.get(x) ?? 0) / 2 : 0);
  const scale = (x: number, v: number) => (offset === "expand" ? v / total.get(x)! : v);
  const acc = new Map<number, number>();
  const out = new Map<string, StackedPoint[]>();
  for (const s of series) {
    out.set(
      s.id,
      s.points.map((p) => {
        const y0 = acc.get(p.x) ?? base(p.x);
        if (p.y === null || (offset === "expand" && !total.get(p.x))) return { x: p.x, y0, y1: null };
        const y1 = y0 + scale(p.x, p.y);
        acc.set(p.x, y1);
        return { x: p.x, y0, y1 };
      }),
    );
  }
  return out;
}

/**
 * `[min, max]` of the readings on one axis, or null when there are none.
 * Areas and bars measure from zero, so their axis includes 0; `stacked` reads
 * the stack extent (bottoms and tops) of the area series.
 */
export function extentY(
  series: readonly ChartSeries[],
  opts: { axis?: Axis; stacked?: Map<string, StackedPoint[]>; zero?: boolean; xDomain?: readonly [number, number] } = {},
): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  let zero = !!opts.zero;
  const [x0, x1] = opts.xDomain ?? [-Infinity, Infinity];
  for (const s of series) {
    if (opts.axis && s.axis !== opts.axis) continue;
    if (s.kind !== "line") zero = true;
    const stack = opts.stacked?.get(s.id);
    const ys = stack
      ? stack.filter((p) => p.x >= x0 && p.x <= x1 && p.y1 !== null).flatMap((p) => [p.y0, p.y1])
      : s.points.filter((p) => p.x >= x0 && p.x <= x1).map((p) => p.y);
    for (const y of ys) {
      if (y === null) continue;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
  }
  if (lo > hi) return null;
  if (zero) return [Math.min(0, lo), Math.max(0, hi)];
  return [lo, hi];
}

// ── paths ─────────────────────────────────────────────────────────────────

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

/** A point mark of radius `r` at (cx, cy). Cross and plus are strokes only ({@link markFilled}). */
export function markPath(shape: MarkShape, cx: number, cy: number, r: number): string {
  const c = (n: number) => coord(n, 2);
  switch (shape) {
    case "square": {
      const h = r * 0.9;
      return `M${c(cx - h)} ${c(cy - h)}H${c(cx + h)}V${c(cy + h)}H${c(cx - h)}Z`;
    }
    case "triangle":
      return `M${c(cx)} ${c(cy - r * 1.15)}L${c(cx + r * 1.05)} ${c(cy + r * 0.85)}L${c(cx - r * 1.05)} ${c(cy + r * 0.85)}Z`;
    case "diamond":
      return `M${c(cx)} ${c(cy - r * 1.3)}L${c(cx + r)} ${c(cy)}L${c(cx)} ${c(cy + r * 1.3)}L${c(cx - r)} ${c(cy)}Z`;
    case "cross":
      return `M${c(cx - r)} ${c(cy - r)}L${c(cx + r)} ${c(cy + r)}M${c(cx + r)} ${c(cy - r)}L${c(cx - r)} ${c(cy + r)}`;
    case "plus":
      return `M${c(cx - r * 1.2)} ${c(cy)}H${c(cx + r * 1.2)}M${c(cx)} ${c(cy - r * 1.2)}V${c(cy + r * 1.2)}`;
    default:
      return `M${c(cx - r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 0 ${c(cx + r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 0 ${c(cx - r)} ${c(cy)}Z`;
  }
}

/** Whether a mark shape is filled (else stroked only). */
export const markFilled = (shape: MarkShape): boolean => !STROKED.has(shape);

/** The smallest gap between neighbouring xs in px, for bar widths; `fallback` with fewer than two. */
export function minGap(xs: readonly number[], sx: Scale, fallback: number): number {
  let gap = Infinity;
  for (let i = 1; i < xs.length; i++) gap = Math.min(gap, Math.abs(sx(xs[i]) - sx(xs[i - 1])));
  return Number.isFinite(gap) && gap > 0 ? gap : fallback;
}

// ── distributions and ranks ───────────────────────────────────────────────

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

/**
 * Each series' rank at every x, 1 = the highest reading (`order: "asc"`: the
 * lowest). Ties share the better rank. A gap has no rank (null) and takes no
 * place from the others.
 */
export function rankSeries(series: readonly ChartSeries[], order: "desc" | "asc" = "desc"): Map<string, ChartPoint[]> {
  const byX = new Map<number, number[]>();
  for (const s of series) for (const p of s.points) if (p.y !== null) (byX.get(p.x) ?? byX.set(p.x, []).get(p.x)!).push(p.y);
  for (const ys of byX.values()) ys.sort((a, b) => (order === "asc" ? a - b : b - a));
  const out = new Map<string, ChartPoint[]>();
  for (const s of series) {
    out.set(s.id, s.points.map((p) => ({ x: p.x, y: p.y === null ? null : byX.get(p.x)!.indexOf(p.y) + 1 })));
  }
  return out;
}

// ── patterns ──────────────────────────────────────────────────────────────

/**
 * `<pattern>` definitions for every {@link ChartPattern}, ids `${prefix}-<name>`.
 * The marks paint `var(--_pattern-ink)`, monochrome, so a fill reads without colour.
 */
export function patternDefs(prefix: string): string {
  const ink = `style="fill: var(--_pattern-ink); stroke: var(--_pattern-ink)"`;
  return `
    <pattern id="${prefix}-hatched" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(-45)">
      <rect width="1.6" height="5" ${ink} stroke-width="0"></rect></pattern>
    <pattern id="${prefix}-dotted" patternUnits="userSpaceOnUse" width="4" height="4">
      <circle cx="2" cy="2" r="0.9" ${ink} stroke-width="0"></circle></pattern>
    <pattern id="${prefix}-crosshatch" patternUnits="userSpaceOnUse" width="6" height="6">
      <path d="M0 0L6 6M6 0L0 6" ${ink} stroke-width="0.8" fill="none"></path></pattern>`;
}

/** The `fill` for a pattern: a pattern url, `currentColor` (solid) or `none` (outline). */
export function patternFill(prefix: string, pattern: ChartPattern): string {
  if (pattern === "solid") return "currentColor";
  if (pattern === "outline") return "none";
  return `url(#${prefix}-${pattern})`;
}

// ── reading line ──────────────────────────────────────────────────────────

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

// ── brush ─────────────────────────────────────────────────────────────────

/** The x domain a drag from px `a` to px `b` selects, or null under `minPx`. */
export function brushDomain(sx: LinearScale, a: number, b: number, minPx = 4): [number, number] | null {
  const [r0, r1] = [Math.min(...sx.range), Math.max(...sx.range)];
  const lo = Math.max(r0, Math.min(a, b));
  const hi = Math.min(r1, Math.max(a, b));
  if (hi - lo < minPx) return null;
  return [sx.invert(lo), sx.invert(hi)];
}

// ── forecast ──────────────────────────────────────────────────────────────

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

// ── compare ───────────────────────────────────────────────────────────────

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

// ── DOM ───────────────────────────────────────────────────────────────────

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
