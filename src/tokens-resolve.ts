/**
 * Resolves the custom properties of tokens.css the way a browser would for one
 * scheme, so tests can measure colours without a browser. A scheme is a
 * selector: its value of a token is the `:root` declaration overridden by any
 * rule whose selector list contains the scheme selector, in source order.
 * `var()` (with fallback) and `calc()` are substituted; `hsl()` resolves to sRGB.
 * Test-only: not part of the package entries or files.
 */

export type Rgba = [number, number, number, number];
export type Scope = Map<string, string>;

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every innermost `selector { body }` rule, selectors split on commas. */
const rules = (css: string) =>
  [...strip(css).matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(",").map((s) => s.trim()),
    body: m[2],
  }));

/**
 * The custom properties an element matching `selectors` sees: `:root`, then the
 * rules naming each selector in turn (list them in cascade order, e.g. a scheme,
 * then `[data-talos-brand]`, then the brand-ink compound).
 */
export function scope(css: string, selectors: string | string[] = ":root"): Scope {
  const vars: Scope = new Map();
  for (const pass of new Set([":root", ...[selectors].flat()])) {
    for (const r of rules(css)) {
      if (!r.selectors.includes(pass)) continue;
      for (const d of r.body.split(";")) {
        const m = d.match(/^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/);
        if (m) vars.set(m[1], m[2].replace(/\s+/g, " "));
      }
    }
  }
  return vars;
}

/** The declared value of `name`, or a throw when the scheme does not declare it. */
export function declared(vars: Scope, name: string): string {
  const v = vars.get(name);
  if (v === undefined) throw new Error(`${name} not declared`);
  return v;
}

/** Index just past the `)` that closes the `(` at `open`. */
const closing = (s: string, open: number) => {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i + 1;
  }
  throw new Error(`unbalanced parentheses: ${s}`);
};

/** `value` with every `var()` substituted from `vars` (fallback when undeclared). */
export function substitute(vars: Scope, value: string, depth = 0): string {
  if (depth > 32) throw new Error(`var() cycle in ${value}`);
  const at = value.indexOf("var(");
  if (at < 0) return value;
  const end = closing(value, at + 3);
  const inner = value.slice(at + 4, end - 1);
  const comma = inner.indexOf(",");
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
  const fallback = comma < 0 ? undefined : inner.slice(comma + 1).trim();
  const own = vars.get(name);
  if (own === undefined && fallback === undefined) throw new Error(`${name} not declared`);
  const sub = substitute(vars, own ?? fallback!, depth + 1);
  return substitute(vars, value.slice(0, at) + sub + value.slice(end), depth + 1);
}

/** `value` with every `calc()` reduced to a number (a `%` operand stays `%`). */
const calc = (value: string): string => {
  const at = value.indexOf("calc(");
  if (at < 0) return value;
  const end = closing(value, at + 4);
  const expr = value.slice(at + 5, end - 1);
  const pct = expr.includes("%");
  const math = expr.replace(/%/g, "");
  if (!/^[\d.\s+\-*/()]+$/.test(math)) throw new Error(`calc() is not arithmetic: ${expr}`);
  const n = Number(new Function(`return (${math});`)());
  return calc(value.slice(0, at) + `${+n.toFixed(6)}${pct ? "%" : ""}` + value.slice(end));
};

/** `H S% L%` plus alpha to sRGB 0..1. */
export const hsl = (h: number, s: number, l: number, a = 1): Rgba => {
  const k = (n: number) => (n + h / 30) % 12;
  const c = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => l / 100 - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4), a];
};

const parseHsl = (body: string): Rgba => {
  const m = body.match(/^\s*(-?[0-9.]+)\s+([0-9.]+)%\s+([0-9.]+)%\s*(?:\/\s*([0-9.]+)\s*)?$/);
  if (!m) throw new Error(`unparsed hsl(${body})`);
  return hsl(Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4]));
};

