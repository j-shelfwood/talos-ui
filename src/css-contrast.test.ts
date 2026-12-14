import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Contrast computed from the shipped tokens on every step of the surface
 * ladder (surface-0..4). Text clears WCAG AA 4.5:1 (1.4.3); an edge that is
 * the only boundary of a control clears 3:1 (1.4.11). Translucent colours are
 * composited over the surface before the ratio is taken.
 */

const SRC = import.meta.dir;
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = strip(readFileSync(join(SRC, "tokens.css"), "utf8"));
const forms = strip(readFileSync(join(SRC, "talos-forms.css"), "utf8"));

type Rgba = [number, number, number, number];

/** `H S% L%` (+ optional alpha) to sRGB 0..1. */
const hsl = (h: number, s: number, l: number, a = 1): Rgba => {
  const k = (n: number) => (n + h / 30) % 12;
  const c = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => l / 100 - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4), a];
};
const channels = (raw: string, alpha = 1): Rgba => {
  const m = raw.match(/^\s*([0-9.]+)\s+([0-9.]+)%\s+([0-9.]+)%\s*$/);
  if (!m) throw new Error(`not an HSL channel triple: ${raw}`);
  return hsl(Number(m[1]), Number(m[2]), Number(m[3]), alpha);
};
const decl = (css: string, name: string) => {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`${name} not declared`);
  return m[1].trim();
};
/** Resolve a colour token: `hsl(H S% L% / a)` or `hsl(var(--x-hsl) / a)`. */
const color = (value: string): Rgba => {
  const viaVar = value.match(/^hsl\(var\((--[\w-]+)\)(?:\s*\/\s*([0-9.]+))?\)$/);
  if (viaVar) return channels(decl(tokens, viaVar[1]), viaVar[2] === undefined ? 1 : Number(viaVar[2]));
  const lit = value.match(/^hsl\(([^/)]+?)(?:\s*\/\s*([0-9.]+))?\)$/);
  if (lit) return channels(lit[1], lit[2] === undefined ? 1 : Number(lit[2]));
  throw new Error(`unparsed colour ${value}`);
};
const token = (name: string) => color(decl(tokens, name));
const over = (top: Rgba, under: Rgba): Rgba =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba;
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: Rgba) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES = [0, 1, 2, 3, 4];
/** Every surface where `fg` (composited) falls below `min`, as `surface-N r`. */
const failures = (fg: Rgba, min: number) =>
  SURFACES.flatMap((s) => {
    const bg = token(`--talos-surface-${s}`);
    const r = ratio(over(fg, bg), bg);
    return r >= min ? [] : [`surface-${s} ${r.toFixed(2)}`];
  });

const TEXT_TOKENS = [
  "--talos-text-primary",
  "--talos-text-secondary",
  "--talos-text-tertiary",
  "--talos-foreground",
  "--talos-muted-foreground",
  "--talos-success",
  "--talos-warning",
  "--talos-danger",
  "--talos-info",
];

describe("text contrast (AA 4.5:1 on surface-0..4)", () => {
  test.each(TEXT_TOKENS)("%s", (name) => {
    expect(failures(token(name), 4.5)).toEqual([]);
  });

  /* A module whose text is drawn only in the tokens above, on a fill from the
     surface ladder, is covered by the table: these two hold no colour of their own. */
  test.each(["talos-dialog.css", "talos-accordion.css"])("%s text is AA-checked tokens on a ladder surface", (file) => {
    const css = strip(readFileSync(join(SRC, file), "utf8")).replace(/@media \(forced-colors: active\)[\s\S]*?\}\s*\}/, "");
    const colors = [...css.matchAll(/(?<![\w-])color:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(colors.length).toBeGreaterThan(0);
    expect(colors.filter((c) => !TEXT_TOKENS.some((t) => c === `var(${t})`))).toEqual([]);
    const fills = [...css.matchAll(/--_fill:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(fills.filter((f) => !/^var\(--talos-surface-[0-4]\)$/.test(f))).toEqual([]);
  });

  test(".talos-label colour", () => {
    const rule = forms.match(/\.talos-label\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(failures(color(decl(rule, "color")), 4.5)).toEqual([]);
  });

  test("input placeholder is a text token and clears 4.5:1 inside the field fill", () => {
    const rule = forms.match(/\.talos-textarea::placeholder\s*\{([^}]*)\}/)?.[1] ?? "";
    const name = rule.match(/color:\s*var\((--talos-text-[a-z]+)\)/)?.[1];
    expect(name).toBeDefined();
    const fill = color(forms.match(/--_fill-rest:\s*(hsl\([^;]+\));/)![1]);
    const bad = SURFACES.flatMap((s) => {
      const field = over(fill, token(`--talos-surface-${s}`));
      const r = ratio(over(token(name!), field), field);
      return r >= 4.5 ? [] : [`surface-${s} ${r.toFixed(2)}`];
    });
    expect(bad).toEqual([]);
  });
});

describe("control boundaries (non-text 3:1 on surface-0..4)", () => {
  test("--talos-edge-default, the resting edge of a control", () => {
    expect(failures(token("--talos-edge-default"), 3)).toEqual([]);
  });

  test("checkbox/radio edge and its invalid edge", () => {
    const base = forms.match(/\.talos-checkbox,\s*\.talos-radio\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(base).toContain("var(--talos-edge-strong)");
    expect(failures(token("--talos-edge-strong"), 3)).toEqual([]);
    const invalid = forms.match(/\.talos-radio:is\(\[aria-invalid="true"\], :user-invalid\)\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(failures(color(decl(invalid, "border-color")), 3)).toEqual([]);
  });
});

describe("non-colour cues (WCAG 1.4.1)", () => {
  test("an invalid checkbox/radio changes the border shape, not only its colour", () => {
    const invalid = forms.match(/\.talos-radio:is\(\[aria-invalid="true"\], :user-invalid\)\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(decl(invalid, "border-style")).toBe("dashed");
  });
});
