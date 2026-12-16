import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-ridge";
import type { RidgeGroupInput, TalosRidge } from "./talos-ridge";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(attrs = "", groups?: RidgeGroupInput[]): TalosRidge {
  document.body.innerHTML = `<talos-ridge ${attrs}></talos-ridge>`;
  const el = document.body.firstElementChild as TalosRidge;
  if (groups) el.groups = groups;
  return el;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: HTMLElement, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const key = (el: HTMLElement, k: string) => $(el, ".plot").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
/** The x (px) of a ridge's highest point (lowest y). */
const peakX = (el: HTMLElement, i: number) => {
  const d = $$(el, ".ridge .line")[i].getAttribute("d")!;
  const pts = [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  return pts.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
};

const GROUPS: RidgeGroupInput[] = [
  { id: "mon", label: "Mon", values: [10, 11, 12, 11, 10, 12, 11] },
  { id: "tue", label: "Tue", values: [40, 42, 41, 43, 40, null, NaN] },
  { id: "wed", label: "Wed", values: [] },
];

describe("<talos-ridge> distributions across groups", () => {
  test("one ridge per group with data on a shared axis; a higher group peaks further right", () => {
    const el = mount(`label="Latency"`, GROUPS);
    expect($$(el, ".ridge").length).toBe(3);
    expect($$(el, ".ridge .line").length).toBe(2);
    expect(peakX(el, 1)).toBeGreaterThan(peakX(el, 0));
    expect($$(el, ".row-label").map((t) => t.textContent)).toEqual(["Mon", "Tue", "Wed"]);
  });

  test("an empty group draws no ridge and reads no data; non-finite values are left out", () => {
    const el = mount(`unit="ms"`, GROUPS);
    key(el, "ArrowDown");
    key(el, "ArrowDown");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Tue: median 41 ms, middle half 40 ms – 42 ms, 5 values");
    key(el, "End");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("Wed: —");
    expect($(el, ".plot").getAttribute("aria-activedescendant")).toBe("group-2");
  });

  test("the selected ridge is marked, the rest dimmed; Escape clears", () => {
    const el = mount("", GROUPS);
    let detail: { id: string; n: number } | null = null;
    el.addEventListener("talos:hover", (e) => (detail = (e as CustomEvent).detail));
    key(el, "Home");
    expect(detail!.id).toBe("mon");
    expect(detail!.n).toBe(7);
    expect($$(el, ".ridge.selected").length).toBe(1);
    expect($$(el, ".ridge.dim").length).toBe(2);
    key(el, "Escape");
    expect($$(el, ".ridge.dim").length).toBe(0);
  });

  test("summary names the spread of medians; no groups reads no data", () => {
    expect($(mount(`label="L"`, GROUPS), ".plot").getAttribute("aria-label")).toBe("L: 3 groups; highest median Tue 41, lowest Mon 11");
    expect($(mount(`label="L"`, []), ".plot").getAttribute("aria-label")).toBe("L: no data");
  });

  test("overlap raises the ridges above their row", () => {
    const low = mount(`overlap="0.5"`, GROUPS);
    const lowVB = low.shadowRoot!.querySelector("svg")!.getAttribute("viewBox");
    const high = mount(`overlap="3"`, GROUPS);
    expect(high.shadowRoot!.querySelector("svg")!.getAttribute("viewBox")).not.toBe(lowVB);
  });
});
