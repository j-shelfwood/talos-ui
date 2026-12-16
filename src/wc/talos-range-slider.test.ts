import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-range-slider>", async () => {
  const { define } = await import("./register");
  const { TalosRangeSlider } = await import("./talos-range-slider");
  define("talos-range-slider", TalosRangeSlider);
  type RS = InstanceType<typeof TalosRangeSlider>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="40,60"`) => {
    document.body.innerHTML = `<talos-range-slider name="r" label="Band" ${attrs}></talos-range-slider>`;
    const el = document.querySelector("talos-range-slider") as RS;
    const root = el.shadowRoot!;
    const thumb = (t: "low" | "high") => root.querySelector<HTMLElement>(`[data-thumb="${t}"]`)!;
    const key = (t: "low" | "high", k: string) => thumb(t).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const track = root.querySelector<HTMLElement>('[part="track"]')!;
    track.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 10, right: 200, bottom: 10, x: 0, y: 0, toJSON() {} });
    const pointer = (type: string, clientX: number, target: Element = track) =>
      target.dispatchEvent(new PointerEvent(type, { clientX, bubbles: true, cancelable: true, pointerId: 1 }));
    const changes: unknown[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail));
    return { el, root, thumb, key, pointer, changes };
  };

  test("two sliders, each bounded by the other thumb", () => {
    const { thumb, root } = mount();
    expect(thumb("low").getAttribute("role")).toBe("slider");
    expect([thumb("low").getAttribute("aria-valuemin"), thumb("low").getAttribute("aria-valuemax")]).toEqual(["0", "60"]);
    expect([thumb("high").getAttribute("aria-valuemin"), thumb("high").getAttribute("aria-valuemax")]).toEqual(["40", "100"]);
    expect(thumb("low").getAttribute("aria-label")).toBe("Minimum");
    expect(root.querySelector('[part="group"]')!.getAttribute("aria-label")).toBe("Band");
  });

  test("keys move one thumb; it stops at the other thumb", () => {
    const { el, key, changes } = mount(`value="40,45" step="5"`);
    key("low", "ArrowRight");
    expect(el.value).toBe("45,45");
    key("low", "ArrowRight");
    expect(el.value).toBe("45,45");
    key("high", "End");
    expect(el.high).toBe(100);
    key("low", "Home");
    expect(el.low).toBe(0);
    expect(changes).toEqual([
      { low: 45, high: 45, value: "45,45" },
      { low: 45, high: 100, value: "45,100" },
      { low: 0, high: 100, value: "0,100" },
    ]);
  });

  test("a track press takes the nearer thumb there and drags it", () => {
    const { el, pointer, thumb, root } = mount();
    pointer("pointerdown", 140); // 70: nearer the high thumb (60)
    expect(el.value).toBe("40,70");
    pointer("pointermove", 190);
    expect(el.high).toBe(95);
    pointer("pointermove", 20); // cannot pass the low thumb
    expect(el.value).toBe("40,40");
    pointer("pointerup", 20);
    pointer("pointermove", 200);
    expect(el.value).toBe("40,40");
    pointer("pointerdown", 10); // 5: the low thumb
    expect(el.low).toBe(5);
    expect(root.activeElement).toBe(thumb("low"));
  });

  test("submits low then high under one name; reversed or missing values normalise", () => {
    const { el } = mount(`value="80,20" min="10"`);
    expect(el.value).toBe("20,80");
    expect((internals(el).formValue as FormData).getAll("r")).toEqual(["20", "80"]);
    el.removeAttribute("value");
    expect(el.value).toBe("10,100");
  });

  test("the readout and announced text use format and unit", () => {
    const { thumb, root } = mount(`value="12000,34000" max="50000" step="1000" unit="m" locale="en-US"`);
    expect(thumb("high").getAttribute("aria-valuetext")).toBe("34,000 m");
    expect(root.querySelector('[part="readout"]')!.textContent).toBe("12,000 m34,000 m");
  });

  test("disabled ignores keys and pointer, thumbs leave the tab order", () => {
    const { el, key, pointer, thumb } = mount();
    el.disabled = true;
    key("low", "ArrowRight");
    pointer("pointerdown", 0);
    expect(el.value).toBe("40,60");
    expect(thumb("low").tabIndex).toBe(-1);
  });
});
