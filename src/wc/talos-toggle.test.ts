import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { parseToggleOptions } from "./parse";

// happy-dom 21 ships no ElementInternals: no attachInternals, and neither
// FormData nor form.reset() look at custom elements. So the form contract is
// tested against a recording internals stub and the lifecycle callbacks a
// browser would call.
type Fake = { formValue: unknown; state?: unknown; setFormValue(v: unknown, s?: unknown): void };
const internals = new WeakMap<HTMLElement, Fake>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = proto.attachInternals;
beforeAll(() => {
  proto.attachInternals = function (this: HTMLElement) {
    const fake: Fake = { formValue: undefined, setFormValue(v, s) { this.formValue = v; this.state = s; } };
    internals.set(this, fake);
    return fake;
  };
});
afterAll(() => {
  if (saved === undefined) delete proto.attachInternals;
  else proto.attachInternals = saved;
});

describe("parseToggleOptions", () => {
  test("parses value-only tokens as matching labels", () => {
    expect(parseToggleOptions("day,week")).toEqual([
      { value: "day", label: "day" },
      { value: "week", label: "week" },
    ]);
  });

  test("splits value:label pairs on the first colon only", () => {
    expect(parseToggleOptions("1h:1 Hour,ops:OPS:PRIMARY")).toEqual([
      { value: "1h", label: "1 Hour" },
      { value: "ops", label: "OPS:PRIMARY" },
    ]);
  });

  test("ignores blank tokens", () => {
    expect(parseToggleOptions("alpha, , beta")).toEqual([
      { value: "alpha", label: "alpha" },
      { value: "beta", label: "beta" },
    ]);
  });
});

