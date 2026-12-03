import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosStat } from "./talos-stat";

define("talos-stat", TalosStat);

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

/** Advance the fake frame clock past performance.now(), so frame timestamps and
 *  the page clock agree the way they do in a browser. */
function catchUpClock(): void {
  let t = 0;
  while (t <= performance.now() + 100) {
    requestAnimationFrame((now) => (t = now));
    frames.flush(1);
  }
}

const num = (el: HTMLElement) => el.shadowRoot!.querySelector(".num")!.textContent;

describe("talos-stat no data", () => {
  test("a missing value renders an em dash and says no data", () => {
    const el = mount(`<talos-stat label="Disk" unit="%" crit="0"></talos-stat>`);
    expect(num(el)).toBe("—");
    expect(el.getAttribute("aria-label")).toBe("Disk: no data");
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("a non-numeric value renders an em dash", () => {
    const el = mount(`<talos-stat label="Disk" value="abc"></talos-stat>`);
    expect(num(el)).toBe("—");
    expect(el.getAttribute("aria-label")).toBe("Disk: no data");
  });

  test("a value that goes away returns to no data", async () => {
    const el = mount(`<talos-stat value="5"></talos-stat>`);
    el.removeAttribute("value");
    await settle();
    expect(num(el)).toBe("—");
    expect(frames.pending).toBe(0);
  });
});

describe("talos-stat duration", () => {
  test.each(["0", "-5"])("duration=%s still settles the count", async (d) => {
    catchUpClock();
    const el = mount(`<talos-stat value="0" duration="${d}"></talos-stat>`);
    el.setAttribute("value", "100");
    await settle();
    frames.flush(50);
    expect(frames.pending).toBe(0);
    expect(num(el)).toBe("100");
  });

  test("a count settles under the default duration", async () => {
    const el = mount(`<talos-stat value="0"></talos-stat>`);
    el.setAttribute("value", "100");
    await settle();
    expect(frames.pending).toBe(1);
    const ran = frames.flush(500);
    expect(ran).toBeGreaterThan(5);
    expect(ran).toBeLessThan(500);
    expect(num(el)).toBe("100");
  });

  test("duration is observed and a change applies to the running count", async () => {
    expect(TalosStat.observedAttributes).toContain("duration");
    const el = mount(`<talos-stat value="0" duration="100000"></talos-stat>`);
    el.setAttribute("value", "100");
    await settle();
    frames.flush(2);
    expect(frames.pending).toBe(1);
    el.setAttribute("duration", "1");
    await settle();
    frames.flush(3);
    expect(frames.pending).toBe(0);
    expect(num(el)).toBe("100");
  });
});
