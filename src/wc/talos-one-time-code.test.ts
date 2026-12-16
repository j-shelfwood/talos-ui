import { describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosOneTimeCode } from "./talos-one-time-code";

const internals = stubInternals();
define("talos-one-time-code", TalosOneTimeCode);

function mount(attrs = ``) {
  document.body.innerHTML = `<form><talos-one-time-code name="code" ${attrs}></talos-one-time-code></form>`;
  const el = document.querySelector("talos-one-time-code") as TalosOneTimeCode & { formResetCallback(): void };
  const cells = () => [...el.shadowRoot!.querySelectorAll<HTMLInputElement>("input")];
  const active = () => cells().indexOf(el.shadowRoot!.activeElement as HTMLInputElement);
  const type = (i: number, text: string) => {
    const c = cells()[i];
    c.focus();
    c.value = text;
    c.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  const key = (k: string) => (el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const paste = (i: number, text: string) => {
    const e = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(e, "clipboardData", { value: { getData: () => text } });
    cells()[i].dispatchEvent(e);
  };
  const events: string[] = [];
  for (const t of ["input", "change", "talos:change", "talos:complete"]) document.body.addEventListener(t, () => events.push(t));
  return { el, cells, active, type, key, paste, events, fake: () => internals(el) };
}

describe("<talos-one-time-code>", () => {
  test("renders N labelled cells in a named group; the first carries one-time-code autofill", () => {
    const { el, cells } = mount();
    expect(cells()).toHaveLength(6);
    expect(cells()[0].autocomplete).toBe("one-time-code");
    expect(cells()[1].autocomplete).toBe("off");
    expect(cells()[2].getAttribute("aria-label")).toBe("Character 3 of 6");
    expect(cells()[0].inputMode).toBe("numeric");
    const group = el.shadowRoot!.querySelector("[role=group]")!;
    expect(group.getAttribute("aria-label")).toBe("One-time code");
  });

  test("typing fills a cell and advances; the last fires talos:complete", () => {
    const { el, type, active, events, fake } = mount();
    type(0, "1");
    expect(active()).toBe(1);
    for (const [i, d] of [[1, "2"], [2, "3"], [3, "4"], [4, "5"]] as const) type(i, d);
    expect(events.includes("talos:complete")).toBe(false);
    type(5, "6");
    expect(el.value).toBe("123456");
    expect(fake().formValue).toBe("123456");
    expect(events.slice(-4)).toEqual(["input", "change", "talos:change", "talos:complete"]);
    expect(active()).toBe(5);
  });

  test("characters outside the mode are dropped; alphanumeric upper-cases", () => {
    const { el, type } = mount();
    type(0, "a");
    expect(el.value).toBe("");
    el.setAttribute("mode", "alphanumeric");
    type(0, "x");
    expect(el.value).toBe("X");
  });

  test("a paste fills every cell from the focused one; a full code fills from the first", () => {
    const { el, paste, active } = mount();
    paste(0, "12-34");
    expect(el.value).toBe("1234");
    expect(active()).toBe(4);
    paste(4, "987654");
    expect(el.value).toBe("987654");
  });

  test("autofill of the whole code into the first cell spreads it", () => {
    const { el, type } = mount();
    type(0, "246810");
    expect(el.value).toBe("246810");
  });

  test("retyping a filled cell replaces its character", () => {
    const { el, type } = mount(`value="1234"`);
    type(1, "29");
    expect(el.value).toBe("1934");
  });

  test("Backspace clears the previous cell from an empty one, or the cell itself", () => {
    const { el, cells, key, active } = mount(`value="1234"`);
    cells()[4].focus();
    key("Backspace");
    expect(el.value).toBe("123");
    expect(active()).toBe(3);
    cells()[1].focus();
    key("Backspace");
    expect(el.value).toBe("13");
    expect(active()).toBe(1);
  });

  test("arrows move between filled cells; a cell past the first empty one is not reachable", () => {
    const { cells, key, active } = mount(`value="12"`);
    cells()[0].focus();
    key("ArrowRight");
    key("ArrowRight");
    key("ArrowRight");
    expect(active()).toBe(2);
    key("Home");
    expect(active()).toBe(0);
    key("End");
    expect(active()).toBe(2);
    cells()[5].focus();
    expect(active()).toBe(2);
    expect(cells().map((c) => c.tabIndex)).toEqual([0, 0, 0, -1, -1, -1]);
  });

  test("required: valueMissing while empty, tooShort while incomplete; the edge waits for a failed submit", () => {
    const { el, type, fake } = mount(`required`);
    expect(fake().flags).toEqual({ valueMissing: true });
    type(0, "1");
    expect(fake().flags).toEqual({ tooShort: true });
    expect(el.hasAttribute("data-user-invalid")).toBe(false);
    el.dispatchEvent(new Event("invalid"));
    expect(el.hasAttribute("data-user-invalid")).toBe(true);
    type(1, "23456");
    expect(fake().flags).toEqual({});
  });

  test("length is clamped; disabled blocks input; reset restores", () => {
    const { el, cells, type } = mount(`length="40" value="12"`);
    expect(cells()).toHaveLength(12);
    el.disabled = true;
    expect(cells().every((c) => c.disabled)).toBe(true);
    el.disabled = false;
    type(2, "3");
    el.formResetCallback();
    expect(el.value).toBe("12");
  });

  test("a character outside the mode typed into a filled cell changes nothing and keeps focus", () => {
    const { el, type, active } = mount(`value="12"`);
    type(0, "1a");
    expect(el.value).toBe("12");
    expect(active()).toBe(0);
  });

  test("remove() detaches the element (the inherited Element.remove, not a cell deletion)", () => {
    const { el } = mount(`value="123"`);
    el.remove();
    expect(el.isConnected).toBe(false);
    expect(document.querySelector("talos-one-time-code")).toBeNull();
    expect(el.value).toBe("123");
  });
});
