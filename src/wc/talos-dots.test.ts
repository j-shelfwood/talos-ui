import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosDots } from "./talos-dots";

beforeAll(() => define("talos-dots", TalosDots));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}): TalosDots {
  const el = new TalosDots();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const dots = (el: TalosDots) => [...el.shadowRoot!.querySelectorAll("i")];

describe("<talos-dots> total", () => {
  test("total is clamped to MAX_DOTS (256)", () => {
    const el = make({ total: "100000", value: "100000" });
    document.body.appendChild(el);
    expect(dots(el).length).toBe(256);
    expect(el.getAttribute("aria-label")).toBe("256 of 256, nominal");
  });
});

describe("<talos-dots> lifecycle", () => {
  test("attribute change re-renders count and band; disconnect leaks no frames", () => {
    const frames = installFrames();
    try {
      const el = make({ total: "4", value: "1", warn: "3" });
      document.body.appendChild(el);
      el.setAttribute("value", "3");
      expect(dots(el).filter((d) => d.classList.contains("on")).length).toBe(3);
      expect(el.getAttribute("data-band")).toBe("warning");
      expect(el.getAttribute("aria-label")).toBe("3 of 4, warning");
      el.remove();
      expect(frames.pending).toBe(0);
    } finally {
      frames.restore();
    }
  });
});
