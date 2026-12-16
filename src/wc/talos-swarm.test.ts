import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-swarm";
import { swarmOffsets, type SwarmItemInput, type TalosSwarm } from "./talos-swarm";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", items?: SwarmItemInput[]): TalosSwarm {
  document.body.innerHTML = `<talos-swarm ${attrs}></talos-swarm>`;
  const el = document.body.firstElementChild as TalosSwarm;
  if (items) el.items = items;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: HTMLElement, k: string) => $(el, ".plot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

describe("swarmOffsets", () => {
  test("a lone dot sits on the centre line; a pile spreads out without overlap", () => {
    expect(swarmOffsets([10], 3)).toEqual([0]);
    const xs = [50, 50, 50, 51, 52, 200];
    const ys = swarmOffsets(xs, 3, 0);
    for (let i = 0; i < xs.length; i++) {
      for (let j = 0; j < i; j++) {
        expect((xs[i] - xs[j]) ** 2 + (ys[i] - ys[j]) ** 2).toBeGreaterThanOrEqual(36 - 1e-6);
      }
    }
    expect(ys[0]).toBe(0);
    expect(Math.abs(ys[1])).toBe(6);
    expect(ys.at(-1)).toBe(0);
  });
});

describe("<talos-swarm> every item as a dot", () => {
  test("one dot per item with a value; a missing value is left out and counted", () => {
    const el = mount(`label="Latency" unit="ms"`, [{ value: 10 }, { value: 12 }, { value: null }, { value: 30 }, { value: "x" }]);
    expect($(el, ".dots path").getAttribute("d")!.match(/M/g)!.length).toBe(3);
    expect($(el, ".plot").getAttribute("aria-label")).toBe("Latency: 3 items from 10 ms to 30 ms, median 12 ms; 2 without a value");
    expect($(el, ".median-label").textContent).toBe("median 12");
  });

  test("items in groups past MAX_SERIES are counted, not silently dropped", () => {
    const el = mount(`label="G"`, Array.from({ length: 30 }, (_, i) => ({ value: i, group: `g${i}` })));
    expect($(el, ".plot").getAttribute("aria-label")).toBe("G: 24 items from 0 to 23, median 11.5; 6 in groups past the first 24");
  });

  test("data attribute takes a plain list", () => {
    const el = mount(`data="1 2 3 4"`);
    expect($(el, ".dots path").getAttribute("d")!.match(/M/g)!.length).toBe(4);
  });

  test("a dense pile makes the view taller instead of overlapping", () => {
    const sparse = mount(`height="60"`, [{ value: 1 }, { value: 100 }]);
    const h1 = +sparse.shadowRoot!.querySelector("svg")!.getAttribute("viewBox")!.split(" ")[3];
    const dense = mount(`height="60"`, Array.from({ length: 60 }, () => ({ value: 50 })));
    const h2 = +dense.shadowRoot!.querySelector("svg")!.getAttribute("viewBox")!.split(" ")[3];
    expect(h1).toBe(60);
    expect(h2).toBeGreaterThan(200);
  });

  test("groups differ by mark shape and the legend names them", () => {
    const el = mount("", [{ value: 1, group: "a" }, { value: 2, group: "b" }]);
    const [a, b] = $$(el, ".dots path").map((p) => p.getAttribute("d")!);
    expect(a).toContain("A");
    expect(b).not.toContain("A");
    expect($$(el, "[part~='legend-item']").map((x) => x.textContent)).toEqual(["a", "b"]);
  });

  test("the keyboard walks dots in value order; the option names each", () => {
    const el = mount(`unit="ms"`, [{ value: 30, label: "c" }, { value: 10, label: "a", group: "x" }, { value: 20, label: "b", group: "y" }]);
    let detail: unknown = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "Home");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("a, 10 ms, x");
    key(el, "ArrowRight");
    expect(detail).toEqual({ index: 1, value: 20, label: "b", group: "y" });
    expect($(el, ".plot").getAttribute("aria-activedescendant")).toBe("dot-1");
    key(el, "Escape");
    expect($(el, "[part~='values']").textContent).toBe("");
  });
});
