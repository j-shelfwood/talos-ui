/**
 * Time of day as minutes since midnight, behind <talos-time-picker>: parsing
 * and writing `HH:MM`, the locale's 12- or 24-hour cycle and AM/PM words, and
 * where a spinbutton key moves one segment of the time.
 */

export type Segment = "hour" | "minute" | "period";

/** Minutes since midnight of `HH:MM`; null for anything else. */
export function parseClock(raw: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((raw ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** `HH:MM` of minutes since midnight (wrapped into the day). */
export function clockText(minutes: number): string {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Whether the locale counts the day in two 12-hour halves. */
export function usesTwelveHours(locale: string | undefined): boolean {
  try {
    const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
    return cycle === "h12" || cycle === "h11";
  } catch {
    return false;
  }
}

/** The locale's AM and PM words. */
export function periodNames(locale: string | undefined): [string, string] {
  const at = (h: number) => {
    try {
      const parts = new Intl.DateTimeFormat(locale, { hour: "numeric", hourCycle: "h12", timeZone: "UTC" }).formatToParts(Date.UTC(2024, 0, 1, h));
      return parts.find((p) => p.type === "dayPeriod")?.value ?? (h < 12 ? "AM" : "PM");
    } catch {
      return h < 12 ? "AM" : "PM";
    }
  };
  return [at(9), at(21)];
}

/**
 * The time `key` moves `t` to while `segment` has focus, or null for a key
 * that does not step it. The hour wraps within its 12- or 24-hour span, the
 * minute cycles through multiples of `step`, the period swaps the half day
 * (A and P set it).
 */
export function stepSegment(segment: Segment, key: string, t: number, step: number, twelve: boolean): number | null {
  const h = Math.floor(t / 60);
  const m = t % 60;
  if (segment === "hour") {
    const span = twelve ? 12 : 24;
    const base = twelve ? h - (h % 12) : 0;
    const within = (hh: number) => base + ((((hh - base) % span) + span) % span);
    switch (key) {
      case "ArrowUp": return (h + 1) * 60 + m;
      case "ArrowDown": return (h - 1) * 60 + m;
      case "PageUp": return (h + 1) * 60 + m;
      case "PageDown": return (h - 1) * 60 + m;
      case "Home": return within(twelve ? base + 1 : 0) * 60 + m;
      case "End": return within(twelve ? base + 12 : 23) * 60 + m;
      default: return null;
    }
  }
  if (segment === "minute") {
    // The valid minutes (0, step, 2·step, … < 60); stepping cycles through them,
    // so a step that does not divide 60 never lands off the grid.
    const grid = Array.from({ length: Math.ceil(60 / step) }, (_, k) => k * step);
    const at = Math.floor(m / step);
    const onGrid = m === grid[at];
    const cycle = (k: number) => grid[((k % grid.length) + grid.length) % grid.length];
    switch (key) {
      case "ArrowUp": return h * 60 + cycle(at + 1);
      case "ArrowDown": return h * 60 + (onGrid ? cycle(at - 1) : grid[at]);
      case "PageUp": return h * 60 + cycle(at + 10);
      case "PageDown": return h * 60 + cycle((onGrid ? at : at + 1) - 10);
      case "Home": return h * 60;
      case "End": return h * 60 + grid[grid.length - 1];
      default: return null;
    }
  }
  const k = key.toLowerCase();
  if (["ArrowUp", "ArrowDown", "PageUp", "PageDown"].includes(key)) return t + (h < 12 ? 720 : -720);
  if (key === "Home" || k === "a") return h >= 12 ? t - 720 : t;
  if (key === "End" || k === "p") return h < 12 ? t + 720 : t;
  return null;
}
