import { describe, expect, test } from "bun:test";
import { fakeInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosNumberPad } from "./talos-number-pad";

const internals = fakeInternals();
define("talos-number-pad", TalosNumberPad);

function mount(attrs = ``) {
  document.body.innerHTML = `<form><talos-number-pad name="qty" ${attrs}></talos-number-pad></form>`;
  const el = document.querySelector("talos-number-pad") as TalosNumberPad;
  const root = el.shadowRoot!;
  const keys = [...root.querySelectorAll<HTMLButtonElement>(".key")];
  const btn = (k: string) => keys.find((b) => b.dataset.key === k)!;
  const press = (...ks: string[]) => ks.forEach((k) => btn(k).click());
  const key = (k: string, target: Element = root.activeElement ?? keys[0]) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
  const details: unknown[] = [];
  const submits: unknown[] = [];
  el.addEventListener("talos:change", (e) => details.push((e as CustomEvent).detail));
  el.addEventListener("talos:submit", (e) => submits.push((e as CustomEvent).detail));
  return { el, root, keys, btn, press, key, details, submits, readout: root.querySelector("output")!, form: () => internals(el).formValue };
}

describe("<talos-number-pad>", () => {
  test("renders twelve keys in a named group; clear and enter carry names", () => {
    const { keys, btn, root, readout } = mount();
    expect(keys.map((k) => k.dataset.key)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "enter"]);
    expect(btn("clear").getAttribute("aria-label")).toBe("Clear");
    expect(btn("enter").getAttribute("aria-label")).toBe("Enter");
    expect(root.querySelector("[role=group]")!.getAttribute("aria-label")).toBe("Number pad");
    expect(readout.textContent).toBe("0");
    expect(readout.hasAttribute("data-empty")).toBe(true);
  });

  test("digits append and fire talos:change; clear empties; enter submits", () => {
    const { el, press, details, submits, readout, form } = mount(`locale="en"`);
    press("1", "2", "0", "4", "5");
    expect(el.value).toBe("12045");
    expect(readout.textContent).toBe("12,045");
    expect(form()).toBe("12045");
    expect(details.at(-1)).toEqual({ value: 12045 });
    press("enter");
    expect(submits).toEqual([{ value: 12045 }]);
    press("clear");
    expect(el.value).toBe("");
    expect(details.at(-1)).toEqual({ value: null });
    expect(form()).toBe(null);
  });

  test("a digit past max or max-length is refused and marked unavailable; a leading zero is dropped", () => {
    const { el, press, btn, details } = mount(`max="50" max-length="2"`);
    press("0", "4");
    expect(el.value).toBe("4");
    press("9");
    expect(el.value).toBe("49");
    press("1");
    expect(el.value).toBe("49");
    el.value = "5";
    expect(btn("1").getAttribute("aria-disabled")).toBe("true");
    expect(btn("0").getAttribute("aria-disabled")).toBe("false");
    expect(details).toHaveLength(3);
  });

  test("typed digits, Backspace and Escape work with focus anywhere in the pad", () => {
    const { el, keys, key } = mount();
    keys[4].focus();
    key("7");
    key("3");
    expect(el.value).toBe("73");
    key("Backspace");
    expect(el.value).toBe("7");
    key("Escape");
    expect(el.value).toBe("");
  });

  test("one tab stop; arrows move through the 3 × 4 grid, Home / End to the ends", () => {
    const { root, keys, key } = mount();
    expect(keys.map((k) => k.tabIndex).filter((t) => t === 0)).toHaveLength(1);
    keys[0].focus();
    key("ArrowRight");
    expect((root.activeElement as HTMLElement).dataset.key).toBe("2");
    key("ArrowDown");
    key("ArrowDown");
    key("ArrowDown");
    expect((root.activeElement as HTMLElement).dataset.key).toBe("0");
    key("ArrowDown");
    expect((root.activeElement as HTMLElement).dataset.key).toBe("0");
    key("End");
    expect((root.activeElement as HTMLElement).dataset.key).toBe("enter");
    expect(keys.map((k) => k.tabIndex).indexOf(0)).toBe(11);
    key("Home");
    expect((root.activeElement as HTMLElement).dataset.key).toBe("1");
  });

  test("disabled blocks keys; required reports valueMissing", () => {
    const { el, press, key, keys } = mount(`required`);
    expect(internals(el).validity!.flags).toEqual({ valueMissing: true });
    press("3");
    expect(internals(el).validity!.flags).toEqual({});
    el.disabled = true;
    press("4");
    key("5", keys[0]);
    expect(el.value).toBe("3");
    expect(keys.every((k) => k.disabled)).toBe(true);
  });
});
