import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { registeredTags } from "./registration";
import { sharedUnions } from "./attribute-docs";
import type { CemAttribute } from "./cem";
import { classIn, comparedLiterals, moduleLiterals } from "./literals";
import { generate } from "./index";

/**
 * The manifest is the schema the docs-site sandbox builds its controls from, so
 * each attribute must say what values it takes. Derived from source: a value
 * the code compares an attribute against (`=== "top"`, a `switch` case,
 * `[…].includes(v)`, a lookup table, a `:host([x="v"])` style) must appear in
 * the attribute's declared type, and a numeric attribute whose name marks it as
 * a size, count, time or threshold knob must carry an `x-talos-range`.
 * Declare both in the element's "Attributes" block: `{"a" | "b"}` and
 * `(range 48..320 step 8)` (docs/specs/0.19-sandbox-gallery.md, section 4).
 */

const ROOT = join(import.meta.dir, "../..");
const decls = generate(ROOT).cem.modules.flatMap((m) => m.declarations);
const byTag = new Map(decls.map((d) => [d.tagName, d]));

/** Numeric attribute names that are a control in the sandbox, not data. */
const KNOBS = [
  "size", "duration", "min", "max", "warn", "crit", "cap", "bins", "total", "slots", "width", "height",
  "sweep", "step", "rows", "cols", "columns", "radius", "stroke-width", "row-height", "gap", "rings",
  "depth", "count", "delay", "digits", "precision", "per-view", "max-zoom", "window", "tracks", "stale-after",
];

