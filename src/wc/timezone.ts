/**
 * IANA time-zone arithmetic for `<talos-world-clock>`: the offset a zone is
 * ahead of UTC at an instant (read from Intl, so daylight saving follows the
 * runtime's tz data), the city name in a zone id, and the "UTC+5:30" label.
 */

const MIN = 60_000;

const partsCache = new Map<string, Intl.DateTimeFormat | null>();

/** The formatter that reads wall-clock fields in `zone`; null for an unknown zone. */
function fieldsOf(zone: string): Intl.DateTimeFormat | null {
  if (!partsCache.has(zone)) {
    try {
      partsCache.set(zone, new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
      }));
    } catch {
      partsCache.set(zone, null);
    }
  }
  return partsCache.get(zone)!;
}

/** Minutes `zone` is ahead of UTC at instant `t`; null for an unknown zone. */
export function zoneOffset(zone: string, t: number): number | null {
  const f = fieldsOf(zone);
  if (!f) return null;
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(t)) if (part.type !== "literal") p[part.type] = Number(part.value);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(t / MIN) * MIN) / MIN);
}

/** The city part of an IANA zone: "America/New_York" → "New York". */
export function cityOf(zone: string): string {
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

/** "UTC+5:30" style offset label; `digits` writes the numbers (the element's locale). */
export function offsetLabel(minutes: number, digits: (n: number, pad?: number) => string = (n, pad = 1) => String(n).padStart(pad, "0")): string {
  const sign = minutes < 0 ? "−" : "+";
  const a = Math.abs(minutes);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `UTC${sign}${digits(h)}${m ? `:${digits(m, 2)}` : ""}`;
}
