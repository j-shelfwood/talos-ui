import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-scatter";
import type { ScatterHoverDetail, ScatterSeriesInput, TalosScatter } from "./talos-scatter";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", series?: ScatterSeriesInput[]): TalosScatter {
  document.body.innerHTML = `<talos-scatter ${attrs}></talos-scatter>`;
  const el = document.body.firstElementChild as TalosScatter;
  if (series) el.series = series;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: HTMLElement, k: string) => $(el, ".plot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const marks = (el: HTMLElement, id: string) => ($(el, `.marks [data-id="${id}"] path`)?.getAttribute("d") ?? "").match(/M/g)?.length ?? 0;

const TWO: ScatterSeriesInput[] = [
  { id: "eu", label: "EU", points: [{ x: 1, y: 10, label: "Amsterdam" }, { x: 3, y: 30, label: "Berlin" }, { x: 2, y: null }] },
  { id: "us", label: "US", points: [{ x: 4, y: 20, size: 100, label: "Austin" }, { x: 5, y: 5, size: 25, label: "Boston" }] },
];

describe("<talos-scatter> two measures", () => {
  test("one mark per placeable item; a missing y is left out and counted, never drawn at 0", () => {
    const el = mount(`label="Cities" x-label="Rent" y-label="Wage"`, TWO);
    expect(marks(el, "eu")).toBe(2);
    expect(marks(el, "us")).toBe(2);
    expect($(el, ".plot").getAttribute("aria-label")).toBe("Cities: 4 items, Rent against Wage; 1 without a reading");
  });

  test("groups differ by mark shape, and the legend names them with that shape", () => {
    const el = mount("", TWO);
    const [eu, us] = $$(el, ".marks path").map((p) => p.getAttribute("d")!);
    expect(eu).toContain("A");
    expect(us).not.toContain("A");
    expect($$(el, "[part~='legend-item']").map((b) => b.textContent)).toEqual(["EU", "US"]);
    expect($$(el, "[part~='legend-item'] .mark").length).toBe(2);
  });

  test("size scales the mark's area: four times the size is twice the radius", () => {
    const el = mount(`size-max="10"`, [{ points: [{ x: 0, y: 0, size: 100 }, { x: 10, y: 10, size: 25 }] }]);
    const d = $(el, ".marks path").getAttribute("d")!;
    const widths = [...d.matchAll(/A([\d.]+)/g)].map((m) => +m[1]);
    expect(widths).toEqual([10, 10, 5, 5]);
  });

  test("the keyboard walks items in x order and announces each one through the option", () => {
    const el = mount(`x-label="Rent" y-label="Wage" unit="k"`, TWO);
    let detail: ScatterHoverDetail | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "Home");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Amsterdam, EU, Rent 1, Wage 10 k");
    key(el, "End");
    expect(detail!).toEqual({ id: "us", index: 3, x: 5, y: 5, size: 25, label: "Boston" });
    expect($(el, ".plot").getAttribute("aria-activedescendant")).toBe("item-3");
    expect($$(el, ".reading-line").length).toBe(2);
    key(el, "Escape");
    expect($(el, ".plot").hasAttribute("aria-activedescendant")).toBe(false);
  });

  test("a legend toggle hides a group and fires talos:select", () => {
    const el = mount("", TWO);
    let detail: unknown = null;
    el.addEventListener("talos:select", (e) => (detail = (e as CustomEvent).detail));
    ($(el, "[part~='legend-item'][data-id='us']") as HTMLButtonElement).click();
    expect(detail).toEqual({ id: "us", visible: false });
    expect(marks(el, "us")).toBe(0);
    expect($(el, ".plot").getAttribute("aria-label")).toContain("2 items");
  });

  test("fit draws the least-squares line", () => {
    const el = mount(`fit`, [{ points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }]);
    expect($(el, ".fit")).not.toBeNull();
    expect($(el, ".plot").getAttribute("aria-label")).toContain("fit slope 1");
  });

  test("no items reads as no data", () => {
    const el = mount(`label="Empty"`, [{ points: [] }]);
    expect($(el, ".plot").getAttribute("aria-label")).toBe("Empty: no data");
  });
});
