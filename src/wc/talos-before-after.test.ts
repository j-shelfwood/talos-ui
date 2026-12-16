import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-before-after>", async () => {
  const { define } = await import("./register");
  const { TalosBeforeAfter } = await import("./talos-before-after");
  define("talos-before-after", TalosBeforeAfter);

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = "") => {
    document.body.innerHTML = `<talos-before-after name="cmp" ${attrs}>
      <img slot="before" width="800" height="400" alt=""><img slot="after" alt=""></talos-before-after>`;
    const el = document.querySelector("talos-before-after")!;
    const root = el.shadowRoot!;
    const frame = root.querySelector<HTMLElement>('[part="frame"]')!;
    const handle = root.querySelector<HTMLElement>('[part="handle"]')!;
    frame.getBoundingClientRect = () => ({ left: 100, top: 0, width: 400, height: 200, right: 500, bottom: 200, x: 100, y: 0, toJSON() {} });
    const key = (k: string) => handle.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const pointer = (type: string, x: number) =>
      frame.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 50, bubbles: true, cancelable: true, pointerId: 1 }));
    const changes: number[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, frame, handle, key, pointer, changes };
  };

  test("the divider is a slider at 50% by default, the after layer clipped to it, the frame at the before picture's ratio", () => {
    const { el, frame, handle } = mount();
    expect(el.value).toBe(50);
    expect(handle.getAttribute("role")).toBe("slider");
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    expect(handle.getAttribute("aria-valuetext")).toBe("50% before, 50% after");
    expect(handle.getAttribute("aria-label")).toBe("Before and after");
    expect(frame.style.getPropertyValue("--_at")).toBe("50.00%");
    expect(frame.style.getPropertyValue("--_ratio")).toBe("2");
    expect(internals(el).formValue).toBe("50");
  });

  test("keys move the divider and announce each change", () => {
    const { el, key, changes } = mount(`step="5"`);
    key("ArrowRight");
    expect(el.value).toBe(55);
    key("Home");
    expect(el.value).toBe(0);
    key("End");
    key("End");
    key("PageDown");
    expect(el.value).toBe(50);
    expect(changes).toEqual([55, 0, 100, 50]);
    expect(el.getAttribute("value")).toBe("50");
  });

  test("a press puts the divider under the pointer, a drag follows, release stops it", () => {
    const { el, pointer, frame } = mount();
    pointer("pointerdown", 200);
    expect(el.value).toBe(25);
    pointer("pointermove", 400);
    expect(el.value).toBe(75);
    expect(frame.style.getPropertyValue("--_at")).toBe("75.00%");
    pointer("pointerup", 400);
    pointer("pointermove", 100);
    expect(el.value).toBe(75);
  });

  test("labels name the sides; disabled ignores input; a form reset restores the first value", () => {
    const { el, root, key, pointer, handle } = mount(`value="30" before-label="v1" after-label="v2"`);
    expect(root.querySelector('[part="before-label"]')!.textContent).toBe("v1");
    expect(handle.getAttribute("aria-valuetext")).toBe("30% v1, 70% v2");
    key("ArrowRight");
    expect(el.value).toBe(31);
    (el as unknown as { formResetCallback(): void }).formResetCallback();
    expect(el.value).toBe(30);
    el.disabled = true;
    key("ArrowRight");
    pointer("pointerdown", 450);
    expect(el.value).toBe(30);
    expect(handle.tabIndex).toBe(-1);
  });

  test("in a right-to-left page ArrowRight still moves the divider right", () => {
    document.documentElement.dir = "rtl";
    try {
      const { el, key, frame } = mount();
      key("ArrowRight");
      expect(el.value).toBe(51);
      expect(frame.style.getPropertyValue("--_at")).toBe("51.00%");
    } finally {
      document.documentElement.dir = "";
    }
  });
});
