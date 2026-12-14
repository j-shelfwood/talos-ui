import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import snapshot from "./tokens-parity.snapshot.json";
import { color, colors, rgbaString, scope } from "./tokens-resolve";

/**
 * The default dark scheme renders the colours it rendered before the neutrals
 * moved onto channels. The snapshot is every colour token of `:root`, resolved
 * from tokens.css at main 1bc308f (all literals then); each token now resolves
 * through var()/calc() and must land on the same rgba. A light or brand block
 * may add selectors, never change these.
 */

const SRC = import.meta.dir;
const css = readFileSync(join(SRC, "tokens.css"), "utf8");

/** Colour tokens that did not exist in the snapshot, with the reason. */
const ADDED: Record<string, string> = {
  "--talos-edge": "read by talos-compass, declared at its fallback value",
  "--talos-surface-raised": "read by talos-orbital, declared at its fallback value",
};

/** Every `:root` token that resolves to one or more hsl() colours, as rgba strings. */
const resolvedColors = (source: string) => {
  const vars = scope(source);
  const out: Record<string, string[]> = {};
  for (const [name, value] of vars) {
    const cs = colors(vars, value);
    if (cs.length) out[name] = cs.map(rgbaString);
  }
  return out;
};

describe("dark scheme parity with the pre-channel literals", () => {
  const now = resolvedColors(css);

  test.each(Object.keys(snapshot))("%s", (name) => {
    expect(now[name]).toEqual((snapshot as Record<string, string[]>)[name]);
  });

  test("no colour token appears outside the snapshot except the listed additions", () => {
    expect(Object.keys(now).filter((n) => !(n in snapshot)).sort()).toEqual(Object.keys(ADDED).sort());
  });

  test("no neutral is written as an hsl() literal any more", () => {
    const literals = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/hsl\(\s*\d[^)]*\)/g) ?? [];
    expect(literals).toEqual([]);
  });

  test.each([
    ["--talos-edge", "wc/talos-compass.ts"],
    ["--talos-surface-raised", "wc/talos-orbital.ts"],
  ])("%s equals the fallback %s paints without it", (name, file) => {
    const src = readFileSync(join(SRC, file), "utf8");
    const fallback = src.match(new RegExp(`var\\(${name},\\s*(hsl\\([^)]*\\))\\)`))?.[1];
    expect(fallback).toBeDefined();
    const vars = scope(css);
    expect(rgbaString(color(vars, vars.get(name)!))).toBe(rgbaString(color(vars, fallback!)));
  });

  test("the snapshot is sensitive: one alpha changed fails it", () => {
    const altered = css.replace("--talos-text-secondary: hsl(var(--talos-foreground-hsl) / 0.62)", "--talos-text-secondary: hsl(var(--talos-foreground-hsl) / 0.6)");
    expect(altered).not.toBe(css);
    expect(resolvedColors(altered)["--talos-text-secondary"]).not.toEqual(snapshot["--talos-text-secondary"]);
  });
});
