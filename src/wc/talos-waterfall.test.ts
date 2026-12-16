import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosWaterfall } from "./talos-waterfall";

beforeAll(() => define("talos-waterfall", TalosWaterfall));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}, items?: unknown[]): TalosWaterfall {
  const el = new TalosWaterfall();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  if (items) el.items = items;
  return el;
}
const cols = (el: TalosWaterfall) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(".col")];
const prop = (el: TalosWaterfall, p: string) => cols(el).map((c) => c.style.getPropertyValue(p));
const STEPS = [
  { label: "revenue", value: 100 },
  { label: "cost", value: -40 },
  { label: "gross", total: true },
  { label: "tax", value: -10 },
];

describe("<talos-waterfall> steps", () => {
  test("each step floats from the running total; totals stand on zero; a closing total is appended", () => {
    const el = make({ locale: "en" }, STEPS);
    expect(cols(el).map((c) => c.querySelector(".name")!.textContent)).toEqual(["revenue", "cost", "gross", "tax", "Total"]);
    expect(prop(el, "--_a")).toEqual(["0.0000", "0.6000", "0.0000", "0.5000", "0.0000"]);
    expect(prop(el, "--_f")).toEqual(["1.0000", "0.4000", "0.6000", "0.1000", "0.5000"]);
    expect(prop(el, "--_l")).toEqual(["1.0000", "0.6000", "0.6000", "0.5000", "0.5000"]);
    expect(cols(el).map((c) => c.querySelector(".val")!.textContent)).toEqual(["+100", "-40", "60", "-10", "50"]);
    expect(el.shadowRoot!.querySelector('[part~="readout"]')!.textContent).toBe("50");
  });

  test("increases and decreases differ in fill pattern, not only colour", () => {
    const el = make({}, STEPS);
    const cls = cols(el).map((c) => c.querySelector(".bar")!.className);
    expect(cls).toEqual(["bar series solid", "bar series hatched", "bar", "bar series hatched", "bar"]);
    expect(cols(el).map((c) => c.dataset.kind)).toEqual(["up", "down", "total", "down", "total"]);
  });

  test("total-label names the closing column", () => {
    const el = make({ "total-label": "Net" }, STEPS);
    expect(cols(el).at(-1)!.querySelector(".name")!.textContent).toBe("Net");
  });
});

describe("<talos-waterfall> no data", () => {
  test("a step without a value makes every later total unknown, never a sum that treats it as 0", () => {
    const el = make({ crit: "0" }, [{ label: "a", value: 10 }, { label: "b" }, { label: "c", value: 5 }]);
    expect(cols(el).map((c) => c.hasAttribute("data-nodata"))).toEqual([false, true, true, true]);
    expect(el.shadowRoot!.querySelector('[part~="readout"]')!.textContent).toBe("—");
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("no items is no data", () => {
    const el = make({}, []);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(el.getAttribute("aria-label")).toBe("no data");
  });
});

describe("<talos-waterfall> band", () => {
  test("the total takes the band and fires talos:band on a change", () => {
    const el = make({ warn: "40", crit: "80" }, STEPS);
    expect(el.getAttribute("data-band")).toBe("warning");
    const seen: string[] = [];
    el.addEventListener("talos:band", (e) => seen.push((e as CustomEvent).detail.to));
    el.items = [{ label: "a", value: 90 }];
    expect(seen).toEqual(["critical"]);
    expect(el.getAttribute("aria-label")).toBe("total 90, critical from 1 steps: a +90, Total 90");
  });
});
