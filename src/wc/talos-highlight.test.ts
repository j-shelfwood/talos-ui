import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import { installFrames } from "../../test/dom/frames";

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

const rect = (el: Element, x: number, w: number) =>
  ((el as HTMLElement).getBoundingClientRect = () => ({ left: x, top: 10, width: w, height: 30, right: x + w, bottom: 40, x, y: 10, toJSON() {} }) as DOMRect);

async function mount(attrs = "") {
  document.body.innerHTML = `
    <talos-highlight ${attrs}>
      <nav role="tablist">
        <button role="tab" id="a" aria-selected="true">Runs</button>
        <button role="tab" id="b" aria-selected="false">Logs</button>
        <button role="tab" id="c" aria-selected="false">Settings</button>
      </nav>
    </talos-highlight>`;
  const host = document.querySelector("talos-highlight") as HTMLElement;
  rect(host, 100, 400);
  rect(host.querySelector("#a")!, 100, 60);
  rect(host.querySelector("#b")!, 160, 80);
  rect(host.querySelector("#c")!, 240, 100);
  host.setAttribute("items", "[role='tab']"); // re-place against the stubbed rects
  await new Promise((r) => setTimeout(r, 0));
  const box = host.querySelector(".talos-highlight__box") as HTMLElement;
  return { host, box, $: (id: string) => host.querySelector(`#${id}`)! };
}
const over = (el: Element) => el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));

describe("<talos-highlight>", () => {
  test("rests on the selected item, aria-hidden and not in the row's items", async () => {
    const { host, box } = await mount();
    expect(box.getAttribute("aria-hidden")).toBe("true");
    expect(box.style.transform).toBe("translate(0px, 0px)");
    expect(box.style.width).toBe("60px");
    expect(host.getAttribute("data-target")).toBe("selected");
  });

  test("slides to the hovered item (eased), returns to the selected one when the pointer leaves", async () => {
    const { host, box, $ } = await mount();
    frames.flush();
    over($("c"));
    expect(box.style.transform).toBe("translate(140px, 0px)");
    expect(box.style.width).toBe("100px");
    expect(box.hasAttribute("data-snap")).toBe(false);
    expect(host.getAttribute("data-target")).toBe("hover");
    host.dispatchEvent(new PointerEvent("pointerleave"));
    expect(box.style.transform).toBe("translate(0px, 0px)");
  });

  test("follows keyboard focus, and a selection change moves its resting place", async () => {
    const { host, box, $ } = await mount();
    $("b").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(box.style.transform).toBe("translate(60px, 0px)");
    expect(host.getAttribute("data-target")).toBe("focus");
    $("b").dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    $("a").setAttribute("aria-selected", "false");
    $("c").setAttribute("aria-selected", "true");
    await new Promise((r) => setTimeout(r, 0));
    expect(box.style.transform).toBe("translate(140px, 0px)");
  });

  test("no selection: hidden at rest; static jumps without easing", async () => {
    const { box, $, host } = await mount("static");
    $("a").setAttribute("aria-selected", "false");
    await new Promise((r) => setTimeout(r, 0));
    expect(box.hasAttribute("data-hidden")).toBe(true);
    expect(host.hasAttribute("data-target")).toBe(false);
    frames.flush();
    over($("b"));
    expect(box.hasAttribute("data-snap")).toBe(true);
    expect(box.hasAttribute("data-hidden")).toBe(false);
  });
});
