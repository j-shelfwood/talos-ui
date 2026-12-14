import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Source rules for the plain-CSS layer. Every src/*.css file ships verbatim to
 * consumers (no build step), so syntax that only a framework compiler
 * understands is dropped by the browser along with the whole rule.
 */

const SRC = import.meta.dir;
const sheets = readdirSync(SRC).filter((f) => f.endsWith(".css"));
const read = (f: string) => readFileSync(join(SRC, f), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("css hygiene", () => {
  test("navbar disclosure buttons meet the 24px minimum target (WCAG 2.5.8)", () => {
    const css = strip(read("talos-marketing.css"));
    for (const sel of [".talos-navbar-menu-button", ".talos-toc-button"]) {
      const rule = css.match(new RegExp(`\\${sel} \\{([^}]*)\\}`));
      expect(rule?.[1] ?? "").toMatch(/min-height:\s*24px/);
    }
  });

  test("no Astro/CSS-modules scoping syntax in plain CSS", () => {
    const hits = sheets.flatMap((f) =>
      strip(read(f))
        .split("\n")
        .map((line, i) => [f, i + 1, line] as const)
        .filter(([, , line]) => /:global\b|:local\b|is:global/.test(line))
        .map(([f, n, line]) => `${f}:${n} ${line.trim()}`),
    );
    expect(hits).toEqual([]);
  });

  test("each @keyframes name is defined once; talos-pulse lives in talos.css and every user names talos.css as its prerequisite", () => {
    const defs = sheets.flatMap((f) => [...strip(read(f)).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => `${m[1]} ${f}`));
    const names = defs.map((d) => d.split(" ")[0]);
    expect(defs.filter((d) => names.filter((n) => n === d.split(" ")[0]).length > 1)).toEqual([]);
    expect(defs).toContain("talos-pulse talos.css");
    const users = sheets.filter((f) => f !== "talos.css" && /animation:\s*talos-pulse\b/.test(strip(read(f))));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((f) => !read(f).includes("talos.css"))).toEqual([]);
  });
});
