import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installMedia } from "../../test/dom/media";
import { define } from "./register";
import { TalosBars } from "./talos-bars";

beforeAll(() => define("talos-bars", TalosBars));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}, items?: unknown[]): TalosBars {
  const el = new TalosBars();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  if (items) el.items = items;
  return el;
}
const rows = (el: TalosBars) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(".row")];
const text = (el: TalosBars, sel: string) => rows(el).map((r) => r.querySelector(sel)!.textContent);

const DATA = [
  { label: "edge", value: 40 },
  { label: "core", value: 95 },
  { label: "db", value: 10 },
];

describe("<talos-bars> lengths", () => {
  test("bar length is the value on a shared scale from zero", () => {
    const el = make({ max: "100" }, DATA);
    expect(rows(el).map((r) => r.style.getPropertyValue("--_f"))).toEqual(["0.4000", "0.9500", "0.1000"]);
    expect(rows(el).map((r) => r.style.getPropertyValue("--_a"))).toEqual(["0.0000", "0.0000", "0.0000"]);
  });

  test("the scale defaults to the data range, and negative values grow from the zero line", () => {
    const el = make({}, [{ label: "a", value: -50 }, { label: "b", value: 50 }]);
    const [a, b] = rows(el);
    expect([a.style.getPropertyValue("--_a"), a.style.getPropertyValue("--_f")]).toEqual(["0.0000", "0.5000"]);
    expect([b.style.getPropertyValue("--_a"), b.style.getPropertyValue("--_f")]).toEqual(["0.5000", "0.5000"]);
    expect(a.style.getPropertyValue("--_z")).toBe("0.5000");
  });
});

describe("<talos-bars> ranked", () => {
  test("ranked sorts largest first, numbers the rows, and puts no data last", () => {
    const el = make({ ranked: "" }, [...DATA, { label: "idle" }]);
    expect(text(el, ".name")).toEqual(["core", "edge", "db", "idle"]);
    expect(text(el, ".rank")).toEqual(["1", "2", "3", "4"]);
    expect(el.getAttribute("aria-label")).toBe("ranked 4 bars: 1. core 95, 2. edge 40, 3. db 10, 4. idle —");
  });

  test("without ranked the given order is kept", () => {
    const el = make({}, DATA);
    expect(text(el, ".name")).toEqual(["edge", "core", "db"]);
  });
});

describe("<talos-bars> no data", () => {
  test("a missing value reads — with no bar and no band", () => {
    const el = make({ crit: "0" }, [{ label: "a" }, { label: "b", value: 5 }]);
    const [a] = rows(el);
    expect(a.querySelector(".val")!.textContent).toBe("—");
    expect(a.style.getPropertyValue("--_f")).toBe("0.0000");
    expect(a.hasAttribute("data-nodata")).toBe(true);
    expect(a.hasAttribute("data-band")).toBe(false);
  });

  test("no readings at all is the unknown state", () => {
    const el = make({}, [{ label: "a" }]);
    expect(el.getAttribute("data-state")).toBe("unknown");
    el.items = [];
    expect(el.getAttribute("aria-label")).toBe("no data");
  });
});

describe("<talos-bars> bands", () => {
  test("each bar takes its own band; the value leads with the glyph and aria says the band", () => {
    const el = make({ warn: "30", crit: "90", unit: "%" }, DATA);
    expect(rows(el).map((r) => r.getAttribute("data-band"))).toEqual(["warning", "critical", "nominal"]);
    expect(text(el, ".val")).toEqual(["▲ 40 %", "■ 95 %", "10 %"]);
    expect(rows(el)[1].style.getPropertyValue("--_c")).toBe("var(--_critical)");
    expect(el.getAttribute("aria-label")).toContain("core 95 % critical");
  });

  test("invert makes low values the bad ones", () => {
    const el = make({ warn: "20", invert: "" }, DATA);
    expect(rows(el).map((r) => r.getAttribute("data-band"))).toEqual(["nominal", "nominal", "warning"]);
  });
});

describe("<talos-bars> property API and format", () => {
  test("items set before upgrade are applied on connect", () => {
    const el = new TalosBars();
    Object.defineProperty(el, "items", { value: DATA, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "items")).toBe(false);
    expect(rows(el).length).toBe(3);
  });

  test("values go through format.ts", () => {
    const el = make({ format: "percent", locale: "en" }, [{ label: "a", value: 0.25 }]);
    expect(text(el, ".val")).toEqual(["25%"]);
  });

  test("shrinking the items drops rows", () => {
    const el = make({}, DATA);
    el.items = DATA.slice(0, 1);
    expect(rows(el).length).toBe(1);
  });
});

describe("<talos-bars> motion", () => {
  const plot = (el: TalosBars) => el.shadowRoot!.querySelector(".plot")!;
  test("tweens by default, not under static or reduced motion", () => {
    const el = make({}, DATA);
    expect(plot(el).classList.contains("animate")).toBe(true);
    el.setAttribute("static", "");
    expect(plot(el).classList.contains("animate")).toBe(false);
    const media = installMedia();
    try {
      media.flip("(prefers-reduced-motion: reduce)", true);
      el.removeAttribute("static");
      expect(plot(el).classList.contains("animate")).toBe(false);
    } finally {
      media.restore();
    }
  });
});
