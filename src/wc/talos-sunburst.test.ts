import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosSunburst, type SunburstSelectDetail } from "./talos-sunburst";

beforeAll(() => define("talos-sunburst", TalosSunburst));
afterEach(() => {
  document.body.innerHTML = "";
});

const TREE = [
  {
    label: "eu",
    children: [
      { label: "ams", value: 30 },
      { label: "fra", value: 20, children: [{ label: "fra-1", value: 15 }, { label: "fra-2", value: 5 }] },
    ],
  },
  { label: "us", value: 50 },
];

function make(attrs: Record<string, string> = {}, items: unknown[] = TREE): TalosSunburst {
  const el = new TalosSunburst();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  el.items = items;
  return el;
}
const svg = (el: TalosSunburst) => el.shadowRoot!.querySelector("svg")!;
const options = (el: TalosSunburst) => [...el.shadowRoot!.querySelectorAll<SVGPathElement>('[role="option"]')];
const key = (el: TalosSunburst) => [...el.shadowRoot!.querySelectorAll("[part~='key'] li")].map((li) => li.textContent);
const press = (el: TalosSunburst, key: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
const centre = (el: TalosSunburst) => [el.shadowRoot!.querySelector(".centre")!.textContent, el.shadowRoot!.querySelector(".centre-value")!.textContent];

describe("<talos-sunburst> hierarchy", () => {
  test("parents are the sum of their children; each level is a ring of sectors by share", () => {
    const el = make({ locale: "en" });
    expect(centre(el)).toEqual(["All", "100"]);
    expect(key(el)).toEqual(["› eu50 (50%)", "us50 (50%)"]);
    const rings = [...el.shadowRoot!.querySelectorAll<SVGPathElement>("path.node")].map((p) => p.dataset.trail);
    expect(rings).toEqual(["0", "0.0", "0.1", "0.1.0", "0.1.1", "1"]);
  });

  test("a branch keeps its top child's series fill, so it reads without hue", () => {
    const el = make();
    const fill = (trail: string) => el.shadowRoot!.querySelector(`path[data-trail="${trail}"]`)!.getAttribute("fill");
    expect(fill("0.1.0")).toBe(fill("0"));
    expect(fill("1")).not.toBe(fill("0"));
  });

  test("a node with no value has an empty sector and reads — in the key", () => {
    const el = make({ locale: "en" }, [{ label: "a", value: 10 }, { label: "b" }]);
    expect(options(el).map((o) => o.getAttribute("d") === "")).toEqual([false, true]);
    expect(key(el)).toEqual(["› a10 (100%)", "b—"]);
  });

  test("a focused child with no data is still the named active option", () => {
    const el = make({ locale: "en" }, [{ label: "x", children: [{ label: "x1" }, { label: "x2", value: 2 }] }, { label: "y", value: 3 }]);
    press(el, "Enter");
    expect(el.path).toEqual(["x"]);
    const id = svg(el).getAttribute("aria-activedescendant")!;
    expect(id).toBe("n-0");
    expect(el.shadowRoot!.getElementById(id)!.getAttribute("aria-label")).toBe("x1 —");
  });

  test("no values anywhere is no data", () => {
    const el = make({}, [{ label: "a" }]);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(centre(el)[1]).toBe("—");
  });
});

describe("<talos-sunburst> keyboard drill", () => {
  test("the svg is a listbox, never role=img; arrows move aria-activedescendant", () => {
    const el = make();
    expect(svg(el).getAttribute("role")).toBe("listbox");
    expect(el.getAttribute("role")).toBeNull();
    expect(svg(el).getAttribute("aria-activedescendant")).toBe("n-0");
    press(el, "ArrowRight");
    expect(svg(el).getAttribute("aria-activedescendant")).toBe("n-1");
    expect(options(el).map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    press(el, "ArrowRight");
    expect(svg(el).getAttribute("aria-activedescendant")).toBe("n-0");
  });

  test("Enter drills into the active node, Escape climbs back to it", () => {
    const el = make({ locale: "en" });
    const seen: SunburstSelectDetail[] = [];
    el.addEventListener("talos:select", (e) => seen.push((e as CustomEvent<SunburstSelectDetail>).detail));
    press(el, "Enter");
    expect(el.path).toEqual(["eu"]);
    expect(centre(el)).toEqual(["eu", "50"]);
    expect(key(el)).toEqual(["› ams30 (60%)", "fra20 (40%)"]);
    press(el, "End");
    press(el, "Enter");
    expect(el.path).toEqual(["eu", "fra"]);
    press(el, "Escape");
    expect(el.path).toEqual(["eu"]);
    expect(svg(el).getAttribute("aria-activedescendant")).toBe("n-1");
    expect(seen.map((d) => d.path.join("/"))).toEqual(["eu", "eu/fra", "eu"]);
  });

  test("Enter on a leaf selects it without drilling", () => {
    const el = make();
    const seen: SunburstSelectDetail[] = [];
    el.addEventListener("talos:select", (e) => seen.push((e as CustomEvent<SunburstSelectDetail>).detail));
    press(el, "ArrowRight");
    press(el, "Enter");
    expect(el.path).toEqual([]);
    expect(seen).toEqual([{ path: ["us"], value: 50, leaf: true }]);
  });

  test("a click on a deep sector drills to it; replacing items keeps the focus path", () => {
    const el = make();
    (el.shadowRoot!.querySelector('path[data-trail="0.1"]') as SVGPathElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(el.path).toEqual(["eu", "fra"]);
    el.items = structuredClone(TREE);
    expect(el.path).toEqual(["eu", "fra"]);
    el.items = [{ label: "eu", value: 3 }];
    expect(el.path).toEqual([]);
  });
});
