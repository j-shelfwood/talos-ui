import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * tokens.css is the one place raw values live. A grey, a duration or a page
 * stacking level written inline in a module cannot be re-themed or retimed
 * from the token layer, so new ones fail here. Each allowlist entry carries
 * the reason it is not a token.
 */

const SRC = import.meta.dir;
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
const modules = readdirSync(SRC).filter((f) => f.endsWith(".css") && f !== "tokens.css");
const lines = (f: string) =>
  strip(readFileSync(join(SRC, f), "utf8"))
    .split("\n")
    .map((text, i) => ({ at: `${f}:${i + 1}`, text: text.trim() }));
const all = modules.flatMap(lines);

/** Non-zero time literals kept on purpose: `file literal`. */
const TIME_ALLOW: Record<string, string> = {
  "talos.css 4s": "--talos-rate-period default: a data-bound period (telemetry), not chrome motion",
  "talos.css 1.2s": "activity-edge strobe floor: a photosensitivity limit that must not scale with the motion tokens",
  "talos-feedback.css 400ms": "--talos-tooltip-delay default: hover intent, not an animation duration",
  "talos-marketing.css 40s": "--talos-logos-duration default: the logo marquee's reading pace, not chrome motion",
  "talos-terminal.css 1.1s": "cursor blink period: a terminal convention that must not retime with the chrome motion tokens",
};

/** Highest numeric z-index a module may write: single digits order layers inside one
 *  component's own stacking context; the page ladder starts at --talos-z-sticky (100). */
const LOCAL_Z_MAX = 9;

/** Tokens no file in this package reads, kept because consumers do. tailwind.css is not a
 *  reader: it re-exports every family to Tailwind. */
const PUBLIC_ONLY: Record<string, string> = {
  "--talos-radius-lg": "radius scale step; read by monitor",
  "--talos-glass-border": "translucent-surface theme token; read by monitor and the showcase site",
};

describe("token discipline", () => {
  test("no raw hsl(0 0% …) greys outside tokens.css", () => {
    expect(all.filter((l) => /hsl\(\s*0\s+0%/.test(l.text)).map((l) => `${l.at} ${l.text}`)).toEqual([]);
  });

  test("no non-zero ms/s literals outside tokens.css except the allowlist", () => {
    const hits = all.flatMap((l) =>
      [...l.text.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)]
        .filter((m) => Number(m[1]) !== 0 && !TIME_ALLOW[`${l.at.split(":")[0]} ${m[0]}`])
        .map((m) => `${l.at} ${m[0]}  ${l.text}`),
    );
    expect(hits).toEqual([]);
  });

  test(`numeric z-index outside tokens.css stays within one component (<= ${LOCAL_Z_MAX})`, () => {
    const hits = all.filter((l) => {
      const m = l.text.match(/z-index:\s*(-?\d+)\s*;/);
      return m && Math.abs(Number(m[1])) > LOCAL_Z_MAX;
    });
    expect(hits.map((l) => `${l.at} ${l.text}`)).toEqual([]);
    const fallbacks = all.filter((l) => /--talos-[\w-]*z[\w-]*,\s*\d+\)/.test(l.text));
    expect(fallbacks.map((l) => `${l.at} ${l.text}`)).toEqual([]);
  });

  test("buttons and sized form controls share the --talos-control-h-* scale", () => {
    const core = strip(readFileSync(join(SRC, "talos.css"), "utf8"));
    const button = core.match(/\.talos-button \{([^}]*)\}/)![1];
    expect(button).toMatch(/height:\s*var\(--talos-control-h-md\)/);
    expect(core).toMatch(/\.talos-button--sm \{[^}]*height:\s*var\(--talos-control-h-sm\)/);
    expect(core).toMatch(/\.talos-button--lg \{[^}]*height:\s*var\(--talos-control-h-lg\)/);
  });

  test("every token is read somewhere in the package, or is a listed public token", () => {
    const tokens = readFileSync(join(SRC, "tokens.css"), "utf8");
    const root = strip(tokens).match(/:root\s*\{([\s\S]*?)\n\}/)![1];
    const defined = [...root.matchAll(/^\s*(--talos-[\w-]+)\s*:/gm)].map((m) => m[1]);
    const readers = [
      strip(tokens),
      ...modules.filter((f) => f !== "tailwind.css").map((f) => strip(readFileSync(join(SRC, f), "utf8"))),
      ...readdirSync(join(SRC, "wc"), { recursive: true }).filter((f) => String(f).endsWith(".ts")).map((f) => readFileSync(join(SRC, "wc", String(f)), "utf8")),
      ...readdirSync(join(SRC, "astro")).map((f) => readFileSync(join(SRC, "astro", f), "utf8")),
      readFileSync(join(SRC, "ambient.ts"), "utf8"),
    ].join("\n");
    const unread = defined.filter((t) => !new RegExp(`var\\(\\s*${t}\\b`).test(readers) && !PUBLIC_ONLY[t]);
    expect(unread).toEqual([]);
    // a listed token that gains a reader leaves the list
    expect(Object.keys(PUBLIC_ONLY).filter((t) => new RegExp(`var\\(\\s*${t}\\b`).test(readers))).toEqual([]);
  });
});
