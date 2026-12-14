import { afterEach, describe, expect, test } from "bun:test";
import { placeAnchored, releaseAnchor, supportsAnchor } from "./anchor";

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

/** A trigger and a box with fixed rects (happy-dom has no layout). */
function mount(triggerRect: DOMRect, boxRect: DOMRect) {
  document.body.innerHTML = `<button id="t">open</button><div id="b"></div>`;
  const trigger = document.getElementById("t")!;
  const box = document.getElementById("b")!;
  trigger.getBoundingClientRect = () => triggerRect;
  box.getBoundingClientRect = () => boxRect;
  return { trigger, box };
}

const opts = { placement: "bottom-start" as const, gap: 8, margin: 8, name: "--talos-popover-1" };

describe("supportsAnchor", () => {
  // happy-dom's global CSS is a getter that returns a fresh object per read, so the stub replaces the global.
  const saved = Object.getOwnPropertyDescriptor(globalThis, "CSS")!;
  const stubSupports = (supports: (q: string) => boolean) =>
    Object.defineProperty(globalThis, "CSS", { value: { supports }, configurable: true });
  afterEach(() => {
    Object.defineProperty(globalThis, "CSS", saved);
  });

  test("needs both anchor-name and position-area", () => {
    stubSupports((q) => q.startsWith("anchor-name"));
    expect(supportsAnchor()).toBe(false);
    stubSupports(() => true);
    expect(supportsAnchor()).toBe(true);
  });
});

describe("placeAnchored with CSS anchor positioning", () => {
  test("names the trigger and anchors the box with the placement's area, fallbacks and gap margin", () => {
    const { trigger, box } = mount(rect(100, 100, 80, 24), rect(100, 132, 200, 100));
    const side = placeAnchored(box, trigger, { ...opts, css: true });
    expect(side).toBe("bottom");
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("--talos-popover-1");
    expect(box.style.getPropertyValue("position-anchor")).toBe("--talos-popover-1");
    expect(box.style.getPropertyValue("position-area")).toBe("block-end span-inline-end");
    expect(box.style.getPropertyValue("position-try-fallbacks")).toBe("flip-block, flip-inline, flip-block flip-inline");
    expect(box.style.getPropertyValue("margin-block-start")).toBe("8px");
  });

  test("a new placement moves the gap margin to the side facing the trigger", () => {
    const { trigger, box } = mount(rect(400, 100, 80, 24), rect(488, 100, 200, 100));
    placeAnchored(box, trigger, { ...opts, css: true });
    const side = placeAnchored(box, trigger, { ...opts, placement: "end", css: true });
    expect(side).toBe("right");
    expect(box.style.getPropertyValue("margin-block-start")).toBe("");
    expect(box.style.getPropertyValue("margin-inline-start")).toBe("8px");
    expect(box.style.getPropertyValue("position-area")).toBe("inline-end span-block-end");
  });

  test("a trigger that already has an anchor-name keeps it and the box anchors to it", () => {
    const { trigger, box } = mount(rect(100, 100, 80, 24), rect(100, 132, 200, 100));
    trigger.style.setProperty("anchor-name", "--own");
    placeAnchored(box, trigger, { ...opts, css: true });
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("--own");
    expect(box.style.getPropertyValue("position-anchor")).toBe("--own");
  });
});

describe("placeAnchored without CSS anchor positioning", () => {
  test("sets left/top from place.ts and returns its side", () => {
    const { trigger, box } = mount(rect(100, 100, 80, 24), rect(0, 0, 200, 100));
    const side = placeAnchored(box, trigger, { ...opts, css: false });
    expect(side).toBe("bottom");
    expect(box.style.left).toBe("100px");
    expect(box.style.top).toBe("132px");
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("");
  });

  test("flips to the top when the viewport has no room below", () => {
    const { trigger, box } = mount(rect(100, innerHeight - 40, 80, 24), rect(0, 0, 200, 100));
    expect(placeAnchored(box, trigger, { ...opts, css: false })).toBe("top");
    expect(box.style.top).toBe(`${innerHeight - 40 - 8 - 100}px`);
  });
});

describe("releaseAnchor", () => {
  test("removes the anchor-name only while it is still the given name", () => {
    const { trigger } = mount(rect(0, 0, 1, 1), rect(0, 0, 1, 1));
    trigger.style.setProperty("anchor-name", "--other");
    releaseAnchor(trigger, "--talos-popover-1");
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("--other");
    releaseAnchor(trigger, "");
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("--other");
    releaseAnchor(trigger, "--other");
    expect(trigger.style.getPropertyValue("anchor-name")).toBe("");
  });
});
