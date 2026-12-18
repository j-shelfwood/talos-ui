/**
 * Orbit mechanics of `<talos-orbital>`: where the rings sit inside the square,
 * where a new node spawns, how a node's figures map to its size, orbit speed,
 * flow arc and particles, and the arc geometry the particles travel. Plain
 * numbers in, plain numbers out; the component owns the DOM, the motion state
 * and the timing.
 */
import { clamp } from "../util";

/** Radius of the core disc in an instrument `size` px square. */
export function coreRadius(size: number): number {
  return size * 0.1;
}

/** Distance from the centre to the outermost ring band and the axis ends. */
export function orbitReach(size: number): number {
  return size * 0.46;
}

/** Orbit radius of ring `ring` (1 = innermost) of `rings`, spaced evenly between the core and the edge. */
export function ringRadius(ring: number, rings: number, size: number): number {
  const inner = coreRadius(size) + size * 0.06;
  const outer = orbitReach(size);
  return inner + ((outer - inner) * (ring - 0.5)) / rings;
}

/** A node's `ring` field as a ring number in 1..rings (missing or invalid reads as 1). */
export function ringOf(ring: unknown, rings: number): number {
  return clamp(Math.round(Number(ring) || 1), 1, rings);
}

/**
 * Starting angle (radians) of the `index`th of `count` nodes on `ring`: evenly
 * spaced from 12 o'clock, each ring rotated so nodes on adjacent rings do not
 * line up.
 */
export function spawnAngle(index: number, count: number, ring: number): number {
  return (index / count) * Math.PI * 2 + ring * 0.7 - Math.PI / 2;
}

/** A node's `rate` field clamped to 0..100 (0 = parked). */
export function flowRate(rate: unknown): number {
  return clamp(Number(rate) || 0, 0, 100);
}

/** Orbit speed in radians per second: proportional to rate, inner rings faster. */
export function angularVelocity(rate: number, ring: number, rings: number): number {
  return (rate / 100) * 0.7 * (1 + (rings - ring) * 0.12);
}

/** Particle travel along the flow arc, in arcs per second. */
export function particleSpeed(rate: number): number {
  return 0.25 + (rate / 100) * 0.9;
}

/** Number of particles on a flowing arc: one per quarter of the rate range. */
export function particleCount(rate: number): number {
  return clamp(Math.ceil(rate / 25), 1, 4);
}

/** Opacity of a flowing arc, rising with rate. */
export function arcOpacity(rate: number): number {
  return 0.12 + (rate / 100) * 0.5;
}

/** Node dot radius from its `load` field (0..1) in an instrument `size` px square. */
export function dotRadius(load: unknown, size: number): number {
  return 3 + clamp(Number(load) || 0, 0, 1) * size * 0.022;
}

/** Halo pulse period in seconds: 1.6 s at the critical threshold, shortening with the overshoot to 0.5 s. */
export function pulsePeriod(value: number, crit: number): number {
  return clamp(1.6 - (value - crit) * 0.08, 0.5, 1.6);
}

/**
 * Control point of the flow arc from the centre `c` to a node at radius `r`
 * and `angle`: half way out, trailing the node so the arc bends behind it.
 */
export function arcControl(c: number, r: number, angle: number): { x: number; y: number } {
  return { x: c + r * 0.5 * Math.cos(angle - 0.25), y: c + r * 0.5 * Math.sin(angle - 0.25) };
}

/** One coordinate of the quadratic Bézier `from` → `ctrl` → `to` at `t` (0..1). */
export function quadAt(t: number, from: number, ctrl: number, to: number): number {
  const u = 1 - t;
  return u * u * from + 2 * u * t * ctrl + t * t * to;
}
