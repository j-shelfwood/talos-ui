import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-slope";
import { spreadLabels, type TalosSlope } from "./talos-slope";
import type { ChartSeriesInput } from "./chart-series";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", series?: ChartSeriesInput[], x?: unknown[]): TalosSlope {
  document.body.innerHTML = `<talos-slope ${attrs}></talos-slope>`;
  const el = document.body.firstElementChild as TalosSlope;
  if (x) el.x = x;
  if (series) el.series = series;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: HTMLElement, k: string) => $(el, ".plot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const ends = (el: HTMLElement, anchor: "start" | "end") =>
  $$(el, `.end-label[text-anchor='${anchor}']`).map((t) => t.textContent);

const BEFORE_AFTER: ChartSeriesInput[] = [
  { id: "a", label: "Alpha", values: [10, 40] },
  { id: "b", label: "Beta", values: [30, 20] },
  { id: "c", label: "Gamma", values: [25, 25] },
];

describe("spreadLabels", () => {
  test("pushes overlapping labels apart and keeps the order", () => {
    expect(spreadLabels([50, 50, 51], 10, 0, 200)).toEqual([50, 60, 70]);
    expect(spreadLabels([195, 196], 10, 0, 200)).toEqual([190, 200]);
    expect(spreadLabels([10, 100], 10, 0, 200)).toEqual([10, 100]);
  });
});

describe("<talos-slope> before and after", () => {
  test("two columns, one line per item, labelled both ends with values and the move", () => {
    const el = mount("", BEFORE_AFTER, [2024, 2025]);
    expect($$(el, ".item").length).toBe(3);
    expect($$(el, ".column-label").map((t) => t.textContent)).toEqual(["2024", "2025"]);
    expect(ends(el, "end")).toEqual(["Alpha 10", "Beta 30", "Gamma 25"]);
    expect(ends(el, "start")).toEqual(["40 Alpha▲ +30", "20 Beta▼ -10", "25 Gamma= 0"]);
    expect($(el, ".plot").getAttribute("aria-label")).toBe("3 items across 2 columns, 2024 to 2025; 1 up, 1 down");
  });

  test("a missing reading is a break, not a 0: no point, no label, no move", () => {
    const el = mount("", [{ id: "a", label: "A", values: [5, null] }, { id: "b", label: "B", values: [1, 2] }]);
    expect(ends(el, "start")).toEqual(["2 B▲ +1"]);
    expect($(el, ".item[data-id='a'] .mark").getAttribute("d")!.match(/M/g)!.length).toBe(1);
  });

  test("Up/Down pick an item top to bottom; the rest dim; the option names value and move", () => {
    const el = mount(`unit="k" x-type="time"`, BEFORE_AFTER, ["2024-01-01", "2025-01-01"]);
    let detail: { id: string; change: number | null } | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "ArrowDown");
    expect(detail!.id).toBe("a");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Alpha, Jan 2025: 40 k, ▲ +30 since Jan 2024");
    expect($$(el, ".item.dim").length).toBe(2);
    key(el, "ArrowDown");
    expect(detail!.id).toBe("c");
    key(el, "Home");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Gamma, Jan 2024: 25 k");
    key(el, "Escape");
    expect($$(el, ".item.dim").length).toBe(0);
    expect($(el, ".plot").hasAttribute("aria-activedescendant")).toBe(false);
  });
});

test("a change across a gap names the column it is measured from", () => {
  const el = mount("", [{ id: "a", label: "Alpha", values: [10, null, 40] }], [2023, 2024, 2025]);
  key(el, "ArrowDown");
  expect($(el, ".sr").getAttribute("aria-label")).toBe("Alpha, 2025: 40, ▲ +30 since 2023");
});

describe("<talos-slope rank> ranking over time and rank changes", () => {
  const RACE: ChartSeriesInput[] = [
    { id: "a", label: "Alpha", values: [9, 5, 1] },
    { id: "b", label: "Beta", values: [5, 9, 9] },
    { id: "c", label: "Gamma", values: [1, 2, 5] },
  ];

  test("plots places with 1 at the top, labels each end with its place and the move in places", () => {
    const el = mount(`rank label="League"`, RACE);
    expect(ends(el, "end")).toEqual(["Alpha 1.", "Beta 2.", "Gamma 3."]);
    expect(ends(el, "start")).toEqual(["3. Alpha▼ 1", "1. Beta=", "2. Gamma▲ 1"]);
    const y = (id: string) => +$(el, `.end-label[text-anchor='start'][data-id='${id}']`).getAttribute("y")!;
    expect(y("b")).toBeLessThan(y("c"));
    expect(y("c")).toBeLessThan(y("a"));
    expect($(el, ".plot").getAttribute("aria-label")).toBe("League: 3 items across 3 columns, 0 to 2; 1 up, 1 down; first Beta");
  });

  test("rank=asc: 1 is the lowest value", () => {
    const el = mount(`rank="asc"`, RACE);
    expect(ends(el, "end")).toEqual(["Alpha 3.", "Beta 2.", "Gamma 1."]);
  });

  test("the reading walks columns and names place and move", () => {
    const el = mount(`rank`, RACE);
    let detail: { rank: number | null; change: number | null; index: number } | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "ArrowDown");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Beta, 2: 9, place 1, = since 1");
    key(el, "ArrowLeft");
    expect(detail).toMatchObject({ index: 1, rank: 1, change: 1 });
    expect($(el, ".column.read")).not.toBeNull();
    expect($(el, ".plot").getAttribute("aria-activedescendant")).toBe("item-1-1");
  });

  test("no series reads as no data", () => {
    expect($(mount(`label="L"`, []), ".plot").getAttribute("aria-label")).toBe("L: no data");
  });
});
