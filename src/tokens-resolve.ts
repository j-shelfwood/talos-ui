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

/** The custom properties `scheme` sees: `:root`, then the rules that name `scheme`. */
export function scope(css: string, scheme = ":root"): Scope {
  const vars: Scope = new Map();
  for (const pass of new Set([":root", scheme])) {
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

/** The single colour `value` resolves to; throws when it is not exactly one `hsl()`. */
export function color(vars: Scope, value: string): Rgba {
  const v = substitute(vars, value).trim();
  if (!/^hsl\(/.test(v) || closing(v, 3) !== v.length) throw new Error(`not a single hsl() colour: ${value} → ${v}`);
  return parseHsl(hslBodies(v)[0]);
}

/** A colour as `rgba(r, g, b, a)` with 0-255 channels at 3 decimals: the parity form. */
export const rgbaString = ([r, g, b, a]: Rgba) =>
  `rgba(${[r, g, b].map((c) => +(c * 255).toFixed(3)).join(", ")}, ${+a.toFixed(3)})`;
