import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosSpark } from "./talos-spark";

define("talos-spark", TalosSpark);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosSpark {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosSpark;
}
const samples = (el: TalosSpark) => {
  const pts = el.shadowRoot!.querySelector(".line")!.getAttribute("points")!.trim();
  return pts ? pts.split(/\s+/).length : 0;
};

describe("talos-spark", () => {
  test("renders the seed series on the next frame with a live aria-label", () => {
    const el = mount(`<talos-spark data="10 20 30"></talos-spark>`);
    frames.flush(1);
    expect(samples(el)).toBe(3);
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("Sparkline, 3 points, current 30, nominal");
  });

  test("setting cap after connect re-renders with the new window", () => {
    const el = mount(`<talos-spark data="1 2 3 4 5 6"></talos-spark>`);
    frames.flush(1);
    expect(samples(el)).toBe(6);
    el.setAttribute("cap", "3");
    frames.flush(1);
    expect(samples(el)).toBe(3);
    expect(el.getAttribute("aria-label")).toBe("Sparkline, 3 points, current 6, nominal");
    el.push(7);
    frames.flush(1);
    expect(samples(el)).toBe(3);
  });

  test("a threshold set after connect bands the current value", () => {
    const el = mount(`<talos-spark data="10 95"></talos-spark>`);
    frames.flush(1);
    expect(el.hasAttribute("data-band")).toBe(false);
    el.setAttribute("crit", "90");
    frames.flush(1);
    expect(el.getAttribute("data-band")).toBe("critical");
    el.setAttribute("invert", "");
    frames.flush(1);
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("a burst of changes schedules one frame; disconnect leaves none pending", () => {
    const el = mount(`<talos-spark data="1 2"></talos-spark>`);
    el.push(3);
    el.push(4);
    el.setAttribute("max", "10");
    expect(frames.pending).toBe(1);
    el.remove();
    expect(frames.pending).toBe(0);
  });
});

describe("talos-spark cap", () => {
  test("cap is clamped to MAX_CAP (4096)", () => {
    const data = Array.from({ length: 5000 }, (_, i) => i % 50).join(" ");
    const el = mount(`<talos-spark cap="100000" data="${data}"></talos-spark>`);
    frames.flush(1);
    expect(samples(el)).toBe(4096);
  });
});
