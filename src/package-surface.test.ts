import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A CSS module in src/ reaches consumers only when package.json ships it (`files`)
 * and maps it (`exports`); a module missing from either installs without error and
 * 404s on import. all.css is the barrel: it imports every module except the
 * quarantined opt-ins (PHILOSOPHY.md) and the Tailwind adapter.
 */

const ROOT = join(import.meta.dir, "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const modules = readdirSync(join(ROOT, "src")).filter((f) => f.endsWith(".css"));
const NOT_IN_BARREL = ["talos-marketing.css", "talos-motion.css", "talos-prose.css", "tailwind.css", "all.css", "tokens.css"];

describe("package surface", () => {
  test("every CSS module is in files and exports", () => {
    const missing = modules.filter((f) => !pkg.files.includes(`src/${f}`) || pkg.exports[`./${f}`] !== `./src/${f}`);
    expect(missing).toEqual([]);
  });

  test("all.css imports every core module; opt-ins, tokens (via talos.css) and the adapter stay out", () => {
    const barrel = readFileSync(join(ROOT, "src/all.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const imported = [...barrel.matchAll(/@import\s+"\.\/([^"]+)"/g)].map((m) => m[1]);
    expect(imported.sort()).toEqual(modules.filter((f) => !NOT_IN_BARREL.includes(f)).sort());
  });

  test("the timeline module is a layered component sheet", () => {
    const css = readFileSync(join(ROOT, "src/talos-timeline.css"), "utf8");
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
    for (const cls of ["__lane", "__head", "__bar--solid", "__bar--outline", "__bar--hatched", "__bar--dotted", "__bar--muted", "__mark--merged", "__mark--opened", "__mark--decision", "__mark--failed", "__edges"]) {
      expect(css).toContain(`.talos-timeline${cls}`);
    }
    expect(css).toContain(".talos-drawer");
  });

  test("the chip module is a layered sheet on tokens, riding the chamfer engine", () => {
    const css = readFileSync(join(ROOT, "src/talos-chip.css"), "utf8");
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
    for (const cls of ["", "__kind", "__title", "__meta", "__dot", "__icon", "--nominal", "--warning", "--critical", "--info", "--muted", "--solid", "--sm"]) {
      expect(css).toContain(`.talos-chip${cls} `);
    }
    expect(css).toContain(".talos-chip-list");
    expect(css).toMatch(/:is\(a, button\)\.talos-chip:focus-visible/);
    expect(css).toContain('.talos-chip[aria-pressed="true"]');
    // tokens only: every hsl() composes a token channel, never literal numbers
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(body.match(/hsl\(\s*[\d.]/g) ?? []).toEqual([]);
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  test("the graph module styles the canvas chrome", () => {
    const css = readFileSync(join(ROOT, "src/talos-graph.css"), "utf8");
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
    for (const cls of ["", "__stage", "__toolbar", "__zoom", "__minimap", "__scrubber", "__time", "__panel", "__panel--start", "__panel-head"]) expect(css).toContain(`.talos-graph${cls} `);
  });

  test("the window module styles the frame, bar, dots, tabs, body and tree", () => {
    const css = readFileSync(join(ROOT, "src/talos-window.css"), "utf8");
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
    for (const cls of ["", "--inset", "--flush", "__bar", "__title", "__actions", "__dots", "__dot", "__dot--nominal", "__dot--warning", "__dot--critical", "__tabs", "__tab", "__body"]) {
      expect(css).toContain(`.talos-window${cls} `);
    }
    for (const cls of ["", "__dir", "__file"]) expect(css).toContain(`.talos-tree${cls}`);
  });

  test("window dots are monochrome unless a band modifier is set", () => {
    const css = readFileSync(join(ROOT, "src/talos-window.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const base = css.match(/\.talos-window__dot\s*\{([^}]*)\}/)![1];
    expect(base).not.toMatch(/--talos-(success|warning|danger|accent)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  test("the terminal module covers every line type, the cursor and wrap", () => {
    const css = readFileSync(join(ROOT, "src/talos-terminal.css"), "utf8");
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
    for (const t of ["cmd", "out", "ok", "warn", "err", "dim", "hl"]) expect(css).toContain(`.talos-terminal__line--${t} `);
    expect(css).toMatch(/\.talos-terminal__line--cmd::before\s*\{[^}]*content:/);
    expect(css).toContain(".talos-terminal--wrap");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.talos-terminal__cursor\s*\{\s*animation: none/);
  });

  test("terminal colours come only from --talos-terminal-* tokens, each mapped onto an existing token", () => {
    const css = readFileSync(join(ROOT, "src/talos-terminal.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // mask-image stops are alpha (#000 = opaque), not paint colours.
    const paint = css.replace(/mask-image:[^;]+;/g, "");
    expect(paint).not.toMatch(/#[0-9a-f]{3,8}\b|hsl\(\d|rgb\(/i);
    const tokens = readFileSync(join(ROOT, "src/tokens.css"), "utf8");
    const used = [...new Set([...css.matchAll(/var\((--talos-terminal-[\w-]+)/g)].map((m) => m[1]))];
    expect(used.length).toBeGreaterThan(8);
    for (const name of used) {
      const value = tokens.match(new RegExp(`^\\s*${name}\\s*:\\s*([^;]+);`, "m"))?.[1];
      expect(value, name).toBeDefined();
      if (name !== "--talos-terminal-glyph") expect(value!, name).toMatch(/^(var\(--talos-|hsl\(var\(--talos-)/);
    }
  });

  test("the canvas module is exported, styled by the graph module, and needs @xyflow/system only as an optional peer", () => {
    expect(pkg.exports["./canvas"]).toEqual({ types: "./dist/canvas/index.d.ts", import: "./dist/canvas/index.js", default: "./dist/canvas/index.js" });
    expect(pkg.peerDependencies["@xyflow/system"]).toBeDefined();
    expect(pkg.peerDependenciesMeta["@xyflow/system"]).toEqual({ optional: true });
    const css = readFileSync(join(ROOT, "src/talos-graph.css"), "utf8");
    for (const cls of ["--canvas", "__world", "__node", "__edge", "__lane", "__lane-head", "__axis", "__tick", "__legend", "__minimap--live"]) expect(css).toContain(`.talos-graph${cls} `);
    // the canvas imports nothing from fleet-ui, and nothing else in src imports @xyflow/system
    const canvas = readdirSync(join(ROOT, "src/canvas")).filter((f) => f.endsWith(".ts"));
    for (const f of canvas) expect(readFileSync(join(ROOT, "src/canvas", f), "utf8")).not.toMatch(/fleet/i);
    const others = readdirSync(join(ROOT, "src/wc"), { recursive: true }).map(String).filter((f) => f.endsWith(".ts")).map((f) => join(ROOT, "src/wc", f)).concat(join(ROOT, "src/ambient.ts"));
    expect(others.filter((f) => readFileSync(f, "utf8").includes("@xyflow"))).toEqual([]);
  });
});

describe("astro wrappers", () => {
  const astroDir = join(ROOT, "src/astro");
  const files = readdirSync(astroDir).filter((f) => f.endsWith(".astro"));
  const src = (f: string) => readFileSync(join(astroDir, f), "utf8");

  test("Props pass through typed element attributes, not an any index signature", () => {
    expect(files.filter((f) => /\[key:\s*string\]:\s*any/.test(src(f)))).toEqual([]);
    const passthrough = files.filter((f) => /\.\.\.rest\b/.test(src(f)));
    expect(passthrough.length).toBeGreaterThan(0);
    expect(passthrough.filter((f) => !/import type \{ HTMLAttributes \} from "astro\/types"/.test(src(f)))).toEqual([]);
  });

  test("Tag renders .talos-flag by default, .talos-badge only as variant=\"badge\"", () => {
    const tag = src("Tag.astro");
    expect(tag).toMatch(/variant = "flag"/);
    expect(tag).toMatch(/variant === "badge" \? "talos-badge" : "talos-flag"/);
  });

  test("GlassPanel as=\"button\" defaults type=\"button\" before the caller's attributes", () => {
    expect(src("GlassPanel.astro")).toMatch(/Element === "button" \? \{ type: "button", \.\.\.rest \}/);
  });
});
