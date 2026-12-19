import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cutCss, cutShapeCss } from "./chamfer";

const sources = readdirSync(import.meta.dir)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "chamfer.ts")
  .map((f) => [f, readFileSync(join(import.meta.dir, f), "utf8")] as const);

describe("chamfer", () => {
  test("a diagonal points at the corner it serves, so its band is on the side the clip keeps", () => {
    const at = { tl: ["top left", "0 0"], tr: ["top right", "100% 0"], br: ["bottom right", "100% 100%"], bl: ["bottom left", "0 100%"] } as const;
    for (const [corner, [toward, position]] of Object.entries(at)) {
      const css = cutCss(corner as keyof typeof at);
      expect(css).toContain(`linear-gradient(to ${toward},`);
      expect(css).toContain(`background-position: ${position};`);
    }
  });

  test("the silhouette cuts the named corners and leaves the rest square", () => {
    const css = cutShapeCss("tr");
    expect(css).toContain("polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, 0 100%)");
    expect(css).toContain("border-radius: 0 var(--_cut) 0 0;");
  });

  test("no component writes a cut or a diagonal of its own", () => {
    const own = sources.filter(([, src]) => /clip-path:\s*polygon\([^;]*--_cut|linear-gradient\(to (top|bottom) (left|right)/.test(src));
    expect(own.map(([f]) => f)).toEqual([]);
  });

  test("a bordered box is never cut by a bare clip-path polygon", () => {
    const bare = sources.flatMap(([f, src]) =>
      [...src.matchAll(/\{([^{}]*)\}/g)].filter((m) => /clip-path:\s*polygon/.test(m[1]) && /border:\s*1px/.test(m[1])).map(() => f),
    );
    expect(bare).toEqual([]);
  });
});
