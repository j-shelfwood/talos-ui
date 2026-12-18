/**
 * Chart scales and axes: the linear scale, round-number and UTC time ticks,
 * x values as text, and the x domain a brush drag selects.
 */
import { formatPlain, localeOf } from "./format";
import { dateFormat } from "./date";

/** Upper bound on ticks per axis, whatever `count` asks for. */
export const MAX_TICKS = 50;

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

/** The x domain a drag from px `a` to px `b` selects, or null under `minPx`. */
export function brushDomain(sx: LinearScale, a: number, b: number, minPx = 4): [number, number] | null {
  const [r0, r1] = [Math.min(...sx.range), Math.max(...sx.range)];
  const lo = Math.max(r0, Math.min(a, b));
  const hi = Math.min(r1, Math.max(a, b));
  if (hi - lo < minPx) return null;
  return [sx.invert(lo), sx.invert(hi)];
}
