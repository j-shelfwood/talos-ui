import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FormControl, fireValueChange } from "./form";
import { define } from "./register";

// happy-dom ships no ElementInternals, so the contract is tested against a
// recording internals stub and the lifecycle callbacks a browser would call.
type Fake = {
  formValue: unknown;
  validity: { flags: ValidityStateFlags; message?: string; anchor?: HTMLElement } | null;
  setFormValue(v: unknown): void;
  setValidity(flags: ValidityStateFlags, message?: string, anchor?: HTMLElement): void;
};
const internals = new WeakMap<HTMLElement, Fake>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = proto.attachInternals;
beforeAll(() => {
  proto.attachInternals = function (this: HTMLElement) {
    const fake: Fake = {
      formValue: undefined,
      validity: null,
      setFormValue(v) { this.formValue = v; },
      setValidity(flags, message, anchor) { this.validity = { flags, message, anchor }; },
    };
    internals.set(this, fake);
    return fake;
  };
});
afterAll(() => {
  if (saved === undefined) delete proto.attachInternals;
  else proto.attachInternals = saved;
});

/** A minimal control: submits its `value` attribute, required means non-empty. */
class ProbeControl extends FormControl {
  renders = 0;
  static get observedAttributes() { return ["value"]; }
  get value(): string { return this.getAttribute("value") ?? ""; }
  set value(v: string) { this.setAttribute("value", v); }
  connectedCallback(): void {
    super.connectedCallback();
    this.render();
  }
  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }
  protected render(): void {
    this.renders++;
    this.setFormValue(this.value || null);
    this.setValidity(this.hasAttribute("required") && !this.value ? { valueMissing: true } : {}, "Pick one", this);
  }
  blocked(): boolean { return this.isDisabled(); }
}
define("talos-form-probe", ProbeControl);

const mount = (attrs = `value="b"`) => {
  document.body.innerHTML = `<form><talos-form-probe name="f" ${attrs}></talos-form-probe></form>`;
  const el = document.querySelector("talos-form-probe") as ProbeControl;
  return { el, fake: () => internals.get(el)! };
};

describe("FormControl", () => {
  test("is form-associated and reflects name and disabled", () => {
    expect((ProbeControl as unknown as { formAssociated?: boolean }).formAssociated).toBe(true);
    const { el } = mount();
    expect(el.name).toBe("f");
    el.name = "g";
    expect(el.getAttribute("name")).toBe("g");
    el.disabled = true;
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(el.blocked()).toBe(true);
  });

  test("setFormValue reaches ElementInternals", () => {
    const { el, fake } = mount();
    expect(fake().formValue).toBe("b");
    el.value = "";
    expect(fake().formValue).toBeNull();
  });

  test("formResetCallback restores the value attribute at first connect, or removes it", () => {
    const { el, fake } = mount();
    el.value = "c";
    el.formResetCallback();
    expect(el.getAttribute("value")).toBe("b");
    expect(fake().formValue).toBe("b");

    const bare = mount("").el;
    bare.value = "c";
    bare.formResetCallback();
    expect(bare.hasAttribute("value")).toBe(false);
  });

  test("the reset value is the first connect's, not a later reconnect's", () => {
    const { el } = mount();
    el.value = "c";
    const form = el.parentElement!;
    el.remove();
    form.append(el);
    el.formResetCallback();
    expect(el.value).toBe("b");
  });

  test("formStateRestoreCallback sets a string state and ignores others", () => {
    const { el } = mount();
    el.formStateRestoreCallback("c");
    expect(el.value).toBe("c");
    el.formStateRestoreCallback(new FormData());
    expect(el.value).toBe("c");
  });

  test("formDisabledCallback sets the form-disabled state and re-renders", () => {
    const { el } = mount();
    const before = el.renders;
    el.formDisabledCallback(true);
    expect(el.blocked()).toBe(true);
    expect(el.renders).toBe(before + 1);
    el.formDisabledCallback(false);
    expect(el.blocked()).toBe(false);
  });

  test("setValidity passes flags, message and anchor; no flags clears it", () => {
    const { el, fake } = mount(`required value=""`);
    expect(fake().validity).toEqual({ flags: { valueMissing: true }, message: "Pick one", anchor: el });
    el.value = "a";
    expect(fake().validity!.flags).toEqual({});
    expect(fake().validity!.message).toBeUndefined();
  });

  test("form, validity, validationMessage, willValidate, checkValidity and reportValidity read ElementInternals", () => {
    const { el, fake } = mount();
    const validity = { valid: false } as ValidityState;
    const form = el.parentElement as HTMLFormElement;
    Object.assign(fake(), {
      form, validity, validationMessage: "Pick one", willValidate: true,
      checkValidity: () => false, reportValidity: () => false,
    });
    expect(el.form).toBe(form);
    expect(el.validity).toBe(validity);
    expect(el.validationMessage).toBe("Pick one");
    expect(el.willValidate).toBe(true);
    expect(el.checkValidity()).toBe(false);
    expect(el.reportValidity()).toBe(false);
  });

  test("constructs without attachInternals", () => {
    const stub = proto.attachInternals;
    delete proto.attachInternals;
    try {
      if ("attachInternals" in HTMLElement.prototype) return; // engine has a native one
      const { el } = mount();
      expect(el.value).toBe("b");
      el.value = "c";
      el.formDisabledCallback(true);
      expect(el.blocked()).toBe(true);
    } finally {
      proto.attachInternals = stub;
    }
  });
});

describe("fireValueChange", () => {
  test("fires bubbling native input and change, then composed talos:change with the detail", () => {
    document.body.innerHTML = `<div id="outer"><span id="el"></span></div>`;
    const el = document.getElementById("el")!;
    const seen: { type: string; bubbles: boolean; composed: boolean; detail?: unknown }[] = [];
    for (const type of ["input", "change", "talos:change"]) {
      document.getElementById("outer")!.addEventListener(type, (e) =>
        seen.push({ type, bubbles: e.bubbles, composed: e.composed, ...(e instanceof CustomEvent ? { detail: e.detail } : {}) }),
      );
    }
    fireValueChange(el, { value: "x" });
    expect(seen).toEqual([
      { type: "input", bubbles: true, composed: true },
      { type: "change", bubbles: true, composed: false },
      { type: "talos:change", bubbles: true, composed: true, detail: { value: "x" } },
    ]);
  });
});
