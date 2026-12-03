import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installMedia } from "../../test/dom/media";
import { mediaMatches, prefersReducedMotion, upgradeProps, watchReducedMotion } from "./bands";

const RM = "(prefers-reduced-motion: reduce)";
let media: ReturnType<typeof installMedia>;
beforeEach(() => (media = installMedia()));
afterEach(() => media.restore());

describe("media helpers", () => {
  test("prefersReducedMotion and mediaMatches read the query", () => {
    expect(prefersReducedMotion()).toBe(false);
    media.flip(RM, true);
    expect(prefersReducedMotion()).toBe(true);
    expect(mediaMatches("(hover: none)")).toBe(false);
  });

  test("watchReducedMotion reports changes until unsubscribed", () => {
    const seen: boolean[] = [];
    const off = watchReducedMotion((r) => seen.push(r));
    media.flip(RM, true);
    off();
    media.flip(RM, false);
    expect(seen).toEqual([true]);
    expect(media.listenerCount(RM)).toBe(0);
  });
});

describe("upgradeProps", () => {
  test("an own property set before upgrade reaches the class setter", () => {
    const seen: number[] = [];
    class C {
      set n(v: number) {
        seen.push(v);
      }
      get n() {
        return seen.at(-1) ?? -1;
      }
    }
    const el = Object.create(C.prototype) as C;
    Object.defineProperty(el, "n", { value: 7, writable: true, configurable: true, enumerable: true });
    upgradeProps(el, ["n", "absent"]);
    expect(Object.prototype.hasOwnProperty.call(el, "n")).toBe(false);
    expect(seen).toEqual([7]);
    expect(el.n).toBe(7);
  });
});
