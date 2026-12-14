import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brandChannels, brandInk } from "../theme";

/**
 * The Filament theme (src/filament/theme.css) copies two talos blocks it cannot
 * import by selector: the light scheme (applied to `html.fi:not(.dark)`) and the
 * chamfer engine (applied to the `.fi-*` surfaces). These tests keep the copies
 * equal to their sources, compile the theme with Tailwind 4 the way a panel's
 * `viteTheme` does, and run the README's PHP brand helper against theme.ts.
 */

const ROOT = join(import.meta.dir, "../..");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const theme = strip(readFileSync(join(import.meta.dir, "theme.css"), "utf8"));
const read = (f: string) => strip(readFileSync(join(ROOT, "src", f), "utf8"));
const decls = (body: string) =>
  body
    .split(/;(?![^(]*\))/)
    .map((d) => d.replace(/\s+/g, " ").trim())
    .filter(Boolean);
const block = (css: string, selector: RegExp) => {
  const m = css.match(selector);
  if (!m) throw new Error(`block not found: ${selector}`);
  return decls(m[1]);
};

describe("filament theme", () => {
  test("html.fi:not(.dark) carries exactly the tokens.css light scheme", () => {
    const light = block(read("tokens.css"), /\}\s*\[data-talos-scheme="light"\] \{([^}]*)\}/);
    expect(light.length).toBeGreaterThan(20);
    expect(block(theme, /html\.fi:not\(\.dark\) \{([^}]*)\}/)).toEqual(light);
  });

  test("the .fi-* engine rule repeats the talos.css chamfer engine", () => {
    const engine = block(read("talos.css"), /:where\([^)]*\)\s*\{(\s*--_edge[^}]*)\}/);
    const copy = block(theme, /:where\(html\.fi\) :where\([\s\S]*?\)\s*\{(\s*--_edge[^}]*)\}/);
    expect(copy.filter((d) => d !== "box-shadow: none")).toEqual(engine);
  });

  test("every Filament palette ramp is mapped, all eleven shades", () => {
    const shades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
    for (const name of ["primary", "gray", "danger", "warning", "success", "info"]) {
      for (const s of shades) expect(theme).toContain(`--${name}-${s}:`);
    }
  });

  describe("compiled by Tailwind 4", () => {
    let dir = "";
    let css = "";
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), "talos-filament-"));
      writeFileSync(
        join(dir, "input.css"),
        `@import "${join(ROOT, "node_modules/tailwindcss/index.css")}" source(none);\n@import "${join(import.meta.dir, "theme.css")}";\n`,
      );
      const run = Bun.spawnSync([join(ROOT, "node_modules/.bin/tailwindcss"), "-i", join(dir, "input.css"), "-o", join(dir, "out.css")], { cwd: ROOT });
      if (run.exitCode !== 0) throw new Error(run.stderr.toString());
      css = readFileSync(join(dir, "out.css"), "utf8");
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    test("inlines the tokens, the palette and the skin", () => {
      expect(css).toContain("--talos-surface-0");
      expect(css).toMatch(/html\.fi \.fi-body \{[\s\S]*?--primary-600: var\(--_fi-brand\);/);
      expect(css).toContain("@layer utilities.talos");
    });
  });

  const php = Bun.which("php");
  test.skipIf(!php)("the README PHP brand helper agrees with brandInk() and brandChannels()", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const src = readme.match(/<!-- talos-brand-php -->\s*```php\n([\s\S]*?)```/)?.[1];
    expect(src).toBeDefined();
    const brands = ["#4f46e5", "#0d9488", "#f59e0b", "#f47b20", "#0273aa", "#003b73", "#ff5f00", "#3c2415", "#fff", "#000"];
    const script = `${src!.replace(/^<\?php\s*/, "")}\nforeach (${JSON.stringify(brands).replace(/^\[/, "[").replace(/\]$/, "]")} as $hex) { echo json_encode(TalosBrand::from($hex)), "\\n"; }`;
    const run = Bun.spawnSync([php!, "-r", script.replace(/^namespace [^;]+;/m, "")]);
    if (run.exitCode !== 0) throw new Error(run.stderr.toString() || run.stdout.toString());
    const got = run.stdout.toString().trim().split("\n").map((l) => JSON.parse(l));
    expect(got).toEqual(brands.map((hex) => ({ hsl: brandChannels(hex), ink: brandInk(hex) })));
  });
});
