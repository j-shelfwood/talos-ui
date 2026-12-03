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
});
