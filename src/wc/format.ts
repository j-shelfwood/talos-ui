/**
 * Number formatting for every instrument's text: one helper over a cached
 * `Intl.NumberFormat`, so the readout, the aria label and every caption of the
 * library agree on decimals, grouping, locale and unit style.
 *
 * Attributes read from the element (each optional):
 *   format     number | compact | percent | bytes | duration | currency
 *              (default number). `percent` takes a ratio (0.42 → 42%), as Intl
 *              does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration`
 *              takes seconds and prints the two largest units ("1h 4m", "12s").
 *   precision  fraction digits; the component passes its own default
 *   currency   ISO 4217 code when format=currency                (default EUR)
 *   locale     BCP 47 tag; else the nearest `lang` up the tree (crossing shadow
 *              roots), else navigator.language
 *   unit       appended by {@link formatValue} only; components that render the
 *              unit in their own `part="unit"` call {@link formatNumber}
 *
 * `coord()` is the one fixed-decimal call for geometry (SVG coordinates, CSS
 * percentages): those strings are machine input, never locale text.
 */

export type NumberFormat = "number" | "compact" | "percent" | "bytes" | "duration" | "currency";

/** The attributes {@link formatNumber} reads; every formatting instrument observes them. */
export const FORMAT_ATTRS = ["format", "precision", "currency", "locale"] as const;

/** The text for "no data": a missing or non-finite value. */
export const NO_DATA = "—";

const FORMATS: ReadonlySet<string> = new Set(["number", "compact", "percent", "bytes", "duration", "currency"]);
const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];
const MAX_FRACTION = 20;

/** Per-component defaults; element attributes override them. */
export interface FormatDefaults {
  /** Fraction digits for format=number when the element has no `precision`. Unset: Intl's default. */
  precision?: number;
  /** Thousands grouping (default: Intl `min2`, so 2026 stays 2026 and 12345 groups). */
  grouping?: boolean;
  /** Zero-pad the integer part to this many digits. */
  minDigits?: number;
}

const cache = new Map<string, Intl.NumberFormat>();

function formatter(locale: string | undefined, opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale ?? ""}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, opts);
    } catch {
      // An invalid locale or currency code falls back to the runtime default
      // locale, then to a plain number, rather than throwing out of a render.
      try {
        f = new Intl.NumberFormat(undefined, opts);
      } catch {
        f = new Intl.NumberFormat(undefined, { maximumFractionDigits: opts.maximumFractionDigits });
      }
    }
    cache.set(key, f);
  }
  return f;
}

/** The locale for an element: `locale`, else the nearest `lang`, else the browser's. */
export function localeOf(el: Element): string | undefined {
  const own = el.getAttribute("locale");
  if (own) return own;
  let node: Node | null = el;
  while (node) {
    const lang = (node as Element).getAttribute?.("lang");
    if (lang) return lang;
    node = node.parentNode ?? (node as ShadowRoot).host ?? null;
  }
  return typeof navigator !== "undefined" && navigator.language ? navigator.language : undefined;
}

/** The element's `format`, defaulting to `number` for absent or unknown values. */
export function formatOf(el: Element): NumberFormat {
  const raw = (el.getAttribute("format") ?? "").trim().toLowerCase();
  return (FORMATS.has(raw) ? raw : "number") as NumberFormat;
}

function precisionOf(el: Element, fallback: number | undefined): number | undefined {
  const p = parseFloat(el.getAttribute("precision") ?? "");
  const v = Number.isFinite(p) ? p : fallback;
  return v === undefined ? undefined : Math.max(0, Math.min(MAX_FRACTION, Math.round(v)));
}

function digits(p: number | undefined): Intl.NumberFormatOptions {
  return p === undefined ? {} : { minimumFractionDigits: p, maximumFractionDigits: p };
}

/**
 * The number as display text, without the `unit` attribute. Non-finite input
 * reads {@link NO_DATA}, never a fabricated 0.
 */
