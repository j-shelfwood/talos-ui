import { afterEach, describe, expect, test } from "bun:test";
import {
  addDays,
  addMonths,
  addYears,
  clampIso,
  dateOrder,
  dateValidity,
  daysInMonth,
  firstDayOfWeek,
  isIso,
  isoWeekday,
  parseDateText,
  todayIso,
} from "./date";

describe("Y-m-d arithmetic", () => {
  test("validates real dates only", () => {
    expect(isIso("2024-02-29")).toBe(true);
    expect(isIso("2023-02-29")).toBe(false);
    expect(isIso("1900-02-29")).toBe(false);
    expect(isIso("2000-02-29")).toBe(true);
    expect(isIso("2026-13-01")).toBe(false);
    expect(isIso("2026-1-01")).toBe(false);
    expect(isIso("")).toBe(false);
    expect(isIso(null)).toBe(false);
  });

  test("month lengths, leap years included", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => daysInMonth(2026, m))).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2400, 2)).toBe(29);
  });

  test("days cross month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2023-02-28", 1)).toBe("2023-03-01");
    expect(addDays("2026-03-28", 7)).toBe("2026-04-04");
  });

  test("months and years land on the last day when the day is missing", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYears("2024-02-29", -4)).toBe("2020-02-29");
  });

  test("weekday numbering is 1 = Monday ... 7 = Sunday", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-19")).toBe(6);
    expect(isoWeekday("2026-12-20")).toBe(7);
  });

  test("clamps to the bounds and ignores invalid ones", () => {
    expect(clampIso("2026-01-01", "2026-02-01", null)).toBe("2026-02-01");
    expect(clampIso("2026-03-01", null, "2026-02-01")).toBe("2026-02-01");
    expect(clampIso("2026-03-01", "garbage", "")).toBe("2026-03-01");
  });

  test("today is the local calendar date", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("locale", () => {
  const LocaleProto = Intl.Locale.prototype as unknown as Record<string, unknown>;
  const saved = Object.getOwnPropertyDescriptor(LocaleProto, "getWeekInfo");
  const savedGetter = Object.getOwnPropertyDescriptor(LocaleProto, "weekInfo");
  afterEach(() => {
    if (saved) Object.defineProperty(LocaleProto, "getWeekInfo", saved);
    if (savedGetter) Object.defineProperty(LocaleProto, "weekInfo", savedGetter);
  });

  test("first day of the week from Intl week info", () => {
    expect(firstDayOfWeek("nl-NL")).toBe(1);
    expect(firstDayOfWeek("en-US")).toBe(7);
  });

  test("without week info: Sunday for US, Monday elsewhere", () => {
    Object.defineProperty(LocaleProto, "getWeekInfo", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(LocaleProto, "weekInfo", { get: () => undefined, configurable: true });
    expect(firstDayOfWeek("en-US")).toBe(7);
    expect(firstDayOfWeek("en")).toBe(7);
    expect(firstDayOfWeek("en-GB")).toBe(1);
    expect(firstDayOfWeek("nl")).toBe(1);
    expect(firstDayOfWeek("not a locale!")).toBe(1);
  });

  test("short-format order", () => {
    expect(dateOrder("nl-NL")).toEqual(["d", "m", "y"]);
    expect(dateOrder("en-US")).toEqual(["m", "d", "y"]);
  });

  test("typed text: ISO or the locale's short form with a four-digit year", () => {
    expect(parseDateText(" 2026-12-04 ", "nl")).toBe("2026-12-04");
    expect(parseDateText("4-12-2026", "nl")).toBe("2026-12-04");
    expect(parseDateText("04.12.2026", "de")).toBe("2026-12-04");
    expect(parseDateText("12/4/2026", "en-US")).toBe("2026-12-04");
    expect(parseDateText("29-02-2023", "nl")).toBeNull();
    expect(parseDateText("4-12-26", "nl")).toBeNull();
    expect(parseDateText("tomorrow", "nl")).toBeNull();
    expect(parseDateText("2026-12", "nl")).toBeNull();
  });
});

describe("dateValidity", () => {
  const rules = { min: "2026-12-01", max: "2026-12-31", weekdaysOnly: true, required: true, locale: "en-GB" };
  test.each([
    [null, "valueMissing"],
    ["14-12-2026", "badInput"],
    ["2026-11-30", "rangeUnderflow"],
    ["2027-01-01", "rangeOverflow"],
    ["2026-12-19", "patternMismatch"],
  ])("%s → %s", (raw, flag) => {
    const v = dateValidity(raw, rules);
    expect(Object.keys(v.flags)).toEqual([flag]);
    expect(v.message.length).toBeGreaterThan(0);
  });
  test("a valid weekday in range has no flags", () => {
    expect(dateValidity("2026-12-14", rules)).toEqual({ flags: {}, message: "" });
    expect(dateValidity(null, { ...rules, required: false })).toEqual({ flags: {}, message: "" });
  });
  test("the range message names the bound in full", () => {
    expect(dateValidity("2026-11-30", rules).message).toMatch(/^Choose Tuesday,? 1 December 2026 or later\.$/);
  });
});
