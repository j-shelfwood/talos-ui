import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { snap, sliderKey } from "./slider";

const internals = stubInternals();

describe("slider model", () => {
  test("snap clamps and rounds to the step without float residue", () => {
    expect(snap(0.30000000004, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(7, { min: 0, max: 5, step: 0.5 })).toBe(5);
    expect(snap(10, { min: 1, max: 10, step: 4 })).toBe(9);
  });
  test("the APG key table", () => {
    const d = { min: 0, max: 100, step: 5 };
    expect(sliderKey("ArrowRight", 50, d)).toBe(55);
    expect(sliderKey("ArrowRight", 50, d, true)).toBe(45);
    expect(sliderKey("ArrowDown", 50, d)).toBe(45);
    expect(sliderKey("PageUp", 50, d)).toBe(100);
    expect(sliderKey("Home", 50, d)).toBe(0);
    expect(sliderKey("End", 50, d)).toBe(100);
    expect(sliderKey("a", 50, d)).toBeNull();
  });
});

describe("<talos-rating>", async () => {
  const { define } = await import("./register");
  const { TalosRating } = await import("./talos-rating");
  define("talos-rating", TalosRating);
  type R = InstanceType<typeof TalosRating>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="3" max="5"`) => {
    document.body.innerHTML = `<talos-rating name="score" label="Quality" ${attrs}></talos-rating>`;
    const el = document.querySelector("talos-rating") as R;
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part="marks"]')!;
    const marks = () => [...row.querySelectorAll<HTMLElement>('[part="mark"]')];
    const key = (k: string) => row.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const changes: number[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, row, marks, key, changes };
  };

  test("a slider with the score as text; marks fill to the value", () => {
    const { row, marks, el } = mount();
    expect(row.getAttribute("role")).toBe("slider");
    expect(row.getAttribute("aria-valuenow")).toBe("3");
    expect(row.getAttribute("aria-valuemax")).toBe("5");
    expect(row.getAttribute("aria-valuetext")).toBe("3 of 5");
    expect(row.getAttribute("aria-label")).toBe("Quality");
    expect(marks().map((m) => m.dataset.fill ?? "")).toEqual(["full", "full", "full", "", ""]);
    expect(el.shadowRoot!.querySelector('[part="readout"]')!.textContent).toBe("3/5");
  });

  test("not rated reads as such, submits nothing, and required flags it", () => {
    const { row, el } = mount(`required`);
    expect(el.value).toBeNull();
    expect(row.getAttribute("aria-valuetext")).toBe("Not rated");
    expect(internals(el).formValue).toBeNull();
    expect(internals(el).flags.valueMissing).toBe(true);
  });

  test("clicking a mark sets the score and announces it", () => {
    const { el, marks, changes } = mount();
    marks()[4].click();
    expect(el.value).toBe(5);
    expect(el.getAttribute("value")).toBe("5");
    expect(changes).toEqual([5]);
    expect(internals(el).formValue).toBe("5");
  });

  test("with step 0.5 the left half of a mark is the half step", () => {
    const { el, marks } = mount(`value="1" step="0.5"`);
    const m = marks()[2];
    m.getBoundingClientRect = () => ({ left: 100, width: 20, top: 0, height: 20, right: 120, bottom: 20, x: 100, y: 0, toJSON() {} });
    m.dispatchEvent(new MouseEvent("click", { clientX: 104, bubbles: true }));
    expect(el.value).toBe(2.5);
    expect(marks().map((x) => x.dataset.fill ?? "")).toEqual(["full", "full", "half", "", ""]);
    m.dispatchEvent(new MouseEvent("click", { clientX: 116, bubbles: true }));
    expect(el.value).toBe(3);
  });

  test("keys step by `step`, Home clears to zero, End fills", () => {
    const { el, key, changes } = mount(`value="2" step="0.5"`);
    key("ArrowRight");
    expect(el.value).toBe(2.5);
    key("ArrowDown");
    key("ArrowDown");
    expect(el.value).toBe(1.5);
    key("End");
    expect(el.value).toBe(5);
    key("Home");
    expect(el.value).toBe(0);
    expect(changes).toEqual([2.5, 2, 1.5, 5, 0]);
  });

  test("readonly and disabled ignore input; disabled leaves the tab order", () => {
    const { el, row, key, marks } = mount(`value="2" readonly`);
    key("ArrowRight");
    marks()[4].click();
    expect(el.value).toBe(2);
    expect(row.getAttribute("aria-readonly")).toBe("true");
    el.removeAttribute("readonly");
    el.disabled = true;
    key("ArrowRight");
    expect(el.value).toBe(2);
    expect(row.tabIndex).toBe(-1);
  });

  test("max is clamped to ten marks", () => {
    const { marks } = mount(`max="400"`);
    expect(marks()).toHaveLength(10);
  });

  test("form reset restores the first value attribute", () => {
    const { el, marks } = mount();
    marks()[0].click();
    (el as unknown as { formResetCallback(): void }).formResetCallback();
    expect(el.value).toBe(3);
  });
});
