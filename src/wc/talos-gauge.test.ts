import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosGauge } from "./talos-gauge";

define("talos-gauge", TalosGauge);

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
const arcEnd = (el: HTMLElement) => el.shadowRoot!.querySelector(".value-arc")!.getAttribute("d");

describe("talos-gauge no data", () => {
  test.each([
    ["missing", ""],
    ["non-numeric", ` value="abc"`],
  ])("a %s value reads as no data, parked at min, unbanded", (_, attr) => {
    const parked = mount(`<talos-gauge min="20" value="20"></talos-gauge>`);
    const parkedArc = arcEnd(parked);
    const el = mount(`<talos-gauge min="20" warn="0" crit="0" label="CPU" unit="%"${attr}></talos-gauge>`);
    expect(readout(el)).toBe("—%");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
    expect(el.hasAttribute("data-range")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("CPU: no data");
    expect(el.getAttribute("aria-valuetext")).toBe("CPU: no data");
    expect(arcEnd(el)).toBe(parkedArc);
  });

  test("a real value arriving eases from min", async () => {
    const el = mount(`<talos-gauge min="20" max="100"></talos-gauge>`);
    const parked = arcEnd(el);
    el.setAttribute("value", "80");
    await settle();
    expect(readout(el)).toBe("80");
    expect(arcEnd(el)).toBe(parked); // first frame not yet run: needle still at min
    expect(frames.pending).toBe(1);
    frames.flush(1);
    expect(arcEnd(el)).not.toBe(parked);
    frames.flush(500);
    expect(frames.pending).toBe(0);
  });

  test("a value that goes away parks the needle and says no data", async () => {
    const el = mount(`<talos-gauge min="20" value="90" crit="80" label="CPU"></talos-gauge>`);
    const parked = arcEnd(mount(`<talos-gauge min="20" value="20"></talos-gauge>`));
    document.body.replaceChildren(el);
    el.setAttribute("value", "n/a");
    await settle();
    frames.flush(500);
    expect(readout(el)).toBe("—");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
    expect(el.getAttribute("aria-label")).toBe("CPU: no data");
    expect(arcEnd(el)).toBe(parked);
  });
});
