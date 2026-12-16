import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { MAX_SERIES, TalosRibbon, type RibbonSeries } from "./talos-ribbon";

beforeAll(() => define("talos-ribbon", TalosRibbon));
afterEach(() => {
  document.body.innerHTML = "";
});

const CATS = ["Q1", "Q2"];
const SERIES: RibbonSeries[] = [
  { label: "alpha", values: [50, 10] },
  { label: "beta", values: [30, 40] },
  { label: "gamma", values: [20, 30] },
];

function make(attrs: Record<string, string> = {}, cats = CATS, series = SERIES): TalosRibbon {
  const el = new TalosRibbon();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  el.categories = cats;
  el.series = series;
  return el;
}
const segs = (el: TalosRibbon) => [...el.shadowRoot!.querySelectorAll<SVGRectElement>("rect.seg")];
const ribbons = (el: TalosRibbon) => [...el.shadowRoot!.querySelectorAll<SVGPathElement>("path.ribbon")];
const totals = (el: TalosRibbon) => [...el.shadowRoot!.querySelectorAll("[part~='total']")].map((t) => t.textContent);

describe("<talos-ribbon> ranking and total", () => {
  test("each column stacks largest on top; the rank changes between columns", () => {
    const el = make();
    const q = (c: number) => segs(el).filter((s) => Number(s.getAttribute("x")) < 80 === (c === 0));
    const order = (c: number) => q(c).sort((a, b) => Number(a.getAttribute("y")) - Number(b.getAttribute("y"))).map((s) => s.dataset.series);
    expect(order(0)).toEqual(["0", "1", "2"]);
    expect(order(1)).toEqual(["1", "2", "0"]);
    expect(q(1).find((s) => s.dataset.series === "0")!.dataset.rank).toBe("3");
  });

  test("column height is the total and each column states it", () => {
    const el = make({ locale: "en" });
    const height = (c: number) => segs(el).filter((s) => Number(s.getAttribute("x")) < 80 === (c === 0))
      .reduce((a, s) => a + Number(s.getAttribute("height")) + 0.6, 0);
    expect(height(0)).toBeCloseTo(80, 1);
    expect(height(1)).toBeCloseTo(64, 1);
    expect(totals(el)).toEqual(["Q1100", "Q280"]);
    expect(el.getAttribute("aria-label")).toBe("Q1 total 100: 1 alpha 50, 2 beta 30, 3 gamma 20; Q2 total 80: 1 beta 40, 2 gamma 30, 3 alpha 10");
  });

  test("one ribbon per series per adjacent pair, in the series' own fill", () => {
    const el = make();
    expect(ribbons(el).length).toBe(3);
    expect(new Set(ribbons(el).map((r) => r.getAttribute("fill"))).size).toBe(3);
    const alpha = ribbons(el).find((r) => r.dataset.series === "0")!;
    expect(alpha.getAttribute("fill")).toBe(segs(el).find((s) => s.dataset.series === "0")!.getAttribute("fill"));
  });
});

describe("<talos-ribbon> no data", () => {
  test("a missing value has no segment or ribbon, and its column total is —", () => {
    const el = make({ locale: "en" }, CATS, [{ label: "alpha", values: [50, null] }, { label: "beta", values: [30, 40] }]);
    expect(segs(el).length).toBe(3);
    expect(ribbons(el).map((r) => r.dataset.series)).toEqual(["1"]);
    expect(totals(el)).toEqual(["Q180", "Q2—"]);
    expect(el.getAttribute("aria-label")).toContain("Q2 total —: 1 beta 40, alpha —");
  });

  test("no values at all is no data", () => {
    const el = make({}, CATS, [{ label: "a", values: [] }]);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(el.getAttribute("aria-label")).toBe("no data");
  });

  test("series are clamped to MAX_SERIES", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ label: `s${i}`, values: [1] }));
    const el = make({}, ["only"], many);
    expect(segs(el).length).toBe(MAX_SERIES);
  });
});

describe("<talos-ribbon> property API", () => {
  test("categories and series set before upgrade apply on connect", () => {
    const el = new TalosRibbon();
    Object.defineProperty(el, "categories", { value: CATS, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(el, "series", { value: SERIES, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(segs(el).length).toBe(6);
  });

  test("segments are reused across renders so they can tween", () => {
    const el = make();
    const first = segs(el)[0];
    el.series = SERIES.map((s) => ({ ...s, values: [Number(s.values[0]) + 1, s.values[1]] }));
    expect(segs(el)[0]).toBe(first);
  });
});
