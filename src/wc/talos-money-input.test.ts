import { describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosMoneyInput } from "./talos-money-input";

const internals = stubInternals();
define("talos-money-input", TalosMoneyInput);

function mount(attrs: string) {
  document.body.innerHTML = `<form><talos-money-input name="price" label="Price" ${attrs}></talos-money-input></form>`;
  const el = document.querySelector("talos-money-input") as TalosMoneyInput;
  const root = el.shadowRoot!;
  const input = root.querySelector("input")!;
  const affixes = [...root.querySelectorAll<HTMLElement>(".affix")];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
  const commit = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  };
  return { el, input, affixes, buttons, commit, form: () => internals(el).formValue };
}

describe("<talos-money-input>", () => {
  test("shows the amount to the currency's minor unit, grouped, with a leading symbol in en", () => {
    const { input, affixes, form } = mount(`value="12345.5" currency="USD" locale="en"`);
    expect(input.value).toBe("12,345.50");
    expect(affixes.map((a) => [a.hidden, a.textContent])).toEqual([[false, "$"], [true, ""]]);
    expect(form()).toBe("12345.5");
    expect(input.getAttribute("aria-valuetext")).toBe("$ 12,345.50");
  });

  test("puts the symbol after the amount where the locale does, and reads its typed text", () => {
    const { el, input, affixes, commit, form } = mount(`currency="EUR" locale="de"`);
    expect(affixes[1].textContent).toBe("€");
    expect(affixes[0].hidden).toBe(true);
    commit("1.234,567");
    expect(el.value).toBe("1234.57");
    expect(input.value).toBe("1.234,57");
    expect(form()).toBe("1234.57");
  });

  test("a zero-decimal currency rounds to whole units", () => {
    const { el, commit } = mount(`currency="JPY" locale="ja"`);
    commit("1500.6");
    expect(el.value).toBe("1501");
  });

  test("the stepper shows only with a step attribute; precision overrides the minor unit", () => {
    expect(mount(`currency="EUR"`).buttons.every((b) => b.hidden)).toBe(true);
    const { buttons, input, el } = mount(`currency="EUR" locale="en" step="0.05" precision="3" value="1"`);
    expect(buttons.every((b) => !b.hidden)).toBe(true);
    buttons[1].click();
    expect(el.value).toBe("1.05");
    expect(input.value).toBe("1.050");
  });

  test("changing the currency re-renders the symbol", () => {
    const { el, affixes } = mount(`currency="EUR" locale="en" value="1"`);
    el.setAttribute("currency", "GBP");
    expect(affixes[0].textContent).toBe("£");
  });

  test("a pasted amount with its symbol or code is read", () => {
    const { el, commit } = mount(`currency="USD" locale="en" value="5"`);
    commit("$1,234.50");
    expect(el.value).toBe("1234.5");
    commit("USD 12");
    expect(el.value).toBe("12");
    commit("US$ 7.25");
    expect(el.value).toBe("7.25");
  });
});
