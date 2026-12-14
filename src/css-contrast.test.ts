import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { color as resolve, declared, type Rgba, type Scope, scope } from "./tokens-resolve";

/**
 * Contrast computed from the shipped tokens on every step of the surface
 * ladder (surface-0..4), in every scheme. Text clears WCAG AA 4.5:1 (1.4.3);
 * an edge that is the only boundary of a control, the focus ring and the
 * accent clear 3:1 (1.4.11). Translucent colours are composited over the
 * surface before the ratio is taken. A scheme is the selector whose tokens
 * resolve over `:root`'s.
 */

const SRC = import.meta.dir;
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const tokensCss = readFileSync(join(SRC, "tokens.css"), "utf8");
const forms = strip(readFileSync(join(SRC, "talos-forms.css"), "utf8"));

const SCHEMES = { dark: ":root", light: '[data-talos-scheme="light"]' } as const;

/** A declaration inside one rule body of a module (talos-forms.css). */
const decl = (css: string, name: string) => {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`${name} not declared`);
  return m[1].trim();
};
const over = (top: Rgba, under: Rgba): Rgba =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba;
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: Rgba) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const SURFACES = [0, 1, 2, 3, 4];
/** Every surface of `vars` where `fg` (composited) falls below `min`, as `surface-N r`. */
const failuresIn = (vars: Scope, fg: Rgba, min: number) =>
  SURFACES.flatMap((s) => {
    const bg = resolve(vars, declared(vars, `--talos-surface-${s}`));
    const r = ratio(over(fg, bg), bg);
    return r >= min ? [] : [`surface-${s} ${r.toFixed(2)}`];
  });

const BANDS = ["--talos-success", "--talos-warning", "--talos-danger", "--talos-info"];
const TEXT_TOKENS = [
  "--talos-text-primary",
  "--talos-text-secondary",
  "--talos-text-tertiary",
  "--talos-foreground",
  "--talos-muted-foreground",
  ...BANDS,
];

describe.each(Object.entries(SCHEMES))("%s scheme", (_scheme, selector) => {
  const vars = scope(tokensCss, selector);
  /** Resolve a colour value against the scheme's tokens. */
  const color = (value: string): Rgba => resolve(vars, value);
  const token = (name: string) => color(declared(vars, name));
  const failures = (fg: Rgba, min: number) => failuresIn(vars, fg, min);

  describe("text contrast (AA 4.5:1 on surface-0..4)", () => {
    test.each(TEXT_TOKENS)("%s", (name) => {
      expect(failures(token(name), 4.5)).toEqual([]);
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

    test("--talos-text-on-accent clears 4.5:1 on the accent", () => {
      expect(ratio(token("--talos-text-on-accent"), token("--talos-accent"))).toBeGreaterThanOrEqual(4.5);
    });
  });

  describe("control boundaries (non-text 3:1 on surface-0..4)", () => {
    test("--talos-edge-default, the resting edge of a control", () => {
      expect(failures(token("--talos-edge-default"), 3)).toEqual([]);
    });

    test("--talos-focus-ring", () => {
      expect(failures(token("--talos-focus-ring"), 3)).toEqual([]);
    });

    test("--talos-accent as a UI colour", () => {
      expect(failures(token("--talos-accent"), 3)).toEqual([]);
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
});

/* A module whose text is drawn only in the tokens above, on a fill from the
   surface ladder, is covered by the table in every scheme: these hold no colour of their own. */
test.each(["talos-dialog.css", "talos-accordion.css"])("%s text is AA-checked tokens on a ladder surface", (file) => {
  const css = strip(readFileSync(join(SRC, file), "utf8"));
  const colors = [...css.matchAll(/(?<![\w-])color:\s*([^;]+);/g)].map((m) => m[1].trim());
  expect(colors.length).toBeGreaterThan(0);
  expect(colors.filter((c) => !TEXT_TOKENS.some((t) => c === `var(${t})`))).toEqual([]);
  const fills = [...css.matchAll(/--_fill:\s*([^;]+);/g)].map((m) => m[1].trim());
  expect(fills.filter((f) => !/^var\(--talos-surface-[0-4]\)$/.test(f))).toEqual([]);
});

describe("the light scheme needs its own values", () => {
  test("the dark band values fail AA on the light ladder", () => {
    const dark = scope(tokensCss);
    const light = scope(tokensCss, SCHEMES.light);
    for (const name of BANDS) {
      expect(failuresIn(light, resolve(dark, declared(dark, name)), 4.5)).not.toEqual([]);
    }
  });

  test("every CSS module's :root colour derivation is redeclared on the scheme element", () => {
    const unscoped = readdirSync(SRC)
      .filter((f) => f.endsWith(".css"))
      .flatMap((f) =>
        [...strip(readFileSync(join(SRC, f), "utf8")).matchAll(/([^{};]+)\{([^{}]*)\}/g)]
          .filter(([, sel, body]) => sel.split(",").some((s) => s.trim() === ":root") && /--talos-[\w-]+:[^;]*var\(--talos-/.test(body) && /hsl\(|var\(--talos-(surface|text|success|warning|danger|info)/.test(body))
          .filter(([, sel]) => !sel.includes('[data-talos-scheme="light"]'))
          .map(([, sel]) => `${f}: ${sel.trim()}`),
      );
    expect(unscoped).toEqual([]);
  });

  test("the roles resolve on a scheme element, not only on :root", () => {
    const rule = strip(tokensCss).match(/:root,\s*\[data-talos-scheme="light"\]\s*\{([^}]*)\}/)?.[1] ?? "";
    for (const name of [...TEXT_TOKENS, "--talos-surface-0", "--talos-edge-default", "--talos-text-on-accent"]) {
      expect(rule).toContain(`${name}:`);
    }
  });
});
