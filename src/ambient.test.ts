import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../test/dom/frames";
import { installMedia } from "../test/dom/media";
import { initAmbientCursor } from "./ambient";

let frames: ReturnType<typeof installFrames>;
let media: ReturnType<typeof installMedia>;
let dispose: (() => void) | void;
beforeEach(() => {
  frames = installFrames();
  media = installMedia();
  });
afterEach(() => {
  if (typeof dispose === "function") dispose();
  dispose = undefined;
  frames.restore();
  media.restore();
});

const move = (x: number, y: number) =>
  window.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: x, clientY: y }));
const cursorX = (el: HTMLElement) => el.style.getPropertyValue("--talos-cursor-x");

describe("initAmbientCursor", () => {
  test("idle schedules no frame; a move runs frames that stop once settled", () => {
    const target = document.createElement("div");
    dispose = initAmbientCursor({ target, lerp: 0.5 });
    expect(frames.pending).toBe(0);
    move(10, 10);
    expect(frames.pending).toBe(1);
    frames.flush(200);
    expect(frames.pending).toBe(0);
    expect(cursorX(target)).toBe("10.0px");
  });

  test("returns a dispose that removes the listener and cancels the frame", () => {
    const target = document.createElement("div");
    dispose = initAmbientCursor({ target });
    expect(typeof dispose).toBe("function");
    move(10, 10);
    dispose!();
    expect(frames.pending).toBe(0);
    move(300, 300);
    expect(frames.pending).toBe(0);
  });

  test("is idempotent until disposed", () => {
    const a = initAmbientCursor({ target: document.createElement("div") });
    expect(initAmbientCursor()).toBe(a);
    (a as () => void)();
    dispose = initAmbientCursor({ target: document.createElement("div") });
    expect(dispose).not.toBe(a);
  });

  test("reduced motion parks the crosshair and follows no pointer", () => {
    media.flip("(prefers-reduced-motion: reduce)", true);
    const target = document.createElement("div");
    dispose = initAmbientCursor({ target });
    move(10, 10);
    expect(frames.pending).toBe(0);
    expect(cursorX(target)).toBe(`${(window.innerWidth / 2).toFixed(1)}px`);
  });

  test("turning reduced motion on mid-move parks and stops the loop", () => {
    const target = document.createElement("div");
    dispose = initAmbientCursor({ target });
    move(10, 10);
    frames.flush(2);
    media.flip("(prefers-reduced-motion: reduce)", true);
    expect(frames.pending).toBe(0);
    expect(cursorX(target)).toBe(`${(window.innerWidth / 2).toFixed(1)}px`);
  });
});
