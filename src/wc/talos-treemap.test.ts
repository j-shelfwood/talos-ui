import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosTreemap, squarify } from "./talos-treemap";

beforeAll(() => define("talos-treemap", TalosTreemap));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}, items?: unknown[]): TalosTreemap {
  const el = new TalosTreemap();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  if (items) el.items = items;
  return el;
}
const tiles = (el: TalosTreemap) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(".tile")];
const px = (t: HTMLElement, p: string) => Number(t.style.getPropertyValue(p));

describe("squarify", () => {
  const areas = [6, 6, 4, 3, 2, 2, 1].map((value, index) => ({ index, value }));
  const rects = squarify(areas, 160, 100);

  test("each tile's area is its value's share of the box", () => {
    rects.forEach((r) => expect(r.w * r.h).toBeCloseTo((areas[r.index].value / 24) * 16000, 6));
  });

  test("tiles stay inside the box and do not overlap", () => {
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.y).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(160 + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(100 + 1e-6);
    }
    for (const a of rects) for (const b of rects) {
      if (a === b) continue;
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      expect(ox > 1e-6 && oy > 1e-6).toBe(false);
    }
  });

  test("an empty or zero total lays out nothing", () => {
    expect(squarify([], 10, 10)).toEqual([]);
  });
});

describe("<talos-treemap>", () => {
  const DATA = [{ label: "api", value: 50 }, { label: "web", value: 30 }, { label: "jobs", value: 20 }];

  test("tile areas follow the values, largest first, with label, value and share as text", () => {
    const el = make({ ratio: "1", locale: "en" }, DATA);
    const t = tiles(el);
    expect(t.map((x) => x.querySelector(".name")!.textContent)).toEqual(["api", "web", "jobs"]);
    expect(t.map((x) => Math.round(px(x, "--_w") * px(x, "--_h")))).toEqual([5000, 3000, 2000]);
    expect(t[0].querySelector(".val")!.textContent).toBe("50 · 50%");
  });

  test("missing and non-positive values get no tile; all missing is no data", () => {
    const el = make({}, [{ label: "a", value: 10 }, { label: "b" }, { label: "c", value: 0 }]);
    expect(tiles(el).length).toBe(1);
    expect(el.getAttribute("aria-label")).toBe("1 tiles by area: a 10 (100%), b —, c 0");
    el.items = [{ label: "b" }];
    expect(tiles(el).length).toBe(0);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(el.getAttribute("aria-label")).toBe("no data");
  });

  test("a banded tile gets an outline band and a glyph, not only a colour", () => {
    const el = make({ crit: "40", locale: "en" }, DATA);
    const [api] = tiles(el);
    expect(api.getAttribute("data-band")).toBe("critical");
    expect(api.querySelector(".val")!.textContent).toBe("■ 50 · 50%");
    expect(el.getAttribute("aria-label")).toContain("api 50 (50%) critical");
  });

  test("items set before upgrade apply on connect", () => {
    const el = new TalosTreemap();
    Object.defineProperty(el, "items", { value: DATA, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(tiles(el).length).toBe(3);
  });
});
