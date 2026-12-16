import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Source contracts for the scroll reveal, the section title and the text link (the browser run is test/visual/page.ts). */
const read = (f: string) => readFileSync(join(import.meta.dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("scroll reveal and section title (talos-motion.css)", () => {
  const css = read("talos-motion.css");
  test("reveal is a scroll-driven view() animation behind @supports, using translate, never transform", () => {
    const block = css.match(/@supports \(animation-timeline: view\(\)\) \{([\s\S]*?)\n\}/)![1];
    expect(block).toMatch(/\.talos-reveal \{\s*animation: talos-reveal linear both;\s*animation-timeline: view\(\);/);
    expect(block).toMatch(/\.talos-section-title \{\s*view-timeline: --talos-section-title block;/);
    expect(block).toMatch(/\.talos-section-title::after \{\s*animation: talos-rule-draw linear both;\s*animation-timeline: --talos-section-title;/);
    const keyframes = css.match(/@keyframes talos-reveal \{([\s\S]*?)\n\}/)![1];
    expect(keyframes).toContain("translate: 0 1.25rem");
    expect(keyframes).not.toContain("transform");
    expect(keyframes).toContain("opacity: 0.01");
  });

  test("reduced motion drops the reveal and the rule draw", () => {
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)![1];
    for (const sel of [".talos-reveal", ".talos-section-title", ".talos-section-title::after"]) expect(reduced).toContain(sel);
  });

  test("the section title's rule exists without the motion layer (talos-layout.css)", () => {
    expect(read("talos-layout.css")).toMatch(/\.talos-section-title::after \{[^}]*block-size: 1px;/);
  });
});

describe("text link (talos-nav.css)", () => {
  const css = read("talos-nav.css");
  test("underlined, with hover, focus-visible ring, visited and external cues", () => {
    expect(css).toMatch(/\.talos-link \{[^}]*text-decoration-line: underline;/);
    expect(css).toMatch(/\.talos-link:hover \{[^}]*text-decoration-thickness: 2px;/);
    expect(css).toMatch(/\.talos-link:focus-visible \{[^}]*outline: var\(--talos-focus-ring-width\) solid var\(--talos-focus-ring\);/);
    expect(css).toMatch(/\.talos-link:visited \{ color: var\(--talos-text-secondary\); \}/);
    expect(css).toContain('.talos-link:is([target="_blank"], [rel~="external"], .talos-link--external)::after');
  });
});
