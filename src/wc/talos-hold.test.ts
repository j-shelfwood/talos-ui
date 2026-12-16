import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosHold } from "./talos-hold";
import { installFrames } from "../../test/dom/frames";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const live = (el: HTMLElement) => el.querySelector("[data-talos-live]")!.textContent!.trim();

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

function mount(attrs = 'duration="40"') {
  document.body.innerHTML = `<form><talos-hold ${attrs}><button class="talos-button">Hold to burn</button></talos-hold></form>`;
  const el = document.querySelector("talos-hold") as TalosHold;
  const btn = el.querySelector("button")!;
  const events: string[] = [];
  el.addEventListener("talos:confirm", () => events.push("confirm"));
  el.addEventListener("talos:cancel", () => events.push("cancel"));
  return { el, btn, events };
}
const down = (b: Element) => b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
const up = (b: Element) => b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
const key = (b: Element, type: "keydown" | "keyup", k = " ", repeat = false) =>
  b.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, repeat }));

describe("<talos-hold>", () => {
  test("holding the pointer for duration fills the button and fires talos:confirm", async () => {
    const { el, btn, events } = mount('duration="40" done-label="Burned" reset="0"');
    down(btn);
    expect(el.state).toBe("holding");
    expect(btn.dataset.state).toBe("holding");
    expect(el.style.getPropertyValue("--talos-progress")).toBe("0");
    await tick(15);
    frames.flush();
    const mid = Number(el.style.getPropertyValue("--talos-progress"));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    await tick(50);
    expect(el.state).toBe("done");
    expect(events).toEqual(["confirm"]);
    expect(btn.textContent).toBe("Burned");
    expect(live(el)).toBe("Burned");
    expect(el.style.getPropertyValue("--talos-progress")).toBe("");
  });

  test("letting go early cancels: no confirm, fill cleared, talos:cancel", async () => {
    const { el, btn, events } = mount('duration="60"');
    down(btn);
    await tick(10);
    up(btn);
    expect(el.state).toBe("idle");
    expect(el.style.getPropertyValue("--talos-progress")).toBe("");
    await tick(80);
    expect(events).toEqual(["cancel"]);
  });

  test("Space held from the keyboard confirms; key repeat does not restart; early keyup cancels", async () => {
    const { el, btn, events } = mount('duration="40" reset="0"');
    expect(key(btn, "keydown")).toBe(false); // native activation suppressed
    key(btn, "keydown", " ", true);
    await tick(60);
    key(btn, "keyup");
    expect(events).toEqual(["confirm"]);
    expect(el.state).toBe("done");

    const second = mount('duration="60"');
    key(second.btn, "keydown", "Enter");
    await tick(10);
    key(second.btn, "keyup", "Enter");
    await tick(70);
    expect(second.events).toEqual(["cancel"]);
  });

  test("a plain click submits nothing and announces the hint, which is also the description", async () => {
    const { el, btn, events } = mount('hint="Hold to burn the stage"');
    await tick();
    let submitted = 0;
    document.querySelector("form")!.addEventListener("submit", (e) => (submitted++, e.preventDefault()));
    btn.click();
    expect(submitted).toBe(0);
    expect(btn.getAttribute("type")).toBe("button");
    expect(events).toEqual([]);
    expect(live(el)).toBe("Hold to burn the stage");
    const desc = document.getElementById(btn.getAttribute("aria-describedby")!);
    expect(desc?.textContent).toBe("Hold to burn the stage");
  });

  test("a quick tap (pointer down, up, click) announces the hint and confirms nothing", async () => {
    const { el, btn, events } = mount('duration="60" hint="Hold to burn"');
    await tick();
    down(btn);
    up(btn);
    btn.click();
    expect(live(el)).toBe("Hold to burn");
    await tick(80);
    expect(events).toEqual(["cancel"]);
  });

  test("the click that ends a pointer hold does not announce the hint", async () => {
    const { el, btn } = mount('duration="20" done-label="Done" reset="0"');
    down(btn);
    await tick(40);
    up(btn);
    btn.click();
    expect(live(el)).toBe("Done");
  });
});