describe("<talos-toggle> element", async () => {
  const { define } = await import("./register");
  const { TalosToggle } = await import("./talos-toggle");
  define("talos-toggle", TalosToggle);

  const mount = () => {
    document.body.innerHTML = `<talos-toggle options="a:A,b:B,c:C" value="a"></talos-toggle>`;
    const el = document.body.firstElementChild as InstanceType<typeof TalosToggle>;
    const buttons = () => [...el.shadowRoot!.querySelectorAll("button")];
    return { el, buttons };
  };

  test("a value change keeps the same button elements and moves aria-checked", () => {
    const { el, buttons } = mount();
    const before = buttons();
    el.value = "b";
    const after = buttons();
    expect(after).toHaveLength(3);
    after.forEach((b, i) => expect(b).toBe(before[i]));
    expect(after.map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    expect(after.map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
  });

  test("arrow keys keep focus on the newly selected segment", () => {
    const { el, buttons } = mount();
    let changed = "";
    el.addEventListener("talos:change", (e) => (changed = (e as CustomEvent).detail.value));
    buttons()[0].focus();
    buttons()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(changed).toBe("b");
    expect(el.shadowRoot!.activeElement).toBe(buttons()[1]);
  });

  test("a user selection fires bubbling native input and change before talos:change; a value set does not", () => {
    const { el, buttons } = mount();
    const seen: string[] = [];
    for (const type of ["input", "change", "talos:change"]) {
      document.body.addEventListener(type, () => seen.push(`${type}:${el.value}`));
    }
    buttons()[2].click();
    expect(seen).toEqual(["input:c", "change:c", "talos:change:c"]);
    el.value = "a";
    buttons()[0].click();
    expect(seen).toHaveLength(3);
  });

  test("changing options rebuilds the buttons", () => {
    const { el, buttons } = mount();
    const before = buttons()[0];
    el.setAttribute("options", "a:A,z:Z");
    expect(buttons()).toHaveLength(2);
    expect(buttons()[0]).not.toBe(before);
  });

  test("disabled blocks click and keyboard selection", () => {
    const { el, buttons } = mount();
    el.disabled = true;
    expect(buttons().every((b) => b.disabled)).toBe(true);
    buttons()[2].click();
    buttons()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(el.value).toBe("a");
    el.disabled = false;
    buttons()[2].click();
    expect(el.value).toBe("c");
  });

  test("the selected segment has an inverted focus ring", () => {
    const { el } = mount();
    const css = el.shadowRoot!.querySelector("style")!.textContent!;
    expect(css).toMatch(/button\[aria-checked="true"\]:focus-visible, button\[aria-pressed="true"\]:focus-visible\s*\{\s*outline-color:\s*var\(--_on-fg\)/);
  });
});

describe("<talos-toggle> form association", async () => {
  const { define } = await import("./register");
  const { TalosToggle } = await import("./talos-toggle");
  define("talos-toggle", TalosToggle);


  type Toggle = InstanceType<typeof TalosToggle> & {
    formResetCallback(): void;
    formDisabledCallback(d: boolean): void;
    formStateRestoreCallback(s: unknown): void;
  };
  const mountInForm = (attrs = `value="b"`) => {
    document.body.innerHTML = `<form><talos-toggle name="range" options="a:A,b:B,c:C" ${attrs}></talos-toggle></form>`;
    const el = document.querySelector("talos-toggle") as Toggle;
    const buttons = () => [...el.shadowRoot!.querySelectorAll("button")];
    return { el, buttons, form: () => internals.get(el)!.formValue };
  };

  test("is form-associated and exposes name", () => {
    expect((TalosToggle as unknown as { formAssociated?: boolean }).formAssociated).toBe(true);
    const { el } = mountInForm();
    expect((el as unknown as { name: string }).name).toBe("range");
  });

  test("the form value equals value and follows every change", () => {
    const { el, buttons, form } = mountInForm();
    expect(form()).toBe("b");
    buttons()[2].click();
    expect(form()).toBe("c");
    el.value = "a";
    expect(form()).toBe("a");
  });

  test("no value attribute submits the first option", () => {
    const { form } = mountInForm("");
    expect(form()).toBe("a");
  });

  test("formResetCallback restores the initial value attribute", () => {
    const { el, buttons, form } = mountInForm();
    buttons()[0].click();
    expect(el.value).toBe("a");
    el.formResetCallback();
    expect(el.value).toBe("b");
    expect(form()).toBe("b");
  });

  test("formStateRestoreCallback restores a saved value", () => {
    const { el, form } = mountInForm();
    el.formStateRestoreCallback("c");
    expect(el.value).toBe("c");
    expect(form()).toBe("c");
  });

  test("formDisabledCallback(true) blocks interaction like disabled", () => {
    const { el, buttons } = mountInForm();
    el.formDisabledCallback(true);
    expect(buttons().every((b) => b.disabled)).toBe(true);
    buttons()[2].click();
    buttons()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(el.value).toBe("b");
    el.formDisabledCallback(false);
    expect(buttons().every((b) => !b.disabled)).toBe(true);
    buttons()[2].click();
    expect(el.value).toBe("c");
  });

  test("constructs without attachInternals", () => {
    const stub = proto.attachInternals;
    delete proto.attachInternals;
    const had = "attachInternals" in HTMLElement.prototype;
    try {
      if (had) return; // engine has a native one; nothing to guard here
      document.body.innerHTML = `<talos-toggle options="a,b" value="b"></talos-toggle>`;
      const el = document.querySelector("talos-toggle") as Toggle;
      expect(el.value).toBe("b");
    } finally {
      proto.attachInternals = stub;
    }
  });
});

describe("<talos-toggle> property upgrade", async () => {
  const { define } = await import("./register");
  const { TalosToggle } = await import("./talos-toggle");
  define("talos-toggle", TalosToggle);

  test("an own value property set before connect is applied on connect", () => {
    const el = document.createElement("talos-toggle") as InstanceType<typeof TalosToggle>;
    el.setAttribute("options", "a,b,c");
    Object.defineProperty(el, "value", { value: "c", writable: true, configurable: true, enumerable: true });
    document.body.replaceChildren(el);
    expect(Object.prototype.hasOwnProperty.call(el, "value")).toBe(false);
    expect(el.getAttribute("value")).toBe("c");
    expect(el.shadowRoot!.querySelector('[aria-checked="true"]')!.textContent).toBe("c");
  });
  test("own disabled and name properties set before connect reach their attributes", () => {
    const el = document.createElement("talos-toggle") as InstanceType<typeof TalosToggle>;
    el.setAttribute("options", "a,b");
    Object.defineProperty(el, "disabled", { value: true, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(el, "name", { value: "mode", writable: true, configurable: true, enumerable: true });
    document.body.replaceChildren(el);
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(el.getAttribute("name")).toBe("mode");
  });
});

describe("<talos-toggle multiple> (toggle group)", async () => {
  const { define } = await import("./register");
  const { TalosToggle } = await import("./talos-toggle");
  define("talos-toggle", TalosToggle);


  const mount = (attrs = `value="b"`) => {
    document.body.innerHTML = `<talos-toggle multiple name="ch" options="a:A,b:B,c:C" ${attrs}></talos-toggle>`;
    const el = document.querySelector("talos-toggle") as InstanceType<typeof TalosToggle>;
    const buttons = () => [...el.shadowRoot!.querySelectorAll("button")];
    const key = (k: string) => {
      const t = (el.shadowRoot!.activeElement as HTMLElement) ?? buttons()[0];
      t.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    };
    return { el, buttons, key, fake: () => internals.get(el)! };
  };

  test("renders toggle buttons in a group, pressed state from the value list", () => {
    const { el, buttons } = mount(`value="c,a"`);
    expect(el.shadowRoot!.querySelector(".group")!.getAttribute("role")).toBe("group");
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "true"]);
    expect(buttons().every((b) => !b.hasAttribute("role"))).toBe(true);
    expect(el.values).toEqual(["a", "c"]);
    expect(el.value).toBe("a,c");
  });

  test("no value means nothing pressed (not the first option)", () => {
    const { el, buttons, fake } = mount("");
    expect(el.values).toEqual([]);
    expect(buttons().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false"]);
    expect(fake().formValue).toBeNull();
  });

  test("a click flips one option and announces the whole set", () => {
    const { el, buttons } = mount();
    const seen: unknown[] = [];
    el.addEventListener("talos:change", (e) => seen.push((e as CustomEvent).detail));
    buttons()[2].click();
    expect(el.values).toEqual(["b", "c"]);
    buttons()[1].click();
    expect(el.values).toEqual(["c"]);
    expect(seen).toEqual([{ value: "b,c", values: ["b", "c"] }, { value: "c", values: ["c"] }]);
  });

  test("arrows move focus without changing the value; Space flips the focused option", () => {
    const { el, buttons, key } = mount();
    buttons()[0].focus();
    key("ArrowRight");
    key("ArrowRight");
    expect(el.shadowRoot!.activeElement).toBe(buttons()[2]);
    expect(buttons().map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    expect(el.values).toEqual(["b"]);
    key(" ");
    expect(el.values).toEqual(["b", "c"]);
    key("Home");
    key("Enter");
    expect(el.values).toEqual(["a", "b", "c"]);
  });

  test("submits one entry per pressed option, with the list as restore state", () => {
    const { buttons, fake } = mount();
    buttons()[0].click();
    const data = fake().formValue as FormData;
    expect(data.getAll("ch")).toEqual(["a", "b"]);
    expect(fake().state).toBe("a,b");
  });

  test("dropping multiple returns to a single-select radiogroup", () => {
    const { el, buttons } = mount(`value="b"`);
    el.multiple = false;
    expect(el.shadowRoot!.querySelector(".group")!.getAttribute("role")).toBe("radiogroup");
    expect(buttons().map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });
});
