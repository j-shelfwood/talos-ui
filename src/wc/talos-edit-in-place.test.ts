import { describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosEditInPlace } from "./talos-edit-in-place";

const internals = stubInternals();
define("talos-edit-in-place", TalosEditInPlace);

function mount(attrs = `value="Nightly backup"`) {
  document.body.innerHTML = `<form><talos-edit-in-place name="title" label="Run name" ${attrs}></talos-edit-in-place></form>`;
  const el = document.querySelector("talos-edit-in-place") as TalosEditInPlace & { formResetCallback(): void };
  const root = el.shadowRoot!;
  const button = root.querySelector<HTMLButtonElement>("[part=display]")!;
  const input = root.querySelector("input")!;
  const key = (k: string) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  const events: string[] = [];
  const details: unknown[] = [];
  for (const t of ["input", "change", "talos:change"]) document.body.addEventListener(t, () => events.push(t));
  el.addEventListener("talos:change", (e) => details.push((e as CustomEvent).detail));
  return { el, root, button, input, key, type, events, details, form: () => internals(el).formValue };
}

describe("<talos-edit-in-place>", () => {
  test("at rest is a button naming the value and the action; submits the text", () => {
    const { el, button, form } = mount();
    expect(button.textContent).toBe("Nightly backup, Edit Run name");
    expect(el.editing).toBe(false);
    expect(form()).toBe("Nightly backup");
  });

  test("activating opens the field with the value selected and focused", () => {
    const { el, root, button, input } = mount();
    button.click();
    expect(el.editing).toBe(true);
    expect(el.hasAttribute("editing")).toBe(true);
    expect(input.value).toBe("Nightly backup");
    expect(root.activeElement).toBe(input);
    expect(input.getAttribute("aria-label")).toBe("Run name");
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 14]);
  });

  test("Enter commits, fires input, change, talos:change, and returns focus to the button", () => {
    const { el, root, button, key, type, events, details, form } = mount();
    button.click();
    type("Weekly backup");
    expect(events).toEqual([]);
    key("Enter");
    expect(el.value).toBe("Weekly backup");
    expect(el.editing).toBe(false);
    expect(root.activeElement).toBe(button);
    expect(events).toEqual(["input", "change", "talos:change"]);
    expect(details).toEqual([{ value: "Weekly backup", previous: "Nightly backup" }]);
    expect(form()).toBe("Weekly backup");
  });

  test("Esc reverts without an event", () => {
    const { el, button, key, type, events } = mount();
    button.click();
    type("Something else");
    key("Escape");
    expect(el.value).toBe("Nightly backup");
    expect(el.editing).toBe(false);
    expect(events).toEqual([]);
  });

  test("blur commits; an unchanged commit fires nothing", () => {
    const { el, button, input, type, key, events } = mount();
    button.click();
    key("Enter");
    expect(events).toEqual([]);
    button.click();
    type("Renamed");
    input.dispatchEvent(new Event("blur"));
    expect(el.value).toBe("Renamed");
    expect(el.editing).toBe(false);
    expect(events).toEqual(["input", "change", "talos:change"]);
  });

  test("a blank commit on a required element reverts; the placeholder shows for an empty value", () => {
    const { el, button, key, type } = mount(`value="x" required`);
    button.click();
    type("   ");
    key("Enter");
    expect(el.value).toBe("x");
    el.removeAttribute("required");
    el.value = "";
    expect(button.querySelector(".text")!.textContent).toBe("Untitled");
    expect(button.hasAttribute("data-empty")).toBe(true);
  });

  test("disabled cannot open and closes an open field; reset restores the value", () => {
    const { el, button, key, type } = mount();
    button.click();
    type("Changed");
    key("Enter");
    el.disabled = true;
    expect(button.disabled).toBe(true);
    el.edit();
    expect(el.editing).toBe(false);
    el.disabled = false;
    el.editing = true;
    el.disabled = true;
    expect(el.editing).toBe(false);
    el.formResetCallback();
    expect(el.value).toBe("Nightly backup");
  });

  test("maxlength reaches the input", () => {
    const { input } = mount(`maxlength="12"`);
    expect(input.maxLength).toBe(12);
  });
});
