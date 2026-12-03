import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Text contrast computed from the shipped tokens. Greys are `hsl(0 0% L% / a)`
 * on a surface ladder that is also `hsl(0 0% L%)`, so compositing is a scalar
 * blend per channel and the WCAG ratio follows exactly.
 */

const SRC = import.meta.dir;
const tokens = readFileSync(join(SRC, "tokens.css"), "utf8");
const forms = readFileSync(join(SRC, "talos-forms.css"), "utf8");

/** grey token → [lightness 0..1, alpha 0..1] */
const grey = (name: string): [number, number] => {
  const m = tokens.match(new RegExp(`${name}:\\s*hsl\\(0 0% ([0-9.]+)%(?: / ([0-9.]+))?\\)`));
  if (!m) throw new Error(`${name} is not a grey hsl() token`);
  return [Number(m[1]) / 100, m[2] === undefined ? 1 : Number(m[2])];
};
const over = (top: [number, number], under: number) => top[0] * top[1] + under * (1 - top[1]);
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const ratio = (a: number, b: number) => {
  const [hi, lo] = [lin(a), lin(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("contrast", () => {
  test("input placeholder is a text token and clears 4.5:1 on every surface step", () => {
    const rule = forms.match(/\.talos-textarea::placeholder\s*\{([^}]*)\}/)?.[1] ?? "";
    const token = rule.match(/color:\s*var\((--talos-text-[a-z]+)\)/)?.[1];
    expect(token).toBeDefined();
    const fillAlpha = Number(forms.match(/--_fill-rest:\s*hsl\(var\(--talos-foreground-hsl\) \/ ([0-9.]+)\)/)?.[1]);
    for (const s of [0, 1, 2, 3, 4]) {
      const surface = grey(`--talos-surface-${s}`)[0];
      const field = over([1, fillAlpha], surface);
      const r = ratio(over(grey(token!), field), field);
      expect({ surface: s, ok: r >= 4.5, r: +r.toFixed(2) }).toMatchObject({ surface: s, ok: true });
    }
  });
});
