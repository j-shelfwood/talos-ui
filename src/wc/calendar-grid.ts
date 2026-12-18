/**
 * The month grid model behind <talos-calendar>: which column a day sits in,
 * where an APG grid key moves the active day, and the text of the range
 * caption. Plain functions over `Y-m-d` strings; the component owns the DOM.
 */
import { addDays, addMonths, addYears, daysBetween, dateFormat, isoWeekday, utcDate, type IsoDate } from "./date";

/** The column (0..6) of `iso` in a week that starts on ISO weekday `firstDay`. */
export function weekColumn(iso: IsoDate, firstDay: number): number {
  return (isoWeekday(iso) - firstDay + 7) % 7;
}

/** A date that falls on column `i` of a week starting on ISO weekday `firstDay`, for its weekday name. */
export function weekdayAt(i: number, firstDay: number): Date {
  // 2024-01-01 is a Monday: weekday n (1..7) is 2024-01-0n.
  return utcDate(`2024-01-0${((firstDay - 1 + i) % 7) + 1}`);
}

/**
 * The day an APG grid navigation key moves `active` to, or null for any other
 * key. `dir` is -1 under RTL, which mirrors ArrowLeft/ArrowRight.
 */
export function gridKeyTarget(key: string, shift: boolean, active: IsoDate, dir: 1 | -1, firstDay: number): IsoDate | null {
  const column = weekColumn(active, firstDay);
  switch (key) {
    case "ArrowRight": return addDays(active, dir);
    case "ArrowLeft": return addDays(active, -dir);
    case "ArrowDown": return addDays(active, 7);
    case "ArrowUp": return addDays(active, -7);
    case "PageDown": return shift ? addYears(active, 1) : addMonths(active, 1);
    case "PageUp": return shift ? addYears(active, -1) : addMonths(active, -1);
    case "Home": return addDays(active, -column);
    case "End": return addDays(active, 6 - column);
    default: return null;
  }
}

/** "14 Dec – 18 Dec · 4 nights"; a pending start alone reads "From 14 Dec". */
export function rangeSpanText(from: IsoDate, to: IsoDate, locale: string | undefined, pending: boolean, unit: "nights" | "days"): string {
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const fmt = (iso: IsoDate, year: boolean) =>
    dateFormat(locale, year ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" }).format(utcDate(iso));
  if (pending && from === to) return `From ${fmt(from, false)}`;
  const days = unit === "days";
  const n = daysBetween(from, to) + (days ? 1 : 0);
  const word = days ? (n === 1 ? "day" : "days") : n === 1 ? "night" : "nights";
  return `${fmt(from, !sameYear)} – ${fmt(to, !sameYear)} · ${n} ${word}`;
}
