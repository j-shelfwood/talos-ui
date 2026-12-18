/**
 * The chart series model: what a consumer passes on `.series` and the
 * normalized form every x/y chart draws. {@link normalizeSeries} accepts
 * `{ values }` (y per index or per shared x) or `{ points: [{x, y}] }`; a null
 * or non-finite y is a gap, never a fabricated 0; input is capped at
 * {@link MAX_SERIES} series and {@link MAX_POINTS} points each. The extents,
 * stack offsets (zero, expand = shares, center = stream) and ranks are derived
 * series over the same points.
 */
import { CHART_PATTERNS, DASHES, MARK_SHAPES, type ChartPattern, type MarkShape } from "./chart-marks";

/** Upper bound on series per chart: one legend button and one path group each. */
export const MAX_SERIES = 24;
/** Upper bound on points per series: one path vertex each; the newest are kept. */
export const MAX_POINTS = 10_000;

export type SeriesKind = "line" | "area" | "bar";
export type Axis = "left" | "right";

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
