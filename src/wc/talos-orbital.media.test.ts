import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { installMedia } from "../../test/dom/media";
import { define } from "./register";
import { TalosOrbital } from "./talos-orbital";

define("talos-orbital", TalosOrbital);

const RM = "(prefers-reduced-motion: reduce)";
let frames: ReturnType<typeof installFrames>;
let media: ReturnType<typeof installMedia>;
beforeEach(() => {
  frames = installFrames();
  media = installMedia();
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
  media.restore();
});

describe("<talos-orbital> shared helpers", () => {
  test("subscribes to reduced-motion changes while connected only", () => {
    const el = document.createElement("talos-orbital");
    document.body.append(el);
    expect(media.listenerCount(RM)).toBe(1);
    el.remove();
    expect(media.listenerCount(RM)).toBe(0);
    document.body.append(el);
    expect(media.listenerCount(RM)).toBe(1);
  });

  test("`nodes` set as an own property before upgrade is applied on connect", () => {
    const el = document.createElement("talos-orbital") as TalosOrbital;
    const nodes = [{ id: "a", ring: 1, value: 10, load: 0.5, rate: 0, label: "a" }];
    Object.defineProperty(el, "nodes", { value: nodes, writable: true, configurable: true, enumerable: true });
    document.body.append(el);
    expect(Object.prototype.hasOwnProperty.call(el, "nodes")).toBe(false);
    expect(el.nodes.map((n) => n.id)).toEqual(["a"]);
    expect(el.shadowRoot!.querySelector('[role="option"][data-id="a"]')).not.toBeNull();
  });
});

describe("<talos-orbital> reflecting properties before upgrade", () => {
  test("`selected` set as an own property before upgrade reaches the attribute", () => {
    const el = document.createElement("talos-orbital") as TalosOrbital;
    Object.defineProperty(el, "selected", { value: "n1", writable: true, configurable: true, enumerable: true });
    document.body.append(el);
    expect(el.getAttribute("selected")).toBe("n1");
  });
});
