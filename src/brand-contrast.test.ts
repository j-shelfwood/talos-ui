import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND_INK, brandChannels, brandInk, contrast, hexToRgb, type BrandInk } from "./theme";
import { color, fromOklch, type Rgba, scope } from "./tokens-resolve";

/**
 * Brand theming over the brands client apps ship today. Each brand is applied
 * the way a consumer applies it: `--talos-brand-hsl` from brandChannels(hex)
 * and `data-talos-brand-ink` from brandInk(hex). Text on a brand fill (rest and
 * hover) clears AA 4.5:1, the brand edge clears the non-text 3:1 on surface-0,
 * primary text clears 4.5:1 on the brand-subtle surface, the accent clears
 * 4.5:1 on surface-0..4 (so it serves as text and as a UI mark), and no band
 * moves.
 */

const css = readFileSync(join(import.meta.dir, "tokens.css"), "utf8");
const hex = (c: Rgba) => "#" + c.slice(0, 3).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");

/** Filament's Color:: constants are OKLCH; a hex brand is their sRGB value. */
const filament = (l: number, c: number, h: number) => hex(fromOklch([l, c, h, 1]));

/** Client brands (spec 0.17 §2) and the ink the rule picks for each. */
const BRANDS: [string, string, BrandInk][] = [
  ["Filament Indigo 500 (useveyra.ai)", filament(0.585, 0.233, 277.117), "light"],
  ["Filament Indigo 600", filament(0.511, 0.262, 276.966), "light"],
  ["Filament Teal 600", filament(0.6, 0.118, 184.704), "dark"],
  ["Filament Amber 500 (more-apartments)", filament(0.769, 0.188, 70.08), "dark"],
  ["stayci #f47b20", "#f47b20", "dark"],
  ["stayci #0273aa", "#0273aa", "light"],
  ["aiwo #003b73", "#003b73", "light"],
  ["more-apartments #ff5f00", "#ff5f00", "dark"],
  ["more-apartments #3c2415", "#3c2415", "light"],
];

/** Scheme name → the selectors its root element matches before the brand. */
const SCHEMES: Record<string, string[]> = { dark: [], light: ['[data-talos-scheme="light"]'] };

const INK_SELECTOR = '[data-talos-brand][data-talos-brand-ink="light"]';

/** The tokens an element with this scheme and brand sees. */
const branded = (scheme: string, brandHex: string) => {
  const ink = brandInk(brandHex);
  const vars = scope(css, [...SCHEMES[scheme], "[data-talos-brand]", ...(ink === "light" ? [INK_SELECTOR] : [])]);
  vars.set("--talos-brand-hsl", brandChannels(brandHex));
  const token = (name: string) => color(vars, vars.get(name)!);
  return { vars, token };
};

const SURFACES = [0, 1, 2, 3, 4].map((i) => `--talos-surface-${i}`);

const rgb = (c: Rgba) => c.slice(0, 3) as [number, number, number];
const ratio = (a: Rgba, b: Rgba) => contrast(rgb(a), rgb(b));

describe.each(Object.keys(SCHEMES))("%s scheme", (scheme) => {
  describe.each(BRANDS)("%s %s", (_name, brandHex, expectedInk) => {
    const { vars, token } = branded(scheme, brandHex);

    test(`brandInk picks ${expectedInk}`, () => {
      expect(brandInk(brandHex)).toBe(expectedInk);
    });

    test("text on the brand fill clears 4.5:1 at rest and on hover", () => {
      const ink = token("--talos-text-on-brand");
      expect(ratio(ink, token("--talos-brand"))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, token("--talos-brand-hover"))).toBeGreaterThanOrEqual(4.5);
    });

    test("the brand edge clears 3:1 on surface-0", () => {
      expect(ratio(token("--talos-brand-edge"), token("--talos-surface-0"))).toBeGreaterThanOrEqual(3);
    });

    test("primary text clears 4.5:1 on the brand-subtle surface", () => {
      const bg = token("--talos-brand-subtle");
      const fg = token("--talos-text-primary");
      const over = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1) as Rgba;
      expect(ratio(over, bg)).toBeGreaterThanOrEqual(4.5);
    });

    test("the accent clears 4.5:1 on surface-0..4, and the on-accent ink 4.5:1 on it", () => {
      const accent = token("--talos-accent");
      const low = SURFACES.map((s) => `${s} ${ratio(accent, token(s)).toFixed(2)}`).filter((r) => Number(r.split(" ")[1]) < 4.5);
      expect(low).toEqual([]);
      expect(ratio(token("--talos-text-on-accent"), accent)).toBeGreaterThanOrEqual(4.5);
    });

    test("bands keep their :root hue", () => {
      const root = scope(css, SCHEMES[scheme]);
      for (const band of ["success", "warning", "danger", "info"]) expect(vars.get(`--talos-${band}-hsl`)).toBe(root.get(`--talos-${band}-hsl`));
    });
  });
});

describe("brand slots 2 and 3", () => {
  test("fall back to the brand, and take their own channel when set", () => {
    const { vars, token } = branded("dark", "#f47b20");
    expect(token("--talos-brand-2")).toEqual(token("--talos-brand"));
    vars.set("--talos-brand-3-hsl", brandChannels("#57ac26"));
    expect(hex(token("--talos-brand-3"))).toBe("#57ac26");
  });
});

describe("theme.ts helpers", () => {
  test("brandChannels round-trips through hsl() to the same hex", () => {
    for (const [, brandHex] of BRANDS) expect(hex(branded("dark", brandHex).token("--talos-brand"))).toBe(brandHex);
  });

  test("the ink rule clears 4.5:1 on every brand colour (sRGB grid, step 15)", () => {
    const worst: string[] = [];
    for (let r = 0; r <= 255; r += 15)
      for (let g = 0; g <= 255; g += 15)
        for (let b = 0; b <= 255; b += 15) {
          const h = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
          if (contrast(BRAND_INK[brandInk(h)], hexToRgb(h)) < 4.5) worst.push(h);
        }
    expect(worst).toEqual([]);
  });

  test("the inks match the channels tokens.css paints", () => {
    const dark = scope(css, "[data-talos-brand]");
    const light = scope(css, ["[data-talos-brand]", INK_SELECTOR]);
    expect(rgb(color(dark, dark.get("--talos-text-on-brand")!))).toEqual(BRAND_INK.dark);
    expect(rgb(color(light, light.get("--talos-text-on-brand")!))).toEqual(BRAND_INK.light);
  });

  test.each(Object.keys(SCHEMES))("%s scheme: the accent clears 4.5:1 on surface-0..4 for every brand colour (sRGB grid, step 15)", (scheme) => {
    const worst: string[] = [];
    for (let r = 0; r <= 255; r += 15)
      for (let g = 0; g <= 255; g += 15)
        for (let b = 0; b <= 255; b += 15) {
          const h = "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
          const { token } = branded(scheme, h);
          const accent = token("--talos-accent");
          const low = Math.min(...SURFACES.map((s) => ratio(accent, token(s))));
          if (low < 4.5) worst.push(`${h} ${low.toFixed(2)}`);
        }
    expect(worst).toEqual([]);
  });

  test("short hex expands; anything else throws", () => {
    expect(hexToRgb("#fff")).toEqual([1, 1, 1]);
    expect(() => brandInk("orange")).toThrow();
  });
});
