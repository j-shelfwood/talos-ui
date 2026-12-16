import { describe, expect, test } from "bun:test";
import { entries, fakeInternals } from "../../test/dom/internals";
import { define } from "./register";
import { TalosTagInput } from "./talos-tag-input";

const internals = fakeInternals();
define("talos-tag-input", TalosTagInput);

function mount(attrs = `value="ops,nightly"`) {
  document.body.innerHTML = `<form><talos-tag-input name="labels" label="Labels" ${attrs}></talos-tag-input></form>`;
  const el = document.querySelector("talos-tag-input") as TalosTagInput & { formResetCallback(): void };
  const root = el.shadowRoot!;
  const input = root.querySelector("input")!;
  const chips = () => [...root.querySelectorAll<HTMLElement>(".chip")];
  const key = (k: string, target: HTMLElement = root.activeElement as HTMLElement ?? input) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const type = (text: string) => {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  const details: unknown[] = [];
  el.addEventListener("talos:change", (e) => details.push((e as CustomEvent).detail));
  return { el, root, input, chips, key, type, details, form: () => entries(internals(el).formValue) };
}

describe("<talos-tag-input>", () => {
  test("renders a chip per tag with a named remove button; submits one entry per tag", () => {
    const { chips, form, root } = mount();
    expect(chips().map((c) => c.dataset.tag)).toEqual(["ops", "nightly"]);
    expect(chips()[0].querySelector("button")!.getAttribute("aria-label")).toBe("Remove ops");
    expect(root.querySelector("[role=list]")!.getAttribute("aria-label")).toBe("Labels");
    expect(form()).toEqual([["labels", "ops"], ["labels", "nightly"]]);
  });

  test("Enter adds the typed text; a repeat is ignored; the status announces it", () => {
    const { el, input, key, type, details, root } = mount();
    type("release ");
    key("Enter", input);
    expect(el.value).toEqual(["ops", "nightly", "release"]);
    expect(input.value).toBe("");
    expect(details).toEqual([{ value: ["ops", "nightly", "release"], added: ["release"] }]);
    expect(root.querySelector("[role=status]")!.textContent).toBe("release added");
    type("ops");
    key("Enter", input);
    expect(details).toHaveLength(1);
  });

  test("a comma ends the tag; a paste splits on commas and new lines, keeping the tail", () => {
    const { el, input, type } = mount(`value=""`);
    type("alpha,");
    expect(el.value).toEqual(["alpha"]);
    const e = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(e, "clipboardData", { value: { getData: () => "beta\ngamma, del" } });
    input.dispatchEvent(e);
    expect(el.value).toEqual(["alpha", "beta", "gamma"]);
    expect(input.value).toBe("del");
    input.dispatchEvent(new Event("blur"));
    expect(el.value).toEqual(["alpha", "beta", "gamma", "del"]);
  });

  test("Backspace in an empty field removes the last tag", () => {
    const { el, input, key, details } = mount();
    input.focus();
    key("Backspace", input);
    expect(el.value).toEqual(["ops"]);
    expect(details.at(-1)).toEqual({ value: ["ops"], removed: ["nightly"] });
  });

  test("Left from the field start walks the chips; Delete removes the focused chip; Right returns", () => {
    const { el, root, input, chips, key } = mount(`value="a,b,c"`);
    input.focus();
    key("ArrowLeft", input);
    expect(root.activeElement).toBe(chips()[2]);
    key("ArrowLeft");
    expect((root.activeElement as HTMLElement).dataset.tag).toBe("b");
    key("Delete");
    expect(el.value).toEqual(["a", "c"]);
    expect((root.activeElement as HTMLElement).dataset.tag).toBe("c");
    key("ArrowRight");
    expect(root.activeElement).toBe(input);
  });

  test("the remove button removes its tag", () => {
    const { el, chips } = mount();
    chips()[0].querySelector("button")!.click();
    expect(el.value).toEqual(["nightly"]);
  });

  test("max caps the tags; required reports valueMissing; disabled blocks edits", () => {
    const { el, input, key, type, form } = mount(`value="" max="2" required`);
    expect(internals(el).validity!.flags).toEqual({ valueMissing: true });
    type("a,b,c,");
    expect(el.value).toEqual(["a", "b"]);
    expect(input.readOnly).toBe(true);
    expect(internals(el).validity!.flags).toEqual({});
    el.disabled = true;
    key("Backspace", input);
    expect(el.value).toEqual(["a", "b"]);
    expect(form()).toEqual([]);
  });

  test("value accepts a list or a comma string; addTag / removeTag fire nothing; reset restores", () => {
    const { el, details } = mount();
    el.value = [" x ", "y", "x"];
    expect(el.getAttribute("value")).toBe("x,y");
    expect(el.addTag("z")).toBe(true);
    expect(el.removeTag("x")).toBe(true);
    expect(el.value).toEqual(["y", "z"]);
    expect(details).toEqual([]);
    el.formResetCallback();
    expect(el.value).toEqual(["ops", "nightly"]);
  });

  test("a name set after connect is used for the form entries", () => {
    document.body.innerHTML = `<talos-tag-input value="a,b"></talos-tag-input>`;
    const el = document.querySelector("talos-tag-input") as TalosTagInput;
    expect(internals(el).formValue).toBe(null);
    el.setAttribute("name", "labels");
    expect(entries(internals(el).formValue)).toEqual([["labels", "a"], ["labels", "b"]]);
  });
});
