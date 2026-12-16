import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { fitRect } from "./talos-crop";

const internals = stubInternals();

describe("fitRect", () => {
  test("holds the box inside the image and above the minimum", () => {
    expect(fitRect({ x: -50, y: 900, width: 300, height: 300 }, 1000, 1000, 16, null)).toEqual({ x: 0, y: 700, width: 300, height: 300 });
    expect(fitRect({ x: 10, y: 10, width: 2, height: 5000 }, 1000, 500, 16, null)).toEqual({ x: 10, y: 0, width: 16, height: 500 });
  });
  test("an aspect lock fits the ratio inside the requested box; anchors keep the far edges put", () => {
    expect(fitRect({ x: 0, y: 0, width: 800, height: 800 }, 1000, 1000, 16, 16 / 9)).toEqual({ x: 0, y: 0, width: 800, height: 450 });
    const r = fitRect({ x: 100, y: 100, width: 400, height: 400 }, 1000, 1000, 16, 2, { right: true, bottom: true });
    expect(r).toEqual({ x: 100, y: 300, width: 400, height: 200 });
  });
});

describe("<talos-crop>", async () => {
  const { define } = await import("./register");
  const { TalosCrop } = await import("./talos-crop");
  define("talos-crop", TalosCrop);
  type C = InstanceType<typeof TalosCrop>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `width="1000" height="500"`) => {
    document.body.innerHTML = `<talos-crop name="crop" label="Thumbnail" ${attrs}><img alt=""></talos-crop>`;
    const el = document.querySelector("talos-crop") as C;
    const root = el.shadowRoot!;
    const frame = root.querySelector<HTMLElement>('[part="frame"]')!;
    const box = root.querySelector<HTMLElement>('[part="box"]')!;
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 250, right: 500, bottom: 250, x: 0, y: 0, toJSON() {} });
    const key = (k: string, o: KeyboardEventInit = {}) => box.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
    const p = (type: string, x: number, y: number, target: Element = frame) =>
      target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1 }));
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => {
      const d = (e as CustomEvent).detail;
      changes.push(`${d.x} ${d.y} ${d.width} ${d.height}`);
    });
    return { el, root, frame, box, key, p, changes };
  };

  test("the default box is centred at 80 %, drawn in percent of the frame, named and submitted in source pixels", () => {
    const { el, box } = mount();
    expect(el.rect).toEqual({ x: 100, y: 50, width: 800, height: 400 });
    expect(box.style.left).toBe("10.000%");
    expect(box.style.width).toBe("80.000%");
    expect(box.getAttribute("aria-label")).toBe("Thumbnail: 800 by 400 pixels at 100, 50");
    expect(box.getAttribute("aria-roledescription")).toBe("crop area");
    expect(internals(el).formValue).toBe("100 50 800 400");
  });

  test("arrows nudge by 1 % (Shift 10 %), clamped at the image edge; Alt+arrows resize", () => {
    const { el, key, changes } = mount(`width="1000" height="500" value="0 0 200 100"`);
    key("ArrowRight");
    expect(el.rect).toEqual({ x: 10, y: 0, width: 200, height: 100 });
    key("ArrowUp");
    expect(changes.length).toBe(1);
    key("ArrowDown", { shiftKey: true });
    expect(el.rect!.y).toBe(50);
    key("ArrowRight", { altKey: true });
    expect(el.rect).toEqual({ x: 10, y: 50, width: 210, height: 100 });
    expect(el.getAttribute("value")).toBe("10 50 210 100");
  });

  test("the aspect lock holds while resizing from the keyboard", () => {
    const { el, key } = mount(`width="1600" height="900" aspect="16/9" value="0 0 320 180"`);
    key("ArrowRight", { altKey: true });
    expect(el.rect).toEqual({ x: 0, y: 0, width: 336, height: 189 });
    key("ArrowDown", { altKey: true });
    expect(el.rect!.width / el.rect!.height).toBeCloseTo(16 / 9, 2);
  });

  test("drag inside moves the box; a corner handle resizes; a press outside draws a new box", () => {
    const { el, box, p, root } = mount(`width="1000" height="500" value="100 100 200 100"`);
    // Frame is drawn at half scale: 1 px on screen = 2 source px.
    p("pointerdown", 100, 75, box);
    p("pointermove", 150, 100);
    p("pointerup", 150, 100);
    expect(el.rect).toEqual({ x: 200, y: 150, width: 200, height: 100 });
    const se = root.querySelector('[data-edge="se"]')!;
    p("pointerdown", 200, 125, se);
    p("pointermove", 250, 150);
    p("pointerup", 250, 150);
    expect(el.rect).toEqual({ x: 200, y: 150, width: 300, height: 150 });
    const nw = root.querySelector('[data-edge="nw"]')!;
    p("pointerdown", 100, 75, nw);
    p("pointermove", 125, 100);
    p("pointerup", 125, 100);
    expect(el.rect).toEqual({ x: 250, y: 200, width: 250, height: 100 });
    p("pointerdown", 400, 200);
    p("pointermove", 450, 240);
    p("pointerup", 450, 240);
    expect(el.rect).toEqual({ x: 800, y: 400, width: 100, height: 80 });
  });

  test("no source size is no rectangle: the box hides, nothing is submitted, required flags it", () => {
    const { el, box } = mount(`required`);
    expect(el.rect).toBeNull();
    expect(box.hidden).toBe(true);
    expect(internals(el).formValue).toBeNull();
    expect(internals(el).flags.valueMissing).toBe(true);
  });

  test("disabled ignores keys and pointer", () => {
    const { el, key, p, box } = mount(`width="1000" height="500" value="0 0 200 100" disabled`);
    key("ArrowRight");
    p("pointerdown", 50, 25, box);
    p("pointermove", 100, 50);
    expect(el.rect).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(box.tabIndex).toBe(-1);
  });
});