/** The string literals a type text admits, and whether it admits any string/number/boolean. */
function admits(a: CemAttribute): { literals: Set<string>; open: boolean; boolean: boolean } {
  const parts = (a.type?.text ?? "string").split("|").map((t) => t.trim());
  const literals = new Set(parts.filter((p) => /^"[^"]*"$/.test(p)).map((p) => p.slice(1, -1)));
  return { literals, open: parts.includes("string"), boolean: parts.includes("boolean") };
}

export function literalGaps(tag: string, cls: string, attributes: CemAttribute[]): string[] {
  const gaps: string[] = [];
  const byName = new Map(attributes.map((a) => [a.name, a]));
  for (const [name, lits] of comparedLiterals(classIn(join(ROOT, "src/wc", `${tag}.ts`), cls))) {
    const a = byName.get(name);
    if (!a) continue; // aria-*, data-* and child attributes the element does not own
    const { literals, open, boolean } = admits(a);
    // `string | "auto"`: an open value with named specials; plain `string` names nothing.
    if (open && literals.size) continue;
    const missing = [...lits].filter((l) => !literals.has(l) && !(boolean && ["true", "false"].includes(l)));
    if (missing.length) gaps.push(`<${tag}> ${name}: type ${a.type?.text} lacks ${missing.map((m) => JSON.stringify(m)).join(", ")}`);
  }
  return gaps;
}

describe("attribute metadata for the sandbox controls", () => {
  test("every attribute has a description", () => {
    const missing = decls.flatMap((d) => d.attributes.filter((a) => !a.description?.trim()).map((a) => `<${d.tagName}> ${a.name}`));
    expect(missing).toEqual([]);
  });

  test("every string literal the source compares an attribute against is in its declared type", () => {
    const gaps: string[] = [];
    for (const [tag, cls] of registeredTags(ROOT)) gaps.push(...literalGaps(tag, cls, byTag.get(tag)!.attributes));
    expect(gaps).toEqual([]);
  });

  test("the shared modules' unions cover what they compare against", () => {
    const gaps: string[] = [];
    for (const mod of ["format", "state"]) {
      const file = join(ROOT, "src/wc", `${mod}.ts`);
      const unions = sharedUnions(file);
      for (const [name, lits] of moduleLiterals(file)) {
        if (name.startsWith("data-")) continue;
        const u = unions.get(name);
        for (const l of lits) if (!u?.includes(JSON.stringify(l))) gaps.push(`${mod}.ts ${name}: ${u ?? "no union"} lacks "${l}"`);
      }
    }
    expect(gaps).toEqual([]);
  });

  test("knob-worthy attributes carry a range, unless documented as a date, time or CSS length", () => {
    // A plain `string` knob counts too: a helper module may parse it (chart.ts num(el, "duration")).
    const notNumeric = /`Y-m-d`|`HH:MM`|CSS length/;
    const missing = decls.flatMap((d) =>
      d.attributes
        .filter((a) => {
          const parts = a.type?.text.split("|").map((t) => t.trim()) ?? [];
          const candidate = parts.includes("number") || (a.type?.text === "string" && !notNumeric.test(a.description ?? ""));
          return candidate && KNOBS.includes(a.name) && !a["x-talos-range"];
        })
        .map((a) => `<${d.tagName}> ${a.name}`),
    );
    expect(missing).toEqual([]);
  });

  test("a shared flag stays a flag where an element documents it in its own block", () => {
    // `static` is read inside motionOff() and `invert` inside bandOf(), not by the element's code.
    const notFlag = decls.flatMap((d) =>
      d.attributes.filter((a) => ["static", "invert"].includes(a.name) && a.type?.text !== "boolean").map((a) => `<${d.tagName}> ${a.name}: ${a.type?.text}`),
    );
    expect(notFlag).toEqual([]);
  });

  test("a threshold bounded by an automatic min/max resolves to the element's data domain, not the catch-all", () => {
    // The site resolves a named bound to that attribute's value, else its numeric default, else its own
    // range bound on the same side. Where min/max default to auto or are unset, that own range is the
    // warn/crit slider, so it must be the element's data domain rather than the generic -1000..1000.
    const resolve = (attrs: CemAttribute[], b: number | string, side: "min" | "max"): number | undefined => {
      if (typeof b === "number") return b;
      const ref = attrs.find((x) => x.name === b);
      const def = Number(ref?.default);
      if (ref?.default !== undefined && Number.isFinite(def)) return def;
      const own = ref?.["x-talos-range"]?.[side];
      return typeof own === "number" ? own : undefined;
    };
    const catchAll = decls.flatMap((d) =>
      d.attributes
        .filter((a) => (a.name === "warn" || a.name === "crit") && a["x-talos-range"])
        .filter((a) => {
          const r = a["x-talos-range"]!;
          return resolve(d.attributes, r.min, "min") === -1000 && resolve(d.attributes, r.max, "max") === 1000;
        })
        .map((a) => `<${d.tagName}> ${a.name}`),
    );
    expect(catchAll).toEqual([]);
  });

  test("a range is well formed: min < max, step > 0, named bounds are attributes, the default inside", () => {
    const bad: string[] = [];
    for (const d of decls) {
      const names = new Set(d.attributes.map((a) => a.name));
      for (const a of d.attributes) {
        const r = a["x-talos-range"];
        if (!r) continue;
        const where = `<${d.tagName}> ${a.name}`;
        if (!(r.step > 0)) bad.push(`${where}: step ${r.step}`);
        for (const b of [r.min, r.max]) {
          const bound = typeof b === "string" ? d.attributes.find((x) => x.name === b) : undefined;
          if (typeof b === "string" && !names.has(b)) bad.push(`${where}: bound "${b}" is not an attribute`);
          // A named bound must resolve: the attribute has a default or a range of its own.
          else if (bound && bound.default === undefined && !bound["x-talos-range"]) bad.push(`${where}: bound "${b}" has no default or range`);
        }
        if (typeof r.min === "number" && typeof r.max === "number" && !(r.min < r.max)) bad.push(`${where}: ${r.min}..${r.max}`);
        const def = a.default !== undefined ? Number(a.default) : NaN;
        if (Number.isFinite(def) && ((typeof r.min === "number" && def < r.min) || (typeof r.max === "number" && def > r.max))) {
          bad.push(`${where}: default ${a.default} outside ${r.min}..${r.max}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
