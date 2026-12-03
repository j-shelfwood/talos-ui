import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosMeter } from "./talos-meter";

define("talos-meter", TalosMeter);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

const readout = (el: HTMLElement) => el.shadowRoot!.querySelector(".readout")!.textContent;
const fill = (el: HTMLElement) => (el.shadowRoot!.querySelector(".fill") as HTMLElement).style.transform;

describe("talos-meter no data", () => {
  test.each([
    ["missing", ""],
    ["non-numeric", ` value="abc"`],
  ])("a %s value reads as no data, empty bar, unbanded", (_, attr) => {
    const el = mount(`<talos-meter min="20" warn="0" crit="0" label="Heap" unit="%"${attr}></talos-meter>`);
    expect(readout(el)).toBe("—%");
    expect(fill(el)).toBe("scaleX(0)");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
    expect(el.hasAttribute("data-range")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("Heap: no data");
    expect(el.getAttribute("aria-valuetext")).toBe("Heap: no data");
  });

  test("a real value arriving eases from min", async () => {
    const el = mount(`<talos-meter min="20" max="100"></talos-meter>`);
    el.setAttribute("value", "100");
    await settle();
    expect(readout(el)).toBe("100");
    expect(fill(el)).toBe("scaleX(0)");
    frames.flush(1);
    const first = parseFloat(fill(el).slice(7));
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.5);
    frames.flush(500);
    expect(frames.pending).toBe(0);
    expect(fill(el)).toBe("scaleX(1)");
  });

  test("a value that goes away empties the bar and says no data", async () => {
    const el = mount(`<talos-meter value="90" crit="80" label="Heap"></talos-meter>`);
    el.removeAttribute("value");
    await settle();
    frames.flush(500);
    expect(readout(el)).toBe("—");
    expect(fill(el)).toBe("scaleX(0)");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
    expect(el.getAttribute("aria-label")).toBe("Heap: no data");
  });
});
