/**
 * The dial geometry of <talos-gauge>, shared with <talos-arc-picker> so the
 * read-only and the interactive dial draw the same arc. Angles are screen
 * degrees (y down, 0 = right, 90 = bottom); the opening of a `sweep`-degree
 * arc is centred on the bottom, so the fill grows left to right across the top.
 */
import { coord } from "./format";

/** Sweep clamped to 180..300 and the start and end angles of the arc. */
export function arcSpan(sweepAttr: number): { sweep: number; start: number; end: number } {
  const sweep = Math.max(180, Math.min(300, sweepAttr));
  const start = 90 + (360 - sweep) / 2;
  return { sweep, start, end: start + sweep };
}

/** Polar to cartesian on the dial circle, angle in screen degrees. */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/** An SVG arc path from angle `a0` to `a1` (clockwise when a1 > a0). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M ${coord(x0)} ${coord(y0)} A ${coord(r)} ${coord(r)} 0 ${large} ${sweep} ${coord(x1)} ${coord(y1)}`;
}

/**
 * Where a point at (dx, dy) from the centre falls along the arc, 0..1. A
 * point in the opening snaps to the nearer end.
 */
export function arcFraction(dx: number, dy: number, start: number, sweep: number): number {
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const along = (((deg - start) % 360) + 360) % 360;
  if (along <= sweep) return along / sweep;
  return along - sweep < (360 - sweep) / 2 ? 1 : 0;
}
