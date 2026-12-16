import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildBundle } from "../scripts/bundle/build";

/**
 * The prebuilt bundle served as static files (CDN, Laravel public/vendor): the
 * JS must load with no sibling module to fetch and register every component,
 * and every url() in the CSS must resolve to a file shipped beside it.
 */

const ROOT = join(import.meta.dir, "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const tags = readdirSync(join(ROOT, "src/wc/register")).map((f) => f.replace(/\.ts$/, ""));

let dir = "";
let js = "";
let css = "";

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "talos-bundle-"));
  await buildBundle(dir);
  js = readFileSync(join(dir, "talos-ui.js"), "utf8");
  css = readFileSync(join(dir, "talos-ui.css"), "utf8");
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("prebuilt bundle", () => {
  test("the JS is one file: no chunk or module imports", () => {
    expect(js).not.toContain("chunk-");
    expect(js).not.toMatch(/\bimport\s*[\s{("'*]/);
  });

  test("the Livewire adapter stays out: it changes what a morph does, so it is an explicit import", () => {
    expect(js).not.toContain("morph.updating");
  });

  test("loading the JS alone registers every component", () => {
    const probe = join(dir, "probe.mjs");
    writeFileSync(
      probe,
      `await import(${JSON.stringify(join(dir, "talos-ui.js"))});\n` +
        `console.log(JSON.stringify(${JSON.stringify(tags)}.filter((t) => !customElements.get(t))));\n`,
    );
    const run = Bun.spawnSync(["bun", "--preload", "./test/dom/happydom.ts", probe], { cwd: ROOT });
    expect(run.stderr.toString()).toBe("");
    const defined = [...readFileSync(join(ROOT, "src/wc/index.ts"), "utf8").matchAll(/^\s*define\("(talos-[\w-]+)"/gm)].map((m) => m[1]);
    expect(tags.sort()).toEqual(defined.sort());
    expect(tags.length).toBe(36);
    expect(tags.length).toBeGreaterThanOrEqual(33);
    expect(JSON.parse(run.stdout.toString())).toEqual([]);
  });

  test("loading the JS installs the dialog opener: a data-talos-dialog-open click opens the dialog", () => {
    const probe = join(dir, "probe-dialog.mjs");
    writeFileSync(
      probe,
      `await import(${JSON.stringify(join(dir, "talos-ui.js"))});\n` +
        `document.body.innerHTML = '<button data-talos-dialog-open="d">o</button><dialog id="d"></dialog>';\n` +
        `document.querySelector("button").click();\n` +
        `console.log(JSON.stringify({ open: document.getElementById("d").open, exported: typeof (await import(${JSON.stringify(join(dir, "talos-ui.js"))})).installDialogOpener }));\n`,
    );
    const run = Bun.spawnSync(["bun", "--preload", "./test/dom/happydom.ts", probe], { cwd: ROOT });
    expect(run.stderr.toString()).toBe("");
    expect(JSON.parse(run.stdout.toString())).toEqual({ open: true, exported: "function" });
  });

  test("the CSS inlines every module and each url() resolves to a shipped file", () => {
    expect(css).not.toContain("@import");
    expect(css).toContain(".talos-terminal");
    expect(css).toContain(".talos-dialog");
    expect(css).toContain(".talos-accordion");
    const urls = [...css.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)/g)]
      .map((m) => m[2])
      .filter((u) => !u.startsWith("data:") && !u.startsWith("%23"));
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => !existsSync(resolve(dir, u)))).toEqual([]);
  });

  test("package.json exports both files", () => {
    expect(pkg.exports["./bundle.js"]).toBe("./dist/talos-ui.js");
    expect(pkg.exports["./bundle.css"]).toBe("./dist/talos-ui.css");
    expect(pkg.sideEffects).toContain("./dist/talos-ui.js");
  });
});
