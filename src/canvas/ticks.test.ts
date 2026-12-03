import { describe, expect, test } from "bun:test";
import { clock, dayLabel, dayStamp, duration, localMidnight, ticks, tzOffset } from "./ticks";

const H = 3_600_000, since = Date.UTC(2026, 10, 16, 12), until = since + 24 * H;
const AMS = { tz: "Europe/Amsterdam", locale: "en-GB" };

describe("ticks", () => {
  test("tzOffset and localMidnight follow the zone's time across the DST change", () => {
    expect(tzOffset(Date.UTC(2026, 6, 1), AMS.tz)).toBe(2 * H);
    expect(tzOffset(Date.UTC(2026, 10, 17), AMS.tz)).toBe(H);
    expect(localMidnight(Date.UTC(2026, 10, 17, 15), AMS.tz)).toBe(Date.UTC(2026, 10, 16, 23));
    expect(localMidnight(Date.UTC(2026, 6, 1, 15), AMS.tz)).toBe(Date.UTC(2026, 5, 30, 22));
  });

  test("zoom picks the scale: hour ticks over a day, day ticks over a week, week ticks over months", () => {
    const day = ticks([since, until], 1200 / (24 * H), AMS);
    expect(day.scale).toBe("hour");
    expect(day.step).toBe(3 * H);
    expect(day.ticks.every((t) => (t.t - localMidnight(t.t, AMS.tz)) % (3 * H) === 0)).toBe(true);
    const mid = day.ticks.find((t) => t.major)!;
    expect(mid.t).toBe(Date.UTC(2026, 10, 16, 23));
    expect(mid.label).toBe("Tue 17-11");
    const week = ticks([since, since + 7 * 24 * H], 700 / (7 * 24 * H), AMS);
    expect(week.scale).toBe("day");
    expect(week.ticks.length).toBe(7);
    const months = ticks([since, since + 60 * 24 * H], 1200 / (60 * 24 * H), AMS);
    expect(months.scale).toBe("week");
    for (const t of months.ticks) expect(new Date(t.t + tzOffset(t.t, AMS.tz)).getUTCDay()).toBe(1); // Mondays, local midnight
    expect(months.ticks[0].label).toMatch(/^wk \d\d-\d\d$/);
    expect(ticks([since, since + H], 1200 / H, AMS).scale).toBe("minute");
  });

  test("day ticks stay on local midnight across the DST change", () => {
    const a = Date.UTC(2026, 9, 22), b = Date.UTC(2026, 10, 1);
    for (const t of ticks([a, b], 1200 / (b - a), AMS).ticks) expect(localMidnight(t.t, AMS.tz)).toBe(t.t);
  });

  test("labels: weekday and day-month, 24 h clock, in the named zone", () => {
    const t = Date.UTC(2026, 10, 19, 13, 5); // 14:05 Amsterdam
    expect([dayLabel(t, AMS), clock(t, AMS), dayStamp(t, AMS)]).toEqual(["Thu 19-11", "14:05", "Thu 19-11 14:05"]);
    expect(clock(Date.UTC(2026, 10, 19, 23, 30), AMS)).toBe("00:30");
  });

  test("timezone and locale are options, not Amsterdam and en-GB", () => {
    const t = Date.UTC(2026, 10, 19, 13, 5);
    expect(clock(t, { tz: "America/New_York", locale: "en-GB" })).toBe("08:05");
    expect(clock(t, { tz: "UTC" })).toBe("13:05");
    expect(dayLabel(t, { tz: "UTC", locale: "nl" })).toBe("do 19-11");
    // the hour ticks of a New York day sit on New York's midnights
    const ny = ticks([since, until], 1200 / (24 * H), { tz: "America/New_York", locale: "en-GB" });
    expect(ny.ticks.find((x) => x.major)!.t).toBe(Date.UTC(2026, 10, 17, 5));
    expect(ny.ticks.find((x) => x.major)!.label).toBe("Tue 17-11");
  });

  test("sub-hour ticks sit on local time in a :45 zone, with a major tick at local midnight", () => {
    const a = Date.UTC(2026, 10, 19, 15), b = a + 6 * H; // Kathmandu is UTC+5:45
    const k = ticks([a, b], 1200 / (6 * H), { tz: "Asia/Kathmandu", locale: "en-GB" });
    expect(k.step).toBe(30 * 60_000);
    for (const t of k.ticks.filter((x) => !x.major)) expect(t.label).toMatch(/:(00|30)$/);
    expect(k.ticks.find((x) => x.major)?.label).toBe("Fri 20-11");
  });

  test("minPx sets the least tick spacing", () => {
    expect(ticks([since, until], 1200 / (24 * H), { ...AMS, minPx: 300 }).step).toBe(6 * H);
  });

  test("duration grammar", () => {
    expect([45_000, 14 * 60_000, 74 * 60_000, 2 * H, 84 * H, 96 * H].map(duration)).toEqual(["45s", "14m", "1h 14m", "2h", "3d 12h", "4d"]);
  });
});
