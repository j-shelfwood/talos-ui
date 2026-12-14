import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { installMedia } from "../../test/dom/media";
import { define } from "./register";
import { TalosHistogram } from "./talos-histogram";

beforeAll(() => define("talos-histogram", TalosHistogram));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}): TalosHistogram {
  const el = new TalosHistogram();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const bars = (el: TalosHistogram) => [...el.shadowRoot!.querySelectorAll("rect.bar")];

describe("<talos-histogram> bins", () => {
  test("bins is clamped to MAX_BINS (512)", () => {
    const el = make({ bins: "100000" });
    document.body.appendChild(el);
    expect(bars(el).length).toBe(512);
  });
});

describe("<talos-histogram> bands", () => {
  test("invert colours the low buckets (bandOf)", () => {
    const el = make({ bins: "4", min: "0", max: "100", warn: "40", crit: "20", invert: "" });
    document.body.appendChild(el);
    // bucket centres 12.5, 37.5, 62.5, 87.5
    expect(bars(el).map((b) => b.getAttribute("fill"))).toEqual([
      "var(--_critical)", "var(--_warning)", "var(--_nominal)", "var(--_nominal)",
    ]);
  });
});

describe("<talos-histogram> property API", () => {
  test("values set before upgrade are applied on connect", () => {
    const el = make({ bins: "2" });
    const v = [10, 20, 80];
    Object.defineProperty(el, "values", { value: v, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "values")).toBe(false);
    expect(el.values).toBe(v);
    expect(bars(el).map((b) => b.getAttribute("height"))).toEqual(["40.00", "20.00"]);
  });
});

describe("<talos-histogram> lifecycle", () => {
  test("attribute change re-renders; disconnect leaks no frames", () => {
    const frames = installFrames();
    try {
      const el = make({ bins: "3" });
      document.body.appendChild(el);
      el.setAttribute("bins", "6");
      expect(bars(el).length).toBe(6);
      expect(el.getAttribute("aria-label")).toContain("across 6 buckets");
      el.remove();
      expect(frames.pending).toBe(0);
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-histogram> non-finite values", () => {
  test("NaN and Infinity are dropped, not bucketed", () => {
    const el = make({ bins: "2" });
    document.body.appendChild(el);
    el.values = [10, NaN, Infinity, -Infinity, 80];
    expect(bars(el).map((b) => b.getAttribute("height"))).toEqual(["40.00", "40.00"]);
    expect(el.getAttribute("aria-label")).toContain("distribution of 2 values");
  });

  test("a population of only non-finite values is no data", () => {
    const el = make({ bins: "2" });
    document.body.appendChild(el);
    el.values = [NaN, NaN];
    expect(el.getAttribute("data-state")).not.toBe("live");
    expect(el.getAttribute("aria-label")).toContain("no data");
    expect(bars(el).map((b) => b.getAttribute("height"))).toEqual(["0.00", "0.00"]);
  });
});

describe("<talos-histogram> motion", () => {
  const svg = (el: TalosHistogram) => el.shadowRoot!.querySelector("svg")!;
  test("bars tween by default and stop tweening under static", () => {
    const el = make({ bins: "2" });
    document.body.appendChild(el);
    expect(svg(el).classList.contains("animate")).toBe(true);
    el.setAttribute("static", "");
    expect(svg(el).classList.contains("animate")).toBe(false);
  });

  test("reduced motion turns the tween off", () => {
    const media = installMedia();
    try {
      media.flip("(prefers-reduced-motion: reduce)", true);
      const el = make({ bins: "2" });
      document.body.appendChild(el);
      expect(svg(el).classList.contains("animate")).toBe(false);
    } finally {
      media.restore();
    }
  });

  test("duration sets the tween length", () => {
    const el = make({ bins: "2" });
    document.body.appendChild(el);
    el.setAttribute("duration", "90");
    expect(el.style.getPropertyValue("--_dur")).toBe("90ms");
  });
});
