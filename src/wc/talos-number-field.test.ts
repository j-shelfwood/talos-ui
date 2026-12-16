import { describe, expect, test } from "bun:test";
import { fakeInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosNumberField } from "./talos-number-field";

const internals = fakeInternals();
define("talos-number-field", TalosNumberField);

type Field = TalosNumberField & { formResetCallback(): void };

function mount(attrs = `value="5" min="0" max="10"`) {
  document.body.innerHTML = `<form><talos-number-field name="qty" label="Quantity" ${attrs}></talos-number-field></form>`;
  const el = document.querySelector("talos-number-field") as Field;
  const root = el.shadowRoot!;
  const input = root.querySelector("input")!;
  const [dec, inc] = [...root.querySelectorAll<HTMLButtonElement>("button")];
  const events: string[] = [];
  for (const t of ["input", "change", "talos:change"]) {
    document.body.addEventListener(t, (e) => events.push(`${t}:${e instanceof CustomEvent ? String(e.detail.value) : el.value}`));
  }
  const key = (k: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  return { el, input, dec, inc, events, key, type, form: () => internals(el).formValue };
}

describe("<talos-number-field>", () => {
  test("renders an APG spinbutton with its bounds, value and label", () => {
    const { input, dec, inc } = mount();
    expect(input.getAttribute("role")).toBe("spinbutton");
    expect(input.getAttribute("aria-valuenow")).toBe("5");
    expect(input.getAttribute("aria-valuemin")).toBe("0");
    expect(input.getAttribute("aria-valuemax")).toBe("10");
    expect(input.getAttribute("aria-label")).toBe("Quantity");
    expect(input.value).toBe("5");
    expect([dec.tabIndex, inc.tabIndex]).toEqual([-1, -1]);
    expect([dec.getAttribute("aria-label"), inc.getAttribute("aria-label")]).toEqual(["Decrease", "Increase"]);
  });

  test("the input is the first focusable node, so delegatesFocus lands on it", () => {
    const { el, input } = mount();
    expect(el.shadowRoot!.querySelector("input, button")).toBe(input);
  });

  test("Up / Down step, Page Up / Down step ten, Home / End go to the bounds", () => {
    const { el, key } = mount(`value="5" min="0" max="100"`);
    key("ArrowUp");
    expect(el.value).toBe("6");
    key("ArrowDown");
    key("ArrowDown");
    expect(el.value).toBe("4");
    key("PageUp");
    expect(el.value).toBe("14");
    key("End");
    expect(el.value).toBe("100");
    key("ArrowUp");
    expect(el.value).toBe("100");
    key("Home");
    expect(el.value).toBe("0");
  });

  test("a nudge snaps to the step grid that starts at min, without float drift", () => {
    const { el, key, input } = mount(`value="0.3" min="0.1" step="0.25"`);
    key("ArrowUp");
    expect(el.value).toBe("0.6");
    key("ArrowUp");
    expect(el.value).toBe("0.85");
    expect(input.value).toBe("0.85");
  });

  test("typed text commits on Enter, clamped, with input, change, talos:change once", () => {
    const { el, input, events, type, key, form } = mount();
    type("42");
    expect(events).toEqual([]);
    key("Enter");
    expect(el.value).toBe("10");
    expect(input.value).toBe("10");
    expect(events).toEqual(["input:10", "change:10", "talos:change:10"]);
    expect(form()).toBe("10");
  });

  test("Esc reverts typed text; unreadable text reverts on commit; blank clears", () => {
    const { el, input, type, key, events, form } = mount();
    type("7");
    key("Escape");
    expect(input.value).toBe("5");
    type("abc");
    input.dispatchEvent(new Event("change"));
    expect(el.value).toBe("5");
    expect(input.value).toBe("5");
    type("  ");
    key("Enter");
    expect(el.value).toBe("");
    expect(el.hasAttribute("value")).toBe(false);
    expect(form()).toBe(null);
    expect(events.at(-1)).toBe("talos:change:null");
  });

  test("reads and writes the number in the element's locale", () => {
    const { el, input, type, key } = mount(`locale="nl" value="12345.5" precision="1"`);
    expect(input.value).toBe("12.345,5");
    type("2.500,25");
    key("Enter");
    expect(el.value).toBe("2500.3");
    expect(input.value).toBe("2500,3");
    type("7.5");
    key("Enter");
    expect(el.value).toBe("7.5");
  });

  test("the step buttons step once on click and disable at the bounds", () => {
    const { el, inc, dec } = mount(`value="9" min="0" max="10"`);
    inc.click();
    expect(el.value).toBe("10");
    expect(inc.disabled).toBe(true);
    dec.click();
    expect(el.value).toBe("9");
    expect(inc.disabled).toBe(false);
  });

  test("holding a step button repeats until release", async () => {
    const { el, inc } = mount(`value="0" min="0" max="1000"`);
    inc.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true, cancelable: true }));
    expect(el.value).toBe("1");
    await Bun.sleep(400 + 60 * 4);
    const held = Number(el.value);
    expect(held).toBeGreaterThanOrEqual(3);
    inc.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    inc.click(); // the click that ends the press does not step again
    expect(Number(el.value)).toBe(held);
    await Bun.sleep(150);
    expect(Number(el.value)).toBe(held);
  });

  test("a step from no value starts at 0 clamped into the bounds", () => {
    const { el, key } = mount(`min="3" max="9"`);
    key("ArrowUp");
    expect(el.value).toBe("3");
  });

  test("required and empty reports valueMissing; the danger edge waits for a user change", () => {
    const { el, type, key } = mount(`required`);
    expect(internals(el).validity!.flags).toEqual({ valueMissing: true });
    expect(internals(el).validity!.message).toBe("Enter a number.");
    expect(el.hasAttribute("data-user-invalid")).toBe(false);
    type("3");
    key("Enter");
    expect(internals(el).validity!.flags).toEqual({});
    type("");
    key("Enter");
    expect(el.hasAttribute("data-user-invalid")).toBe(true);
  });

  test("readonly and disabled block every change", () => {
    const { el, key, inc } = mount(`value="5" readonly`);
    key("ArrowUp");
    inc.click();
    expect(el.value).toBe("5");
    el.removeAttribute("readonly");
    el.disabled = true;
    key("ArrowUp");
    inc.click();
    expect(el.value).toBe("5");
  });

  test("form reset restores the initial value; a property set before connect is applied", () => {
    const { el, key, form } = mount();
    key("ArrowUp");
    el.formResetCallback();
    expect(el.value).toBe("5");
    expect(form()).toBe("5");
    const late = document.createElement("talos-number-field") as Field;
    Object.defineProperty(late, "value", { value: "8", writable: true, configurable: true, enumerable: true });
    document.body.append(late);
    expect(late.getAttribute("value")).toBe("8");
    late.stepDown(3);
    expect(late.valueAsNumber).toBe(5);
  });
});