export function formatNumber(el: Element, n: number, defaults: FormatDefaults = {}): string {
  if (!Number.isFinite(n)) return NO_DATA;
  const locale = localeOf(el);
  const fmt = formatOf(el);
  // A component's default precision is for plain numbers; the other formats
  // have their own defaults (cents, KiB to one decimal) unless `precision` is set.
  const prec = precisionOf(el, fmt === "number" ? defaults.precision : undefined);
  // "min2" (ES2023) is missing from this TypeScript lib's option type.
  const grouping = (defaults.grouping === undefined ? "min2" : defaults.grouping) as boolean;
  const base: Intl.NumberFormatOptions = { useGrouping: grouping };
  if (defaults.minDigits) base.minimumIntegerDigits = Math.max(1, Math.min(21, defaults.minDigits));

  switch (fmt) {
    case "compact":
      return formatter(locale, {
        ...base,
        notation: "compact",
        ...(prec === undefined ? { maximumFractionDigits: 1 } : digits(prec)),
      }).format(n);
    case "percent":
      return formatter(locale, { ...base, style: "percent", ...digits(prec) }).format(n);
    case "currency": {
      const currency = (el.getAttribute("currency") ?? "EUR").trim().toUpperCase() || "EUR";
      return formatter(locale, { ...base, style: "currency", currency, ...digits(prec) }).format(n);
    }
    case "bytes":
      return formatBytes(locale, n, prec, base);
    case "duration":
      return formatDuration(locale, n, prec);
    default:
      return formatter(locale, { ...base, ...digits(prec) }).format(n);
  }
}

/** {@link formatNumber} plus the `unit` attribute, space separated: the form for aria text. */
export function formatValue(el: Element, n: number, defaults: FormatDefaults = {}): string {
  const text = formatNumber(el, n, defaults);
  const unit = el.getAttribute("unit");
  return unit && text !== NO_DATA ? `${text} ${unit}` : text;
}

/**
 * A share of a whole (0.42 → "42%") in the element's locale, independent of
 * its `format`: a chart in euros still states each part's share as a percent.
 * Whole percents unless `digits` says otherwise; non-finite reads {@link NO_DATA}.
 */
export function formatShare(el: Element, fraction: number, digits = 0): string {
  if (!Number.isFinite(fraction)) return NO_DATA;
  return formatter(localeOf(el), { style: "percent", ...upTo(digits) }).format(fraction);
}

/** At most `d` fraction digits. */
function upTo(d: number): Intl.NumberFormatOptions {
  const p = Math.max(0, Math.min(MAX_FRACTION, Math.round(d)));
  return { minimumFractionDigits: 0, maximumFractionDigits: p };
}

function formatBytes(
  locale: string | undefined,
  n: number,
  prec: number | undefined,
  base: Intl.NumberFormatOptions,
): string {
  const abs = Math.abs(n);
  let exp = abs < 1 ? 0 : Math.min(BYTE_UNITS.length - 1, Math.floor(Math.log(abs) / Math.log(1024)));
  let p = prec ?? (exp === 0 ? 0 : 1);
  // A value that rounds up to 1024 of its unit moves to the next unit (1.0 MiB, not 1024.0 KiB).
  if (exp < BYTE_UNITS.length - 1 && roundTo(abs / 1024 ** exp, p) >= 1024) {
    exp++;
    p = prec ?? 1;
  }
  const scaled = n / 1024 ** exp;
  return `${formatter(locale, { ...base, ...digits(p) }).format(scaled)} ${BYTE_UNITS[exp]}`;
}

function roundTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

const DURATION_UNITS: Array<[string, number]> = [["d", 86400], ["h", 3600], ["m", 60], ["s", 1]];

function formatDuration(locale: string | undefined, seconds: number, prec: number | undefined): string {
  const sign = seconds < 0 ? "-" : "";
  const abs = Math.abs(seconds);
  if (roundTo(abs, prec ?? 0) < 60) return `${sign}${formatter(locale, digits(prec ?? 0)).format(abs)}s`;
  const int = formatter(locale, { maximumFractionDigits: 0 });
  let rest = Math.round(abs);
  const parts: string[] = [];
  for (const [suffix, size] of DURATION_UNITS) {
    const q = Math.floor(rest / size);
    rest -= q * size;
    if (parts.length === 0 && q === 0) continue;
    if (q > 0) parts.push(`${int.format(q)}${suffix}`);
    if (parts.length === 2 || (parts.length === 1 && q === 0)) break;
  }
  return sign + parts.join(" ");
}

/**
 * A number in the element's locale with explicit Intl options, ignoring its
 * `format`/`precision`/`currency`: for secondary text whose kind is fixed by the
 * component, such as a chart's x-axis ticks or a period-over-period percentage.
 * Non-finite input reads {@link NO_DATA}.
 */
export function formatPlain(el: Element, n: number, opts: Intl.NumberFormatOptions = {}): string {
  if (!Number.isFinite(n)) return NO_DATA;
  return formatter(localeOf(el), { useGrouping: "min2" as unknown as boolean, ...opts }).format(n);
}

/** Fixed-decimal geometry for SVG coordinates and CSS lengths (not display text). */
export function coord(n: number, decimals = 2): string {
  return n.toFixed(decimals);
}
