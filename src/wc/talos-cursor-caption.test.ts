import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import { installFrames } from "../../test/dom/frames";

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = `
    <talos-cursor-caption caption="Drag to pan" offset="10">
      <div id="stage">
        <a id="run" href="#r" data-caption="Open run 42"><span id="deep">run 42</span></a>
        <span id="plain">plain</span>
      </div>
    </talos-cursor-caption>`;
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

const host = () => document.querySelector("talos-cursor-caption") as HTMLElement;
const box = () => host().querySelector(".talos-cursor-caption__box") as HTMLElement | null;
const move = (id: string, x: number, y: number, pointerType = "mouse") =>
  document.getElementById(id)!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y, pointerType }));

describe("<talos-cursor-caption>", () => {
  test("the nearest [data-caption] under the pointer labels the caption, placed beside the pointer", () => {
    move("deep", 100, 50);
    expect(host().hasAttribute("data-showing")).toBe(true);
    expect(box()!.textContent).toBe("Open run 42");
    expect(box()!.getAttribute("aria-hidden")).toBe("true");
    expect(box()!.style.left).toBe("100px");
    expect(box()!.style.top).toBe("60px");
  });

  test("it follows the pointer, one placement per frame, and falls back to the host caption", () => {
    move("deep", 100, 50);
    move("plain", 140, 70);
    expect(box()!.textContent).toBe("Drag to pan");
    expect(box()!.style.left).toBe("100px");
    frames.flush();
    expect(box()!.style.left).toBe("140px");
    expect(box()!.style.top).toBe("80px");
  });

  test("hides on leave, with no caption, and for touch", () => {
    move("deep", 10, 10);
    host().dispatchEvent(new PointerEvent("pointerleave"));
    expect(host().hasAttribute("data-showing")).toBe(false);
    host().removeAttribute("caption");
    move("plain", 10, 10);
    expect(host().hasAttribute("data-showing")).toBe(false);
    move("deep", 10, 10, "touch");
    expect(host().hasAttribute("data-showing")).toBe(false);
  });
});