/** The bodies of every `hsl()` in `v`, each with its `calc()` reduced. */
const hslBodies = (v: string) => {
  const out: string[] = [];
  for (let at = v.indexOf("hsl("); at >= 0; at = v.indexOf("hsl(", at + 1)) {
    out.push(calc(v.slice(at + 4, closing(v, at + 3) - 1)));
  }
  return out;
};

/** Every `hsl()` colour in `value` (a colour, or a shadow list), resolved. */
export function colors(vars: Scope, value: string): Rgba[] {
  return hslBodies(substitute(vars, value)).map(parseHsl);
}

type Oklch = [number, number, number | null, number];

/** sRGB 0..1 to OKLCH (hue `null` when achromatic: powerless in CSS Color 4). */
export function toOklch([r, g, b, a]: Rgba): Oklch {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, Bb);
  return [L, C, C < 1e-4 ? null : ((Math.atan2(Bb, A) * 180) / Math.PI + 360) % 360, a];
}

/** OKLCH to sRGB 0..1, clipped to the gamut. */
export function fromOklch([L, C, H, a]: Oklch): Rgba {
  const h = ((H ?? 0) * Math.PI) / 180;
  const [A, B] = [C * Math.cos(h), C * Math.sin(h)];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const enc = (c: number) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  return [
    enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    a,
  ];
}

/** Split `s` on top-level commas. */
const args = (s: string) => {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) {
      out.push(s.slice(from, i).trim());
      from = i + 1;
    }
  }
  return [...out, s.slice(from).trim()];
};

/** `color-mix(in oklch, A p%, B q%)` per CSS Color 5: shorter hue, premultiplied alpha. */
const mixOklch = (body: string): Rgba => {
  const [space, ...stops] = args(body);
  if (space !== "in oklch" || stops.length !== 2) throw new Error(`unsupported color-mix(${body})`);
  const parts = stops.map((stop) => {
    const m = stop.match(/^([\s\S]+?)(?:\s+([0-9.]+)%)?$/)!;
    return { c: toOklch(parseColor(m[1])), p: m[2] === undefined ? undefined : Number(m[2]) / 100 };
  });
  const [p1, p2] = [parts[0].p ?? 1 - (parts[1].p ?? 0.5), parts[1].p ?? 1 - (parts[0].p ?? 0.5)];
  const sum = p1 + p2;
  const [w1, w2] = [p1 / sum, p2 / sum];
  const [a, b] = parts.map((x) => x.c);
  const alpha = a[3] * w1 + b[3] * w2;
  const pre = (i: 0 | 1) => (alpha ? (a[i] * a[3] * w1 + b[i] * b[3] * w2) / alpha : 0);
  let hue: number | null = a[2] ?? b[2];
  if (a[2] !== null && b[2] !== null) {
    let d = b[2] - a[2];
    if (d > 180) d -= 360;
    else if (d < -180) d += 360;
    hue = (a[2] + d * w2 + 360) % 360;
  }
  return fromOklch([pre(0), pre(1), hue, alpha * Math.min(1, sum)]);
};

const NAMED: Record<string, Rgba> = { white: [1, 1, 1, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };

/** One substituted colour: `hsl()`, `color-mix(in oklch, ...)` or a named colour. */
const parseColor = (raw: string): Rgba => {
  const v = raw.trim();
  if (v in NAMED) return NAMED[v];
  const fn = v.match(/^(hsl|color-mix)\(/)?.[1];
  if (!fn || closing(v, fn.length) !== v.length) throw new Error(`not a single colour: ${v}`);
  const body = v.slice(fn.length + 1, -1);
  return fn === "hsl" ? parseHsl(calc(body)) : mixOklch(body);
};

/** The single colour `value` resolves to; throws when it is not exactly one colour. */
export function color(vars: Scope, value: string): Rgba {
  return parseColor(substitute(vars, value));
}

/** A colour as `rgba(r, g, b, a)` with 0-255 channels at 3 decimals: the parity form. */
export const rgbaString = ([r, g, b, a]: Rgba) =>
  `rgba(${[r, g, b].map((c) => +(c * 255).toFixed(3)).join(", ")}, ${+a.toFixed(3)})`;
