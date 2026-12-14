import { describe, expect, test } from "bun:test";
import { color, declared, rgbaString, scope } from "./tokens-resolve";

/**
 * The resolver reads a token per scheme: a second scheme block overrides the
 * channels it names and every role composed from them follows, while `:root`
 * keeps its own values. This is what lets the contrast test run per scheme.
 */

const CSS = `
@layer base.talos {
:root {
  --fg-hsl: 0 0% 100%;
  --lightness: 0%;
  --lift: 1;
  --text: hsl(var(--fg-hsl) / 0.5);
  --surface-2: hsl(0 0% calc(var(--lightness) + 7% * var(--lift)));
}
[data-scheme="light"] { --fg-hsl: 0 0% 0%; --lightness: 100%; --lift: -1; }
}
`;
const at = (scheme: string, name: string) => {
  const vars = scope(CSS, scheme);
  return rgbaString(color(vars, declared(vars, name)));
};

describe("scope-aware token resolution", () => {
  test(":root ignores the scheme block", () => {
    expect(at(":root", "--text")).toBe("rgba(255, 255, 255, 0.5)");
    expect(at(":root", "--surface-2")).toBe("rgba(17.85, 17.85, 17.85, 1)");
  });

  test("a scheme block flips the channels and the composed roles follow", () => {
    expect(at('[data-scheme="light"]', "--text")).toBe("rgba(0, 0, 0, 0.5)");
    expect(at('[data-scheme="light"]', "--surface-2")).toBe("rgba(237.15, 237.15, 237.15, 1)");
  });

  test("a var() with no declaration and no fallback throws", () => {
    expect(() => color(scope(CSS), "hsl(var(--missing))")).toThrow("--missing not declared");
  });
});
