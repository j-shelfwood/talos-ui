// TimeScale: a world axis for time that collapses quiet stretches. Each time that matters (an item) holds `before` and
// `after` ms around it; held spans closer than `minGap` merge; every quiet stretch between them (and before the first and
// after the last, up to `since` and `until`) is drawn as a break of `breakPx`, so a week with three busy evenings reads as
// three blocks, not seven days of mostly empty canvas. Inside a held span the scale is linear (`pxPerMs`); inside a break
// time maps linearly onto the break's few pixels, so `pos` and `time` stay monotonic inverses everywhere. Pure (tested in
// time-scale.test.ts).
export type TimeBreak = { at: number; size: number; from: number; to: number };
export type TimeScale = { pos: (t: number) => number; time: (p: number) => number; breaks: TimeBreak[]; end: number; pxPerMs: number };
export type TimeScaleOptions = { origin: number; pxPerMs: number; before: number; after: number; minGap: number; breakPx: number };

export function timeScale(times: number[], since: number, until: number, o: TimeScaleOptions): TimeScale {
  const held: [number, number][] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const a = Math.max(since, t - o.before), b = Math.min(until, t + o.after), last = held[held.length - 1];
    if (last && a - last[1] < o.minGap) last[1] = Math.max(last[1], b);
    else held.push([a, b]);
  }
  // the pieces in order: a held span is linear at pxPerMs, a gap is a break; a short gap at either end stays linear
  type Piece = { t0: number; t1: number; p0: number; p1: number; gap: boolean };
  const pieces: Piece[] = [];
  let t = since, p = o.origin;
  const push = (t1: number, gap: boolean) => {
    if (t1 <= t) return;
    const size = gap && t1 - t >= o.minGap ? o.breakPx : (t1 - t) * o.pxPerMs;
    pieces.push({ t0: t, t1, p0: p, p1: p + size, gap: gap && t1 - t >= o.minGap });
    t = t1; p += size;
  };
  for (const [a, b] of held) { push(a, true); push(b, false); }
  push(until, true);
  if (!pieces.length) pieces.push({ t0: since, t1: until, p0: o.origin, p1: o.origin + (until - since) * o.pxPerMs, gap: false });
  const lin = (x: number, x0: number, x1: number, y0: number, y1: number) => (x1 === x0 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
  const first = pieces[0], last = pieces[pieces.length - 1];
  const pos = (x: number) => {
    if (x <= first.t0) return first.p0 - (first.t0 - x) * o.pxPerMs;
    if (x >= last.t1) return last.p1 + (x - last.t1) * o.pxPerMs;
    const q = pieces.find((k) => x <= k.t1)!;
    return lin(x, q.t0, q.t1, q.p0, q.p1);
  };
  const time = (y: number) => {
    if (y <= first.p0) return first.t0 - (first.p0 - y) / o.pxPerMs;
    if (y >= last.p1) return last.t1 + (y - last.p1) / o.pxPerMs;
    const q = pieces.find((k) => y <= k.p1)!;
    return lin(y, q.p0, q.p1, q.t0, q.t1);
  };
  return { pos, time, end: last.p1, pxPerMs: o.pxPerMs, breaks: pieces.filter((k) => k.gap).map((k) => ({ at: k.p0, size: k.p1 - k.p0, from: k.t0, to: k.t1 })) };
}
