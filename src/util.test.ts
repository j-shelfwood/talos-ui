import { describe, expect, test } from "bun:test";
import { clamp, esc } from "./util";

describe("clamp", () => {
  test.each([
    [5, 0, 10, 5],
    [-1, 0, 10, 0],
    [11, 0, 10, 10],
    [5, 10, 0, 10],
    [NaN, 2, 10, 2],
    [Infinity, 2, 10, 2],
  ])("clamp(%p, %p, %p) = %p", (v, lo, hi, want) => {
    expect(clamp(v, lo, hi)).toBe(want);
  });
});

describe("esc", () => {
  test("escapes the five HTML-significant characters", () => {
    expect(esc(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
  });
});
