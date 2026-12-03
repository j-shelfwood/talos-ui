// TimeAxis: the canvas's sticky time ruler: along the top when time runs across, down the left edge when it runs down.
// World position maps to a time through the view's `tOf`; with a compressed scale (time-scale.ts) the view also gives
// `pOf`, its pixels per ms where time is linear, and the breaks: ticks are then placed through `pOf`, none inside a break,
// and each break is a hatched gap on the ruler naming the day it skips into, or how long it is. Ticks come from ticks.ts
// (local midnights major, in the timezone and locale of `fmt`), at least 80 px apart (48 px down the side). Pure strings.
import type { Orientation } from "./lane";
import { dayLabel, duration, localMidnight, type TimeFormat, ticks } from "./ticks";
import type { TimeBreak } from "./time-scale";

export type AxisTime = { tOf: (p: number) => number; pOf?: (t: number) => number; pxPerMs?: number; breaks?: TimeBreak[] };

/* What a break says: the day it crosses into when it spans a midnight, else its length. */
export function breakLabel(b: TimeBreak, f: TimeFormat = {}): string {
  const m = localMidnight(b.to, f.tz);
  if (m > b.from) return dayLabel(m, f);
  return duration(b.to - b.from);
}

export function timeAxisHtml(time: AxisTime, vp: { x: number; y: number; zoom: number }, extent: number, o: Orientation = "horizontal", f: TimeFormat = {}, now = Date.now()): string {
  const off = o === "vertical" ? vp.y : vp.x, pos = o === "vertical" ? "top" : "left", size = o === "vertical" ? "height" : "width";
  const t0 = time.tOf(-off / vp.zoom), t1 = time.tOf((extent - off) / vp.zoom);
  if (!(t1 > t0)) return "";
  const at = time.pOf ? (t: number) => time.pOf!(t) * vp.zoom + off : (t: number) => ((t - t0) / (t1 - t0)) * extent;
  const pxPerMs = time.pOf && time.pxPerMs ? time.pxPerMs * vp.zoom : extent / (t1 - t0);
  const breaks = (time.breaks ?? []).filter((b) => b.to > t0 && b.from < t1);
  const min = o === "vertical" ? 48 : 80, LABEL = o === "vertical" ? 16 : 70;
  // a break wide enough on screen carries a label, and no tick may sit on it; a thin one is only the hatching
  // the label keeps 14 px on screen even when the break is thinner, so the day it crosses into is never lost
  // a label that would overlap the one before it (breaks close together at a far zoom) is dropped; its hatching stays
  let labelEnd = -Infinity;
  const gaps = breaks.map((b) => ({ b, p: b.at * vp.zoom + off, s: b.size * vp.zoom })).map((g) => {
    const start = g.s < 14 ? g.p - (14 - g.s) / 2 : g.p, label = g.s >= 4 && start >= labelEnd + 2;
    if (label) labelEnd = start + Math.max(g.s, 14);
    return { ...g, label };
  });
  const clear = (p: number) => gaps.every((g) => (g.label ? p < g.p - LABEL || p > g.p + Math.max(g.s, LABEL) : p < g.p - 2 || p > g.p + g.s + 2));
  let last = -Infinity;
  const tickHtml = ticks([t0, t1], pxPerMs, { ...f, minPx: min }).ticks.map((t) => {
    const p = at(t.t);
    if (!clear(p) || p - last < min / 2) return "";
    last = p;
    return `<span class="talos-graph__tick${t.major ? " is-major" : ""}" style="${pos}:${p}px">${t.label}</span>`;
  }).join("");
  const breakHtml = gaps.map((g) => `<span class="talos-graph__gap" style="${pos}:${g.label && g.s < 14 ? g.p - (14 - g.s) / 2 : g.p}px;${size}:${g.label ? Math.max(g.s, 14) : g.s}px" title="quiet: ${duration(g.b.to - g.b.from)}">${g.label ? breakLabel(g.b, f) : ""}</span>`).join("");
  return breakHtml + tickHtml + (now > t0 && now < t1 ? `<span class="talos-graph__now" style="${pos}:${at(now)}px" title="now"></span>` : "");
}
