import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Source contract for the marketing page sections in talos-marketing.css: one
 * block per section, tokens only, every motion behind the no-preference query,
 * and a forced-colors rule for what the engine's repaint would flatten. The
 * rendering itself is held by test/visual/marketing.ts.
 */

const css = readFileSync(join(import.meta.dir, "talos-marketing.css"), "utf8");
const body = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of the first `@media <query> {` block, braces balanced. */
function mediaBlock(src: string, query: RegExp): string {
  const m = src.match(query);
  if (!m || m.index === undefined) return "";
  let depth = 0;
  const start = src.indexOf("{", m.index);
  for (let i = start; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(start + 1, i);
  }
  return "";
}

const SECTIONS: Record<string, string[]> = {
  section: ["", "__head", "__title", "__lead", "--center"],
  "page-heading": ["", "__crumbs", "__row", "__main", "__title", "__lead", "__actions"],
  cta: ["", "__body", "__title", "__line", "__actions", "--center"],
  features: [""],
  feature: ["", "__icon", "__title", "__line", "--wide"],
  pricing: [""],
  plan: ["", "--featured", "__flag", "__name", "__price", "__amount", "__period", "__line", "__features", "__feature", "__feature--excluded", "__action"],
  testimonials: [""],
  testimonial: ["", "__quote", "__person", "__who", "__name", "__role", "--single"],
  logos: ["", "__list", "__item", "--marquee"],
  articles: [""],
  "article-card": ["", "__media", "__body", "__meta", "__title", "__link", "__excerpt", "__arrow"],
  contact: ["", "__form", "__row", "__actions", "__aside", "__routes", "__route", "__route-icon", "__route-label", "__route-value"],
  signin: ["", "__head", "__title", "__line", "__error", "__form", "__row", "__link", "__submit", "__divider", "__providers", "__provider", "__provider-icon", "__foot"],
  notfound: ["", "__code", "__search"],
  releases: [""],
  release: ["", "__head", "__version", "__anchor", "__date", "__body", "__group", "__kind", "__changes"],
  "preview-card": ["", "__head", "__favicon", "__id", "__title", "__meta", "__line"],
};

describe("marketing sections", () => {
  test("the module stays one layered sheet", () => {
    expect(css.trimStart().startsWith("@layer components.talos {")).toBe(true);
  });

  for (const [block, parts] of Object.entries(SECTIONS)) {
    test(`.talos-${block} ships its elements and modifiers`, () => {
      const missing = parts.filter((p) => !new RegExp(`\\.talos-${block}${p.replace(/[-]/g, "\\-")}[\\s,:{>.\\[)]`).test(body));
      expect(missing).toEqual([]);
    });
  }

  test("tokens only: no literal colour in the sheet", () => {
    expect(body.match(/hsl\(\s*[\d.]/g) ?? []).toEqual([]);
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  test("every transition and animation runs only under prefers-reduced-motion: no-preference", () => {
    const motion = mediaBlock(body, /@media \(prefers-reduced-motion: no-preference\)/);
    expect(motion).toContain("talos-logos-scroll");
    const outside = body.replace(motion, "");
    expect(outside.match(/^\s*(transition|animation)(-[a-z-]+)?\s*:/gm) ?? []).toEqual([]);
  });

  test("the marquee wraps, and its copy hides, under reduced motion", () => {
    const reduce = mediaBlock(body, /@media \(prefers-reduced-motion: reduce\)/);
    expect(reduce).toContain('.talos-logos__list[aria-hidden="true"] { display: none; }');
    expect(reduce).toMatch(/flex-wrap: wrap/);
  });

  test("forced colors keep the highlighted plan heavier than the others", () => {
    const forced = [...body.matchAll(/@media \(forced-colors: active\)/g)].map((m) => mediaBlock(body.slice(m.index), /@media \(forced-colors: active\)/)).join("\n");
    expect(forced).toMatch(/\.talos-plan--featured \{ border-width: 3px !important; \}/);
  });

  test("state a glyph draws has empty alt text, so it is never read twice", () => {
    for (const sel of [".talos-plan__feature::before", ".talos-plan__feature--excluded::before", ".talos-release__anchor::after"]) {
      const rule = body.match(new RegExp(`\\${sel.replace(/::/g, "::")} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(rule).toMatch(/content: "[^"]+" \/ "";/);
    }
  });

  test("each section has an Astro wrapper that renders its block", () => {
    const WRAPPERS: Record<string, string> = {
      "Section.astro": "talos-section",
      "PageHeading.astro": "talos-page-heading",
      "CallToAction.astro": "talos-cta",
      "FeatureGrid.astro": "talos-features",
      "PricingPlans.astro": "talos-pricing",
      "Testimonials.astro": "talos-testimonial",
      "LogoRow.astro": "talos-logos",
      "ArticleGrid.astro": "talos-articles",
      "ContactSection.astro": "talos-contact",
      "SignInForm.astro": "talos-signin",
      "NotFound.astro": "talos-notfound",
      "ReleaseNotes.astro": "talos-releases",
      "PreviewCard.astro": "talos-preview-card",
    };
    for (const [file, block] of Object.entries(WRAPPERS)) {
      const src = readFileSync(join(import.meta.dir, "astro", file), "utf8");
      expect(src).toContain(`"${block}`);
      expect(src).toContain("talos-marketing.css");
      // every class a wrapper writes is one the sheets define
      const used = [...src.replace(/\/\*\*[\s\S]*?\*\//, "").matchAll(/"(talos-[\w-]+)"/g)].map((m) => m[1]);
      const sheets = ["talos.css", "talos-marketing.css", "talos-feedback.css", "talos-forms.css", "talos-data.css", "talos-layout.css"].map((f) => readFileSync(join(import.meta.dir, f), "utf8")).join("\n");
      expect(used.filter((c) => !new RegExp(`\\.${c}[\\s,:{>.\\[)]`).test(sheets))).toEqual([]);
    }
  });

  test("release anchors clear the fixed navbar", () => {
    expect(body).toMatch(/\.talos-release \{[^}]*scroll-margin-top: var\(--talos-nav-h\)/);
  });
});
