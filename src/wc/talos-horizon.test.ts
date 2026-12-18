import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-horizon";
import { fold, type TalosHorizon } from "./talos-horizon";
import type { ChartSeriesInput } from "./chart-series";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", series?: ChartSeriesInput[]): TalosHorizon {
  document.body.innerHTML = `<talos-horizon ${attrs}></talos-horizon>`;
  const el = document.body.firstElementChild as TalosHorizon;
  if (series) el.series = series;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: HTMLElement, k: string) => $(el, ".plot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("fold", () => {
  test("cuts a reading into slices of one step; a gap stays a gap", () => {
    const pts = [{ x: 0, y: 25 }, { x: 1, y: null }, { x: 2, y: -5 }];
    expect(fold(pts, 0, 10, 1).map((p) => p.y)).toEqual([10, null, 0]);
    expect(fold(pts, 2, 10, 1).map((p) => p.y)).toEqual([5, null, 0]);
    expect(fold(pts, 0, 10, -1).map((p) => p.y)).toEqual([0, null, 5]);
  });
});

describe("<talos-horizon> folded rows", () => {
  const ROWS: ChartSeriesInput[] = [
    { id: "a", label: "Alpha", values: [10, 30, 60, 90] },
    { id: "b", label: "Beta", values: [-30, null, 20, 5] },
  ];

  test("one row per series; folds add ink layers up to `bands`, on one shared scale", () => {
    const el = mount(`bands="3" unit="%"`, ROWS);
    expect($$(el, ".row").length).toBe(2);
    expect($$(el, ".row[data-id='a'] .fold.pos").map((p) => p.getAttribute("fill-opacity"))).toEqual(["0.33", "0.67", "1.00"]);
    expect($(el, "[part~='scale']").textContent).toBe("3 folds of 30 %, full ink 90 %");
  });

  test("negatives fold down from the top in a hatched fill; the sign is also a glyph", () => {
    const el = mount(`bands="3"`, ROWS);
    expect($$(el, ".row[data-id='b'] .fold.neg").length).toBe(1);
    expect($$(el, ".row[data-id='a'] .fold.neg").length).toBe(0);
    key(el, "Home");
    expect($$(el, ".row-value").map((t) => t.textContent)).toEqual(["10", "▼ -30"]);
  });

  test("a gap stays a gap in its row", () => {
    const el = mount(`bands="1"`, ROWS);
    expect($(el, ".row[data-id='b'] .fold.pos").getAttribute("d")!.match(/Z/g)!.length).toBe(2);
  });

  test("one reading line through every row, announced through the option", () => {
    const el = mount("", ROWS);
    let detail: { index: number } | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "ArrowRight");
    key(el, "ArrowRight");
    expect(detail!.index).toBe(1);
    expect($$(el, ".reading-line").length).toBe(1);
    expect($(el, ".sr").getAttribute("aria-label")).toBe("1: Alpha 30, Beta —");
    expect($(el, ".plot").getAttribute("aria-activedescendant")).toBe("reading-1");
    key(el, "Escape");
    expect($$(el, ".reading-line").length).toBe(0);
  });

  test("bands are clamped to MAX_BANDS; no data reads as no data", () => {
    const el = mount(`bands="99"`, ROWS);
    expect($$(el, ".row[data-id='a'] .fold.pos").length).toBe(6);
    expect($(mount(`label="L"`, []), ".plot").getAttribute("aria-label")).toBe("L: no data");
  });
});
