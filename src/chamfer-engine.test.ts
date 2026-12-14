import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The chamfer engine (talos.css) only draws a border + cut on selectors listed
 * in its :where() registry. A component that sets a corner variable
 * (--_tl/--_tr/--_br/--_bl) without being listed renders square and borderless
 * with no error, so the registry is checked against every stylesheet.
 */

const SRC = join(import.meta.dir);
const sheets = readdirSync(SRC)
  .filter((f) => f.endsWith(".css"))
  .map((f) => ({ file: f, css: readFileSync(join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));

// Registry entries that are only ever a base for modifiers (no rule of their own).
const BARE = [".talos-chamfer"];

// Elements that combine an engine class with their own geometry class.
const COMPOSED = [
  ".talos-navbar-pill", // always rendered as .glass-panel.talos-navbar-pill
  ".interactive-panel", // always rendered as .glass-panel.interactive-panel
];

const CORNER_VAR = /--_(tl|tr|br|bl)\s*:/;

function registry(): string[] {
  const core = sheets.find((s) => s.file === "talos.css")!.css;
  const m = core.match(/:where\(([^)]*)\)\s*\{\s*--_edge/);
  if (!m) throw new Error("engine :where() registry not found in talos.css");
  return m[1].split(",").map((c) => c.trim()).filter(Boolean);
}

function cornerSetters(): { file: string; selector: string }[] {
  const out: { file: string; selector: string }[] = [];
  for (const { file, css } of sheets) {
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1].trim().replace(/^@media[^{]*$/, "");
      if (!CORNER_VAR.test(m[2]) || selector.startsWith(":where(")) continue;
      for (const part of selector.split(",")) out.push({ file, selector: part.trim() });
    }
  }
  return out;
}

// `.talos-button--xs:hover` -> `.talos-button--xs` and `.talos-button`;
// `.a .b` -> the subject `.b`; `.x.y` -> `.x`, `.y`
function classesOf(selector: string): string[] {
  const last = selector.split(/\s+/).pop()!;
  return [...last.matchAll(/\.[\w-]+/g)].flatMap((m) => [m[0], m[0].replace(/--[\w-]+$/, "")]);
}

describe("chamfer engine registry", () => {
  const listed = registry();

  test("registry is non-trivial", () => {
    expect(listed.length).toBeGreaterThan(10);
    expect(listed).toContain(".talos-chamfer");
  });

  test("every selector that sets a corner variable is an engine class", () => {
    const orphans = cornerSetters().filter(({ selector }) => {
      const classes = classesOf(selector);
      return !classes.some((c) => listed.includes(c) || COMPOSED.includes(c));
    });
    expect(orphans).toEqual([]);
  });

  test("every registry entry is styled somewhere", () => {
    const all = sheets.map((s) => s.css).join("\n");
    const unused = listed.filter((c) => !BARE.includes(c) && !new RegExp(`\\${c}(?![\\w-])`).test(all.replace(/:where\([^)]*\)/, "")));
    expect(unused).toEqual([]);
  });

  /* Forced colors repaint the border but keep the clip, so every engine class
     needs the square-box override and a Highlight focus outline there. */
  test("forced-colors block squares and outlines exactly the registry", () => {
    const core = sheets.find((s) => s.file === "talos.css")!.css;
    const block = core.match(/@media \(forced-colors: active\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const list = (re: RegExp) => (block.match(re)?.[1] ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    const squared = list(/:where\(([^)]*)\)\s*\{\s*clip-path:\s*none/);
    const outlined = list(/:where\(([^)]*)\):focus-visible/);
    expect(squared).toEqual(listed);
    expect(outlined).toEqual(listed);
  });

  /* The native path (corner-shape: bevel) draws the diagonal with the border
     itself, so it must cover exactly the registry too, and a rule that squares
     an engine element by dropping its clip must drop the bevel radii as well. */
  test("@supports (corner-shape: bevel) block bevels exactly the registry", () => {
    const core = sheets.find((s) => s.file === "talos.css")!.css;
    const block = core.match(/@supports \(corner-shape: bevel\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const m = block.match(/:where\(([^)]*)\)\s*\{([^}]*)\}/);
    expect(m?.[1].split(",").map((c) => c.trim()).filter(Boolean)).toEqual(listed);
    expect(m?.[2]).toContain("corner-shape: bevel");
    expect(m?.[2]).toContain("border-radius: var(--_tl) var(--_tr) var(--_br) var(--_bl)");
    expect(m?.[2]).toMatch(/--_cut-lines:\s*none, none, none, none/);
  });

  test("every rule that unclips an engine element also squares its radii", () => {
    const unsquared = sheets.flatMap(({ file, css }) =>
      [...css.matchAll(/([^{}]+)\{([^{}]*clip-path:\s*none[^{}]*)\}/g)]
        .filter((m) => m[1].split(",").some((sel) => classesOf(sel.trim()).some((c) => listed.includes(c))))
        .filter((m) => !/border-radius:\s*0/.test(m[2]))
        .map((m) => `${file}: ${m[1].trim()}`),
    );
    expect(unsquared).toEqual([]);
  });

  test("a control that removes its own outline gets a Highlight outline in forced colors", () => {
    const core = sheets.find((s) => s.file === "talos.css")!.css;
    const block = core.match(/@media \(forced-colors: active\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    const outlineNone = sheets.flatMap(({ css }) =>
      [...css.matchAll(/([^{}]+)\{[^{}]*outline:\s*(?:none|0)\s*;[^{}]*\}/g)]
        .flatMap((m) => m[1].split(/,(?![^(]*\))/))
        .map((sel) => sel.trim())
        .filter((sel) => sel.endsWith(":focus-visible")),
    );
    const covered = (sel: string) =>
      classesOf(sel).some((c) => listed.includes(c) || COMPOSED.includes(c) || block.includes(`:where(${c}):focus-visible`));
    expect(outlineNone.length).toBeGreaterThan(0);
    expect(outlineNone.filter((sel) => !covered(sel))).toEqual([]);
  });
});
