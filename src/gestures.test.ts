import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { gestures } from "./gestures";

let el: HTMLElement;
let dispose: () => void;
let seen: Array<[string, Record<string, unknown>]>;
let t = 0;
const ptr = (type: string, id: number, x: number, y: number, dt = 0) => {
  t += dt;
  const e = new Event(type, { bubbles: true });
  Object.assign(e, { pointerId: id, clientX: x, clientY: y });
  Object.defineProperty(e, "timeStamp", { value: t });
  el.dispatchEvent(e);
};
beforeEach(() => {
  el = document.createElement("div");
  document.body.append(el);
  seen = [];
  t = 1000;
  for (const type of ["talos:swipe", "talos:pinch", "talos:longpress"])
    el.addEventListener(type, (e) => seen.push([type, (e as CustomEvent).detail]));
  dispose = gestures(el, { longPressMs: 30 });
});
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

describe("gestures (./gestures)", () => {
  test("a fast horizontal drag is a swipe with its direction, bubbling to the page", () => {
    let bubbled = false;
    document.body.addEventListener("talos:swipe", () => (bubbled = true), { once: true });
    ptr("pointerdown", 1, 200, 100);
    ptr("pointermove", 1, 120, 104, 60);
    ptr("pointerup", 1, 120, 104, 60);
    expect(seen.length).toBe(1);
    expect(seen[0][0]).toBe("talos:swipe");
    expect(seen[0][1]).toMatchObject({ direction: "left", dx: -80, dy: 4 });
    expect(bubbled).toBe(true);
    ptr("pointerdown", 1, 100, 100);
    ptr("pointerup", 1, 100, 160, 100);
    expect(seen[1][1].direction).toBe("down");
  });

  test("a short or slow drag is no swipe", () => {
    ptr("pointerdown", 1, 100, 100);
    ptr("pointerup", 1, 120, 100, 50);
    ptr("pointerdown", 1, 100, 100);
    ptr("pointerup", 1, 300, 100, 2000);
    expect(seen).toEqual([]);
  });

  test("holding still fires talos:longpress and suppresses the swipe and the click after it", async () => {
    let clicks = 0;
    el.addEventListener("click", () => clicks++);
    ptr("pointerdown", 1, 50, 60);
    await new Promise((r) => setTimeout(r, 50));
    ptr("pointerup", 1, 150, 60, 100);
    el.click();
    expect(seen).toEqual([["talos:longpress", { x: 50, y: 60 }]]);
    expect(clicks).toBe(0);
    el.click();
    expect(clicks).toBe(1);
  });

  test("moving past the slop cancels the long-press", async () => {
    ptr("pointerdown", 1, 50, 60);
    ptr("pointermove", 1, 70, 60);
    await new Promise((r) => setTimeout(r, 50));
    expect(seen.filter(([type]) => type === "talos:longpress")).toEqual([]);
  });

  test("two pointers spreading apart pinch with a scale from the start spread; lifting ends it without a swipe", () => {
    ptr("pointerdown", 1, 100, 100);
    ptr("pointerdown", 2, 200, 100);
    ptr("pointermove", 2, 300, 100, 10);
    ptr("pointerup", 2, 300, 100, 10);
    ptr("pointerup", 1, 0, 100, 10);
    expect(seen.map(([type, d]) => `${type} ${d.phase} ${d.scale}`)).toEqual([
      "talos:pinch start 1",
      "talos:pinch move 2",
      "talos:pinch end 2",
    ]);
  });

  test("sets touch-action while active and restores it on dispose", () => {
    expect(el.style.touchAction).toBe("none");
    dispose();
    expect(el.style.touchAction).toBe("");
    dispose = () => {};
  });
});
