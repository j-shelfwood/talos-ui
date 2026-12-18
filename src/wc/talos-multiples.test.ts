import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-multiples";
import type { TalosMultiples } from "./talos-multiples";
import type { ChartSeriesInput } from "./chart-series";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", series?: ChartSeriesInput[]): TalosMultiples {
  document.body.innerHTML = `<talos-multiples ${attrs}></talos-multiples>`;
  const el = document.body.firstElementChild as TalosMultiples;
  if (series) el.series = series;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: TalosMultiples, k: string) =>
  $(el, "[part~='grid']").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
const lineD = (el: TalosMultiples) => $$(el, "[part~='cell'] .line").map((p) => p.getAttribute("d"));

const THREE: ChartSeriesInput[] = [
  { id: "a", label: "Alpha", values: [10, 10, 10] },
  { id: "b", label: "Beta", values: [90, 90, 90] },
  { id: "c", label: "Gamma", values: [10, null, 50] },
];

describe("<talos-multiples> grid of small charts", () => {
  test("one cell per series with its caption and current reading", () => {
    const el = mount("", THREE);
    expect($$(el, "[part~='cell']").length).toBe(3);
    expect($$(el, ".cell-caption").map((c) => c.textContent)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect($$(el, "[part~='cell-value']").map((c) => c.textContent)).toEqual(["10", "90", "50"]);
  });

  test("a shared scale: equal values sit at equal heights in different cells", () => {
    const el = mount("", [{ values: [10, 10] }, { values: [10, 90] }]);
    const [a, b] = lineD(el);
    expect(a!.split("L")[0]).toBe(b!.split("L")[0]);
    expect($(el, "[part~='scale']").textContent).toBe("shared scale 0 – 100");
  });

  test("scale=independent fits each cell to its own series", () => {
    const el = mount(`scale="independent"`, [{ values: [10, 20] }, { values: [100, 200] }]);
    const [a, b] = lineD(el);
    expect(a).toBe(b);
    expect($(el, "[part~='scale']").textContent).toBe("independent scales");
  });

  test("min/max set the shared domain", () => {
    const el = mount(`min="0" max="200"`, THREE);
    expect($(el, "[part~='scale']").textContent).toBe("shared scale 0 – 200");
  });

  test("a gap stays a gap in its cell", () => {
    const el = mount("", THREE);
    expect(lineD(el)[2]!.match(/M/g)!.length).toBe(2);
  });

  test("one reading line moves through every cell from the keyboard", () => {
    const el = mount("", THREE);
    let detail: { index: number } | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "ArrowRight");
    key(el, "ArrowRight");
    expect(detail!.index).toBe(1);
    expect($$(el, ".reading-line").length).toBe(3);
    expect($$(el, "[part~='cell-value']").map((c) => c.textContent)).toEqual(["10", "90", "—"]);
    expect($(el, ".sr").getAttribute("aria-label")).toBe("1: Alpha 10, Beta 90, Gamma —");
    expect($(el, "[part~='grid']").getAttribute("aria-activedescendant")).toBe("reading-1");
    key(el, "Escape");
    expect($$(el, ".reading-line").length).toBe(0);
  });

  test("bands per cell carry a glyph, not only colour", () => {
    const el = mount(`warn="50" crit="80"`, THREE);
    expect($$(el, "[part~='cell-value']").map((c) => c.textContent)).toEqual(["10", "■ 90", "▲ 50"]);
    expect($$(el, "[part~='cell']")[1].style.getPropertyValue("--_c")).toBe("var(--_critical)");
  });

  test("columns is clamped to MAX_COLUMNS", () => {
    const el = mount(`columns="99"`, THREE);
    expect($(el, "[part~='grid']").style.getPropertyValue("--_cols")).toBe("repeat(12, minmax(0, 1fr))");
  });

  test("no data reads as no data", () => {
    const el = mount(`label="Fleet"`, [{ values: [null] }]);
    expect($(el, "[part~='grid']").getAttribute("aria-label")).toBe("Fleet: no data");
    expect(el.getAttribute("data-state")).toBe("unknown");
  });

  test("series set before upgrade are applied on connect", () => {
    const el = document.createElement("talos-multiples") as TalosMultiples;
    Object.defineProperty(el, "series", { value: THREE, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect($$(el, "[part~='cell']").length).toBe(3);
  });
});
