import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-pin>", async () => {
  const { define } = await import("./register");
  const { TalosPin } = await import("./talos-pin");
  define("talos-pin", TalosPin);
  type P = InstanceType<typeof TalosPin>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `name="pinned" value="run-42" label="Pin nightly backup"`, inner = "") => {
    document.body.innerHTML = `<form><talos-pin ${attrs}>${inner}</talos-pin></form>`;
    const el = document.querySelector("talos-pin") as P;
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="button"]')!;
    const events: string[] = [];
    const details: unknown[] = [];
    for (const t of ["input", "change", "talos:change"])
      el.addEventListener(t, (e) => {
        events.push(t);
        if (t === "talos:change") details.push((e as CustomEvent).detail);
      });
    return { el, button, events, details, fake: () => internals(el) };
  };

  test("a press pins: aria-pressed, the attribute, the form value and talos:change", () => {
    const { el, button, events, details, fake } = mount();
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Pin nightly backup");
    expect(fake().formValue).toBe(null);
    button.click();
    expect(el.pinned).toBe(true);
    expect(el.hasAttribute("pinned")).toBe(true);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(fake().formValue).toBe("run-42");
    expect(events).toEqual(["input", "change", "talos:change"]);
    expect(details).toEqual([{ pinned: true, value: "run-42" }]);
    button.click();
    expect(el.pinned).toBe(false);
    expect(fake().formValue).toBe(null);
    expect(details.at(-1)).toEqual({ pinned: false, value: "run-42" });
  });

  test("setting pinned from outside renders without an event", () => {
    const { el, button, events } = mount();
    el.pinned = true;
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(events).toEqual([]);
  });

  test("disabled (own or fieldset) refuses the press", () => {
    const { el, button, events } = mount(`disabled`);
    expect(button.disabled).toBe(true);
    el.toggle();
    expect(el.pinned).toBe(false);
    el.removeAttribute("disabled");
    el.formDisabledCallback(true);
    expect(button.disabled).toBe(true);
    expect(events).toEqual([]);
  });

  test("a form reset restores the first pinned state; a restore reads the saved state", () => {
    const { el, button, fake } = mount(`pinned name="p"`);
    expect(fake().formValue).toBe("on");
    button.click();
    expect(el.pinned).toBe(false);
    el.formResetCallback();
    expect(el.pinned).toBe(true);
    el.formStateRestoreCallback("");
    expect(el.pinned).toBe(false);
    el.formStateRestoreCallback("pinned");
    expect(el.pinned).toBe(true);
  });

  test("slot text names the button when there is no label; with neither the name is Pin", async () => {
    const { button } = mount(``, "Pinned");
    await new Promise((r) => setTimeout(r, 0));
    expect(button.hasAttribute("aria-label")).toBe(false);
    expect(mount(``).button.getAttribute("aria-label")).toBe("Pin");
  });

  test("a property set before upgrade reaches the setter", () => {
    const el = document.createElement("talos-pin-late") as P;
    (el as unknown as { pinned: boolean }).pinned = true;
    define("talos-pin-late", class extends TalosPin {});
    document.body.append(el);
    expect(el.hasAttribute("pinned")).toBe(true);
    expect(el.shadowRoot!.querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
  });
});
