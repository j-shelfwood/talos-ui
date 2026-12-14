import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The Tailwind v4 adapter compiled by the real Tailwind CLI: every theme key in
 * src/tailwind.css must yield its utility, and every --talos-* it references
 * must exist in tokens.css, so a renamed token or a namespace Tailwind does not
 * read fails here instead of silently generating nothing in a consumer.
 */

const ROOT = join(import.meta.dir, "..");
const adapter = readFileSync(join(ROOT, "src/tailwind.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = readFileSync(join(ROOT, "src/tokens.css"), "utf8");

/** Tailwind theme namespace → the utility prefix that reads it. */
const PREFIX: Record<string, string> = {
  color: "bg",
  text: "text",
  font: "font",
  tracking: "tracking",
  radius: "rounded",
  spacing: "p",
  shadow: "shadow",
  "z-index": "z",
  ease: "ease",
  "transition-duration": "duration",
};

const keys = [...adapter.matchAll(/^\s*--([a-z-]+?)-(talos(?:-[a-z0-9-]+)?):/gm)]
  .filter((m) => !m[0].includes("--line-height"))
  .map((m) => ({ ns: m[1], name: m[2] }));
const classes = keys.map(({ ns, name }) => `${PREFIX[ns]}-${name}`);
const REQUIRED = ["rounded-talos-md", "text-talos-danger", "p-talos-4", "text-talos-sm", "bg-talos-surface-2"];

let dir = "";
let css = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "talos-tw-"));
  writeFileSync(join(dir, "fixture.html"), `<div class="${[...REQUIRED, ...classes].join(" ")}"></div>`);
  writeFileSync(
    join(dir, "input.css"),
    `@import "${join(ROOT, "node_modules/tailwindcss/index.css")}" source(none);\n@import "${join(ROOT, "src/tailwind.css")}";\n@source "./fixture.html";\n`,
  );
  const run = Bun.spawnSync([join(ROOT, "node_modules/.bin/tailwindcss"), "-i", join(dir, "input.css"), "-o", join(dir, "out.css")], {
    cwd: ROOT,
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  css = readFileSync(join(dir, "out.css"), "utf8");
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const rule = (cls: string) => new RegExp(`\\.${cls.replace(/[-]/g, "\\-")}\\s*\\{`);

describe("tailwind v4 adapter", () => {
  test("maps every token family", () => {
    expect(new Set(keys.map((k) => k.ns))).toEqual(new Set(Object.keys(PREFIX)));
  });

  test("the documented utilities compile to a rule", () => {
    for (const cls of REQUIRED) expect(css).toMatch(rule(cls));
    expect(css).toMatch(/\.text-talos-sm\s*\{[^}]*line-height:\s*var\(--tw-leading,\s*1\.5\)/);
  });

  test("every theme key generates its utility", () => {
    const missing = classes.filter((cls) => !rule(cls).test(css));
    expect(missing).toEqual([]);
  });

  test("every referenced --talos-* token exists in tokens.css", () => {
    const refs = [...new Set([...adapter.matchAll(/var\((--talos-[a-z0-9-]+)\)/g)].map((m) => m[1]))];
    const absent = refs.filter((r) => !new RegExp(`^\\s*${r}:`, "m").test(tokens));
    expect(absent).toEqual([]);
  });
});
