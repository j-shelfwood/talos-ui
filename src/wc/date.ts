/**
 * Calendar-date arithmetic for <talos-calendar> and <talos-date-picker>, on
 * plain `Y-m-d` strings. A calendar date has no time zone, so every Date made
 * here is a UTC midnight and only its UTC fields are read: a local offset or a
 * DST switch can never move a day.
 *
 * Also the locale facts the calendar needs: the first day of the week
 * (`Intl.Locale#getWeekInfo`, else Sunday for US and Monday elsewhere) and the
 * order of day, month and year in the locale's short numeric format, so typed
 * text such as `14-12-2026` (nl) or `12/14/2026` (en-US) parses.
 */

/** A `Y-m-d` string: four-digit year, two-digit month and day. */
export type IsoDate = string;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const utc = (y: number, m: number, d: number): Date => {
  const date = new Date(Date.UTC(2000, m - 1, d));
  date.setUTCFullYear(y);
  return date;
};

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/** The `Y-m-d` of a UTC date. */
export const isoOf = (date: Date): IsoDate =>
  `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** A real calendar date as `Y-m-d`, or null (wrong shape, month 13, 30 February). */
export function isoFromParts(y: number, m: number, d: number): IsoDate | null {
  if (![y, m, d].every(Number.isInteger) || y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) return null;
  if (d > daysInMonth(y, m)) return null;
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** The parts of a valid `Y-m-d`, or null. */
export function parseIso(s: string | null | undefined): { y: number; m: number; d: number } | null {
  const hit = ISO.exec((s ?? "").trim());
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  return isoFromParts(y, m, d) ? { y, m, d } : null;
}

/** Whether `s` is a valid `Y-m-d`. */
export const isIso = (s: string | null | undefined): s is IsoDate => parseIso(s) !== null;


const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function daysInMonth(y: number, m: number): number {
  return m === 2 && isLeap(y) ? 29 : MONTH_DAYS[m - 1];
}

export const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

const dateOf = (iso: IsoDate): Date => {
  const p = parseIso(iso)!;
  return utc(p.y, p.m, p.d);
};

/** The date `n` days after `iso` (negative goes back). */
export function addDays(iso: IsoDate, n: number): IsoDate {
  const date = dateOf(iso);
  date.setUTCDate(date.getUTCDate() + n);
  return isoOf(date);
}

/** The same day `n` months later, on the month's last day where it has no such day (31 Jan + 1 = 28/29 Feb). */
export function addMonths(iso: IsoDate, n: number): IsoDate {
  const p = parseIso(iso)!;
  const index = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(index / 12);
  const m = index - y * 12 + 1;
  return isoFromParts(y, m, Math.min(p.d, daysInMonth(y, m))) ?? iso;
}

export const addYears = (iso: IsoDate, n: number): IsoDate => addMonths(iso, n * 12);

/** Day of the week, 1 = Monday ... 7 = Sunday (the `Intl.Locale` week-info numbering). */
export function isoWeekday(iso: IsoDate): number {
  return dateOf(iso).getUTCDay() || 7;
}

/** The first of the month `iso` is in. */
export const startOfMonth = (iso: IsoDate): IsoDate => `${iso.slice(0, 8)}01`;

/** `iso` limited to [min, max]; an absent or invalid bound is no limit. */
export function clampIso(iso: IsoDate, min: string | null, max: string | null): IsoDate {
  if (isIso(min) && iso < min) return min;
  if (isIso(max) && iso > max) return max;
  return iso;
}

/** Today in the local time zone, as `Y-m-d`. */
export function todayIso(now = new Date()): IsoDate {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** UTC midnight of `iso`, for Intl formatting with `timeZone: "UTC"`. */
export const utcDate = dateOf;

type WeekInfo = { firstDay?: number };

/**
 * The locale's first day of the week, 1 = Monday ... 7 = Sunday. Reads
 * `Intl.Locale#getWeekInfo()` (or the older `weekInfo` getter); without either,
 * Sunday for a US region and Monday elsewhere.
 */
export function firstDayOfWeek(locale: string | undefined): number {
  let loc: Intl.Locale;
  try {
    loc = new Intl.Locale(locale || Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 1;
  }
  const l = loc as Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };
  try {
    const info = typeof l.getWeekInfo === "function" ? l.getWeekInfo() : l.weekInfo;
    if (info && Number.isInteger(info.firstDay) && info.firstDay! >= 1 && info.firstDay! <= 7) return info.firstDay!;
  } catch {
    /* fall through to the region rule */
  }
  return loc.maximize().region === "US" ? 7 : 1;
}

