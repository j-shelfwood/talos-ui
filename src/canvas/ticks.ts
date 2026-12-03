// Time ticks: the ticks of a time range at a zoom, labelled in one date style ("Thu 19-11" for a day, "14:05" for a
// clock) in a timezone and locale the caller names. Local midnights are major ticks; steps of an hour and longer are
// aligned to local time, also across a DST change. Pure, no DOM. Used by the canvas's time axis (time-axis.ts) and
// exported for any other time ruler (a talos-timeline consumer, a scrubber).

/* Where and how times are written. `tz`: an IANA zone (default: the runtime's own); `locale`: a BCP 47 tag (default:
   the runtime's own). The label shape stays "weekday dd-mm" and "hh:mm" (24 h) in every locale; the weekday name is
   the locale's. */
export type TimeFormat = { tz?: string; locale?: string };
export type Tick = { t: number; label: string; major: boolean };
export type TickScale = "minute" | "hour" | "day" | "week";
export type TickOptions = TimeFormat & { /* the least distance between ticks, in px (default 64) */ minPx?: number };

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/* The tick steps, finest first, with the scale each one reads as. */
export const TICK_STEPS: { ms: number; scale: TickScale }[] = [
  { ms: 5 * MIN, scale: "minute" }, { ms: 15 * MIN, scale: "minute" }, { ms: 30 * MIN, scale: "minute" },
  { ms: HOUR, scale: "hour" }, { ms: 3 * HOUR, scale: "hour" }, { ms: 6 * HOUR, scale: "hour" }, { ms: 12 * HOUR, scale: "hour" },
  { ms: DAY, scale: "day" }, { ms: 7 * DAY, scale: "week" },
];

const runtimeTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// a formatter costs far more to build than to use: one per zone, locale and option set
const fmts = new Map<string, Intl.DateTimeFormat>();
const fmt = (o: Intl.DateTimeFormatOptions, f: TimeFormat) => {
  const tz = f.tz ?? runtimeTz(), key = `${tz}|${f.locale ?? ""}|${JSON.stringify(o)}`;
  let x = fmts.get(key);
  if (!x) fmts.set(key, (x = new Intl.DateTimeFormat(f.locale, { timeZone: tz, hourCycle: "h23", ...o })));
  return x;
};
const parts = (t: number, o: Intl.DateTimeFormatOptions, f: TimeFormat) =>
  Object.fromEntries(fmt(o, f).formatToParts(t).map((x) => [x.type, x.value])) as Record<string, string>;

/* "Thu 19-11": the local weekday and date. */
export const dayLabel = (t: number, f: TimeFormat = {}) => { const p = parts(t, { weekday: "short", day: "2-digit", month: "2-digit" }, f); return `${p.weekday} ${p.day}-${p.month}`; };
/* "14:05": the local time. */
export const clock = (t: number, f: TimeFormat = {}) => { const p = parts(t, { hour: "2-digit", minute: "2-digit" }, f); return `${p.hour}:${p.minute}`; };
/* "Thu 19-11 14:05". */
export const dayStamp = (t: number, f: TimeFormat = {}) => `${dayLabel(t, f)} ${clock(t, f)}`;

/* The wall-clock offset of `tz` at t, in ms (Amsterdam: +1 h or +2 h). */
export function tzOffset(t: number, tz: string = runtimeTz()): number {
  const p = Object.fromEntries(fmt({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }, { tz, locale: "en-GB" })
    .formatToParts(t).filter((x) => x.type !== "literal").map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}

/* Local midnight (in `tz`) at or before t. */
export function localMidnight(t: number, tz: string = runtimeTz()): number {
  const local = t + tzOffset(t, tz);
  const m = local - (((local % DAY) + DAY) % DAY);
  return m - tzOffset(m - tzOffset(t, tz), tz);
}

/* One duration grammar: "45s", "14m", "1h 14m", "2h", "3d 12h", "4d"; rounded to the smallest unit shown. */
export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  if (m < 1440) return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  const h = Math.round(m / 60);
  return h % 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h / 24}d`;
}

/* The ticks of `range` ([t0, t1], epoch ms) at `pxPerMs` (the zoom: screen px per ms): the finest step at least `minPx`
   apart. Minute and hour steps are labelled hh:mm (a local midnight is a major tick labelled with the date), day steps
   with the weekday and date (Monday major), week steps with the Monday's date. */
export function ticks(range: readonly [number, number], pxPerMs: number, o: TickOptions = {}): { step: number; scale: TickScale; ticks: Tick[] } {
  const [t0, t1] = range, tz = o.tz ?? runtimeTz(), f: TimeFormat = { tz, locale: o.locale };
  const s = TICK_STEPS.find((x) => x.ms * pxPerMs >= (o.minPx ?? 64)) ?? TICK_STEPS.at(-1)!;
  const off = (t: number) => tzOffset(t, tz), mid = (t: number) => localMidnight(t, tz);
  const out: Tick[] = [];
  let t: number;
  // sub-hour steps align to local time too (a zone may be offset by :30 or :45)
  if (s.ms < HOUR) { const o0 = off(t0); t = Math.floor((t0 + o0) / s.ms) * s.ms - o0; }
  else if (s.scale === "week") { const m = mid(t0); const dow = (new Date(m + off(m)).getUTCDay() + 6) % 7; t = mid(m - dow * DAY + 2 * HOUR); }
  else t = mid(t0);
  for (let i = 0; t <= t1 && i < 2000; i++) {
    if (t >= t0) {
      const atMidnight = mid(t) === t;
      if (s.scale === "minute" || s.scale === "hour") out.push({ t, major: atMidnight, label: atMidnight ? dayLabel(t, f) : clock(t, f) });
      else if (s.scale === "day") out.push({ t, major: new Date(t + off(t)).getUTCDay() === 1, label: dayLabel(t, f) });
      else { const d = dayLabel(t, f); out.push({ t, major: true, label: `wk ${d.slice(d.indexOf(" ") + 1)}` }); }
    }
    // across a DST change a local step is not a fixed length: re-align hour+ steps to local time after adding
    if (s.ms < HOUR) t += s.ms;
    else if (s.ms % DAY === 0) t = mid(t + s.ms + 2 * HOUR);
    else { const next = t + s.ms; t = next - (off(next) - off(t)); }
  }
  return { step: s.ms, scale: s.scale, ticks: out };
}
