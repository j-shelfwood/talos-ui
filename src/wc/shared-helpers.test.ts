import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every non-test source file under src/, with its text. */
function sources(dir = join(import.meta.dir, "..")): [string, string][] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && e.name !== "test-dom.ts" ? [[p, readFileSync(p, "utf8")] as [string, string]] : [];
  });
}
const hits = (re: RegExp, except: string[] = []) =>
  sources()
    .filter(([p]) => !except.some((x) => p.endsWith(x)))
    .filter(([, s]) => re.test(s))
    .map(([p]) => p.split("/src/")[1]);

describe("shared instrument helpers", () => {
  test("components read numeric attributes through num(), never a private parseFloat", () => {
    expect(hits(/parseFloat\(this\.getAttribute/)).toEqual([]);
  });

  test("ElementInternals is attached in form.ts only (components extend FormControl)", () => {
    expect(hits(/attachInternals\(/, ["src/wc/form.ts"])).toEqual([]);
  });

  test("CSS anchor positioning is written in anchor.ts only (components call placeAnchored)", () => {
    expect(hits(/["'](anchor-name|position-anchor|position-area)["']/, ["src/wc/anchor.ts"])).toEqual([]);
  });

  test("clamp and esc have one copy, in src/util.ts", () => {
    expect(hits(/(const|function) (clamp|esc)\b/, ["src/util.ts"])).toEqual([]);
  });
});