/** The order of day, month and year in the locale's short numeric date, e.g. ["d","m","y"] for nl. */
export function dateOrder(locale: string | undefined): ("y" | "m" | "d")[] {
  try {
    const parts = new Intl.DateTimeFormat(locale, { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" })
      .formatToParts(new Date(Date.UTC(2026, 11, 4)));
    const order = parts
      .map((p) => (p.type === "year" ? "y" : p.type === "month" ? "m" : p.type === "day" ? "d" : null))
      .filter((t): t is "y" | "m" | "d" => t !== null);
    if (order.length === 3 && new Set(order).size === 3) return order;
  } catch {
    /* invalid locale: ISO order */
  }
  return ["y", "m", "d"];
}

/**
 * Typed text as `Y-m-d`: the ISO form, or three numbers in the locale's short
 * order with any separators (`14-12-2026`, `12/14/2026`, `14.12.2026`). The year
 * must have four digits, so `1/2/26` is not guessed. Null when it is no date.
 */
export function parseDateText(text: string, locale: string | undefined): IsoDate | null {
  const s: string = text.trim();
  if (parseIso(s)) return s;
  const groups = s.split(/[^\d]+/).filter(Boolean);
  if (groups.length !== 3 || !/^[\d\s./-]+$/.test(s)) return null;
  const order = dateOrder(locale);
  const at = (k: "y" | "m" | "d") => groups[order.indexOf(k)];
  if (at("y").length !== 4 || at("m").length > 2 || at("d").length > 2) return null;
  return isoFromParts(Number(at("y")), Number(at("m")), Number(at("d")));
}

export interface DateRules {
  min: string | null;
  max: string | null;
  weekdaysOnly: boolean;
  required: boolean;
  locale: string | undefined;
}

/**
 * The validity of a date control's raw value against its rules: the flags for
 * ElementInternals#setValidity (none when valid) and the message. One rule set
 * for <talos-calendar> and <talos-date-picker>.
 */
export function dateValidity(raw: string | null, r: DateRules): { flags: ValidityStateFlags; message: string } {
  const long = (iso: IsoDate) => longDate(iso, r.locale);
  const min = isIso(r.min) ? r.min : null;
  const max = isIso(r.max) ? r.max : null;
  if (!raw) return r.required ? { flags: { valueMissing: true }, message: "Choose a date." } : { flags: {}, message: "" };
  if (!isIso(raw)) return { flags: { badInput: true }, message: "Enter a date as YYYY-MM-DD." };
  if (min && raw < min) return { flags: { rangeUnderflow: true }, message: `Choose ${long(min)} or later.` };
  if (max && raw > max) return { flags: { rangeOverflow: true }, message: `Choose ${long(max)} or earlier.` };
  if (r.weekdaysOnly && isoWeekday(raw) >= 6) return { flags: { patternMismatch: true }, message: "Choose a weekday." };
  return { flags: {}, message: "" };
}

/** A UTC date formatter; an invalid locale falls back to the runtime default. */
export function dateFormat(locale: string | undefined, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" });
  } catch {
    return new Intl.DateTimeFormat(undefined, { ...opts, timeZone: "UTC" });
  }
}

/** `iso` written out in full, e.g. "Monday 14 December 2026". */
export function longDate(iso: IsoDate, locale: string | undefined): string {
  return dateFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(utcDate(iso));
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000);
}

/** A `start/end` interval (ISO 8601) as its two dates in order; null for anything else. */
export function parseIsoRange(raw: string | null | undefined): [IsoDate, IsoDate] | null {
  const [a, b, extra] = (raw ?? "").split("/").map((s) => s.trim());
  if (extra !== undefined || !isIso(a) || !isIso(b)) return null;
  return a <= b ? [a, b] : [b, a];
}

/** {@link dateValidity} for a `start/end` interval: both ends against the rules. */
export function rangeValidity(raw: string | null, r: DateRules): { flags: ValidityStateFlags; message: string } {
  if (!raw) return r.required ? { flags: { valueMissing: true }, message: "Choose a start and an end date." } : { flags: {}, message: "" };
  const range = parseIsoRange(raw);
  if (!range) return { flags: { badInput: true }, message: "Enter a range as YYYY-MM-DD/YYYY-MM-DD." };
  for (const iso of range) {
    const v = dateValidity(iso, { ...r, required: false });
    if (Object.keys(v.flags).length) return v;
  }
  return { flags: {}, message: "" };
}
