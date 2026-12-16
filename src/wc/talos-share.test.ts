import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosShare, WAFFLE_TILES } from "./talos-share";

beforeAll(() => define("talos-share", TalosShare));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}, items?: unknown[]): TalosShare {
  const el = new TalosShare();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  if (items) el.items = items;
  return el;
}
const $ = (el: TalosShare, sel: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(sel)];
const PARTS = [
  { label: "compute", value: 50 },
  { label: "storage", value: 30 },
  { label: "egress", value: 20 },
];

describe("<talos-share> parts", () => {
  test("the readout is the total and the key states each part's value and share", () => {
    const el = make({ locale: "en" }, PARTS);
    expect($(el, '[part~="readout"]')[0].textContent).toBe("100");
    expect($(el, '[part~="key"] li').map((li) => li.textContent)).toEqual([
      "compute50 (50%)", "storage30 (30%)", "egress20 (20%)",
    ]);
    expect(el.getAttribute("aria-label")).toBe("3 parts of 100: compute 50 (50%), storage 30 (30%), egress 20 (20%)");
  });

  test("each part has a different series fill, so parts read apart without colour", () => {
    const el = make({}, PARTS);
    const fills = $(el, "path.part").map((p) => p.getAttribute("fill"));
    expect(new Set(fills).size).toBe(3);
    expect($(el, '[part~="swatch"]').map((s) => s.className)).toEqual(["series solid", "series hatched", "series dotted"]);
  });

  test("a part with no value takes no share and reads —", () => {
    const el = make({ locale: "en" }, [{ label: "a", value: 10 }, { label: "b" }]);
    expect($(el, '[part~="key"] li').map((li) => li.textContent)).toEqual(["a10 (100%)", "b—"]);
  });

  test("all parts without a value is no data, not a total of 0", () => {
    const el = make({}, [{ label: "a" }]);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect($(el, '[part~="readout"]')[0].textContent).toBe("—");
  });
});

describe("<talos-share> shapes", () => {
  test("donut draws ring sectors, pie draws slices to the centre", () => {
    const el = make({}, PARTS);
    expect($(el, "path.part")[0].getAttribute("d")).toContain("A31.00 31.00");
    el.setAttribute("shape", "pie");
    expect($(el, "path.part")[0].getAttribute("d")).toContain("L50.00 50.00Z");
  });

  test("bar splits one bar by share", () => {
    const el = make({ shape: "bar" }, PARTS);
    expect($(el, ".split .part").map((p) => p.style.getPropertyValue("--_f"))).toEqual(["0.5000", "0.3000", "0.2000"]);
  });

  test("waffle hands out exactly 100 tiles by largest remainder", () => {
    const el = make({ shape: "waffle" }, [{ label: "a", value: 1 }, { label: "b", value: 1 }, { label: "c", value: 1 }]);
    const tiles = $(el, ".tile");
    expect(tiles.length).toBe(WAFFLE_TILES);
    const count = (c: string) => tiles.filter((t) => t.classList.contains(c)).length;
    expect([count("solid"), count("hatched"), count("dotted")]).toEqual([34, 33, 33]);
  });

  test("switching shape replaces the figure", () => {
    const el = make({ shape: "waffle" }, PARTS);
    el.setAttribute("shape", "bar");
    expect($(el, ".tile").length).toBe(0);
    expect($(el, ".split").length).toBe(1);
  });
});

describe("<talos-share> one share", () => {
  test("value of max fills that share of the waffle and takes the band", () => {
    const el = make({ shape: "waffle", value: "42", warn: "40", crit: "80", locale: "en" });
    expect($(el, ".tile.one").length).toBe(42);
    expect(el.getAttribute("data-band")).toBe("warning");
    expect(el.getAttribute("aria-label")).toBe("42 of 100 (42%), warning");
  });

  test("a band change fires talos:band; the value property mirrors the attribute", () => {
    const el = make({ value: "10", crit: "80" });
    const seen: string[] = [];
    el.addEventListener("talos:band", (e) => seen.push((e as CustomEvent).detail.to));
    el.value = 90;
    expect(el.getAttribute("value")).toBe("90");
    expect(seen).toEqual(["critical"]);
    expect($(el, '[part~="readout"]')[0].textContent).toBe("90");
  });

  test("no value is no data: no tiles, no band", () => {
    const el = make({ shape: "waffle", crit: "0" });
    expect($(el, ".tile.one").length).toBe(0);
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("no data");
  });

  test("over max fills the whole and marks the range", () => {
    const el = make({ shape: "bar", value: "150" });
    expect($(el, ".split .part")[0].style.getPropertyValue("--_f")).toBe("1.0000");
    expect(el.getAttribute("data-range")).toBe("over");
  });
});
