import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as wc from "../../src/wc/index";
import { registeredTags, registrationGaps } from "./registration";
import { generate } from "./index";
import { pinCdnVersion } from "./render";

/**
 * The generated manifest must cover every registered element and every
 * observed attribute, and the committed llms.txt and README reference must
 * match what the generator produces from the current source. A component
 * change that adds a tag or attribute fails here until `bun run generate` runs
 * and its output is committed.
 */

const ROOT = join(import.meta.dir, "../..");
const g = generate(ROOT);
const decls = g.cem.modules.flatMap((m) => m.declarations);
const byTag = new Map(decls.map((d) => [d.tagName, d]));

describe("custom-elements.json", () => {
  test("every define()d tag is in the manifest, under its class", () => {
    const tags = registeredTags(ROOT);
    expect(tags.size).toBeGreaterThan(0);
    for (const [tag, cls] of tags) expect(byTag.get(tag)?.name).toBe(cls);
    expect(decls.length).toBe(tags.size);
  });

  test("the barrel and the per-tag entries register the same tags", () => {
    expect(registrationGaps(ROOT)).toEqual([]);
  });

  test("every runtime observedAttribute is a manifest attribute", () => {
    // Runtime instrument: the classes the barrel exports, read through the
    // browser-facing static getter, not the AST the generator walked.
    type ElementClass = CustomElementConstructor & { observedAttributes?: string[] };
    const classes = (Object.values(wc) as unknown[]).filter(
      (v): v is ElementClass => typeof v === "function" && v.prototype instanceof HTMLElement,
    );
    const missing: string[] = [];
    for (const cls of classes) {
      const decl = decls.find((d) => d.name === cls.name);
      if (!decl) {
        missing.push(`${cls.name}: no manifest entry`);
        continue;
      }
      const names = new Set(decl.attributes.map((a) => a.name));
      for (const attr of cls.observedAttributes ?? []) if (!names.has(attr)) missing.push(`<${decl.tagName}> ${attr}`);
    }
    expect(missing).toEqual([]);
  });

  test("every element has a summary and every attribute a type", () => {
    for (const d of decls) {
      expect(d.summary.length).toBeGreaterThan(0);
      for (const a of d.attributes) expect(a.type?.text.length).toBeGreaterThan(0);
    }
  });

  test("attributes parsed as numbers are typed number, with a numeric default", () => {
    const attr = (tag: string, name: string) => byTag.get(tag)?.attributes.find((a) => a.name === name);
    for (const [tag, name] of [["talos-range", "low"], ["talos-range", "setpoint"], ["talos-plane", "eclipse-from"], ["talos-matrix", "warn"], ["talos-compass", "crit"]]) {
      expect(`${tag} ${name} ${attr(tag, name)?.type?.text}`).toBe(`${tag} ${name} number`);
    }
    expect(attr("talos-flow", "curve")?.default).toBe("0");
  });

  test("events dispatched by interactive elements are listed", () => {
    expect(byTag.get("talos-orbital")?.events.map((e) => e.name)).toEqual(["talos:band", "talos:hover", "talos:select"]);
    expect(byTag.get("talos-toggle")?.events.map((e) => e.name)).toEqual(["change", "input", "talos:change"]);
    expect(byTag.get("talos-ticker")?.cssParts.map((p) => p.name)).toContain("row");
  });
});

describe("committed generated text", () => {
  test("llms.txt matches the generator (run `bun run generate`)", () => {
    expect(readFileSync(join(ROOT, "llms.txt"), "utf8")).toBe(g.files["llms.txt"]);
  });

  test("the README component reference and CDN pin match the generator (run `bun run generate`)", () => {
    expect(readFileSync(join(ROOT, "README.md"), "utf8")).toBe(g.files["README.md"]);
  });

  test("CDN URLs pin the current minor", () => {
    const pinned = pinCdnVersion("npm/@j_shelfwood/talos-ui@0.16/dist/a.css unpkg.com/@j_shelfwood/talos-ui@0.9.3/dist/b.js", "@j_shelfwood/talos-ui", "0.19.1");
    expect(pinned).toBe("npm/@j_shelfwood/talos-ui@0.19/dist/a.css unpkg.com/@j_shelfwood/talos-ui@0.19/dist/b.js");
  });
});

describe("package surface for the generated files", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  test("files, exports and customElements ship them", () => {
    for (const f of ["custom-elements.json", "talos-classes.json", "llms.txt"]) {
      expect(pkg.files).toContain(f);
      expect(pkg.exports[`./${f}`]).toBe(`./${f}`);
    }
    expect(pkg.customElements).toBe("custom-elements.json");
    expect(pkg.scripts.build).toContain("scripts/generate-manifest.ts");
  });

  test("sideEffects lists exactly the registering entries: the CDN bundle, the barrel and every src/wc/register/<tag>.ts", () => {
    // An explicit list, not a "./dist/wc/*.js" glob: Bun's bundler deoptimizes
    // the whole package on a wildcard sideEffects entry.
    const tags = readdirSync(join(ROOT, "src/wc/register"))
      .filter((f) => f.endsWith(".ts"))
      .map((f) => f.replace(/\.ts$/, ""))
      .sort();
    expect(tags).toEqual([...registeredTags(ROOT).keys()].sort());
    expect(pkg.sideEffects).toEqual(["*.css", "./dist/talos-ui.js", "./dist/wc/index.js", ...tags.map((t) => `./dist/wc/${t}.js`)]);
  });

  test("every generated dist file is exported", () => {
    const exported = JSON.stringify(pkg.exports);
    for (const file of Object.keys(g.files).filter((f) => f.startsWith("dist/"))) {
      const viaPattern = file.startsWith("dist/jsx/") && pkg.exports["./jsx/*"]?.types === "./dist/jsx/*.d.ts";
      expect(`${file} ${viaPattern || exported.includes(`"./${file}"`)}`).toBe(`${file} true`);
    }
    expect(pkg["web-types"]).toBe("./dist/web-types.json");
    expect(pkg.exports["./package.json"]).toBe("./package.json");
  });
});

describe("JSX typings", () => {
  test("every framework file maps every tag", () => {
    for (const fw of ["react", "preact", "vue", "svelte", "astro"]) {
      const text = g.files[`dist/jsx/${fw}.d.ts`];
      for (const tag of byTag.keys()) expect(`${fw} ${text.includes(`"${tag}": P<"${tag}">;`)}`).toBe(`${fw} true`);
    }
  });
});
