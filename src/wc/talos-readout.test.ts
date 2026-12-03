import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosReadout } from "./talos-readout";

define("talos-readout", TalosReadout);

let frames: ReturnType<typeof installFrames>;
let now = 0;
let clock: ReturnType<typeof spyOn>;
beforeEach(() => {
  frames = installFrames();
  now = 10_000;
  clock = spyOn(performance, "now").mockImplementation(() => now);
  document.body.innerHTML = "";
});
afterEach(() => {
  clock.mockRestore();
  frames.restore();
});

function mount(html: string): TalosReadout {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosReadout;
}
const shown = (el: HTMLElement) => el.shadowRoot!.querySelector(".out")!.firstChild?.textContent ?? "";

describe("talos-readout behaviour", () => {
  test("a single change scrambles, then settles on the value and stops", async () => {
    const el = mount(`<talos-readout value="10" duration="100"></talos-readout>`);
    expect(shown(el)).toBe("10");
    el.setAttribute("value", "20");
    await settle();
    frames.flush(1);
    expect(shown(el)).not.toBe("20");
    frames.flush(20);
    expect(shown(el)).toBe("20");
    expect(frames.pending).toBe(0);
  });

  test("10 Hz updates show the real value at each update", async () => {
    const el = mount(`<talos-readout value="0" duration="420"></talos-readout>`);
    for (let i = 1; i <= 8; i++) {
      now += 100;
      el.setAttribute("value", String(i * 11));
      await settle();
      frames.flush(1); // at most one frame after the update
      if (i > 1) expect(shown(el)).toBe(String(i * 11));
    }
    frames.flush(60);
    expect(shown(el)).toBe("88");
  });

  test("disconnect mid-scramble leaves no frame scheduled", async () => {
    const el = mount(`<talos-readout value="1"></talos-readout>`);
    el.setAttribute("value", "2");
    await settle();
    expect(frames.pending).toBe(1);
    el.remove();
    expect(frames.pending).toBe(0);
  });
});
