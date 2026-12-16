import { describe, expect, test } from "bun:test";
import { define } from "./register";
import { passwordScore, TalosPasswordField } from "./talos-password-field";

define("talos-password-field", TalosPasswordField);

function mount(html = `<talos-password-field strength><input class="talos-input" type="password" name="pw"></talos-password-field>`) {
  document.body.innerHTML = `<form>${html}</form>`;
  const el = document.querySelector("talos-password-field") as TalosPasswordField;
  const root = el.shadowRoot!;
  const input = el.querySelector("input")!;
  const reveal = root.querySelector<HTMLButtonElement>("[part=reveal]")!;
  const caps = root.querySelector<HTMLElement>("[part=caps]")!;
  const meter = root.querySelector<HTMLElement>("[part=strength]")!;
  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return { el, root, input, reveal, caps, meter, type };
}

describe("passwordScore", () => {
  test.each([
    ["", -1],
    ["abc", 0],
    ["abcdefgh", 0], // a sequence costs a point
    ["kitchens", 1],
    ["kitchen-sink", 2],
    ["kitchen-Sink", 3],
    ["kitchen-Sink-42x", 4],
    ["correct-Horse-battery-9", 4],
    ["aaaaaaaaaaaaaaaaaa", 2],
  ])("%p scores %p", (text, score) => {
    expect(passwordScore(text)).toBe(score);
  });
});

describe("<talos-password-field>", () => {
  test("the reveal button switches the input type and its pressed state and name", () => {
    const { el, input, reveal } = mount();
    let detail: unknown;
    el.addEventListener("talos:change", (e) => (detail = (e as CustomEvent).detail));
    expect([reveal.getAttribute("aria-pressed"), reveal.getAttribute("aria-label")]).toEqual(["false", "Show password"]);
    reveal.click();
    expect(input.type).toBe("text");
    expect([reveal.getAttribute("aria-pressed"), reveal.getAttribute("aria-label")]).toEqual(["true", "Hide password"]);
    expect(detail).toEqual({ revealed: true });
    reveal.click();
    expect(input.type).toBe("password");
  });

  test("a form submit hides a revealed password", () => {
    const { el, input } = mount();
    el.revealed = true;
    expect(input.type).toBe("text");
    input.form!.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(input.type).toBe("password");
    expect(el.revealed).toBe(false);
  });

  test("the Caps Lock hint follows the modifier state and hides on blur", () => {
    const { input, caps } = mount();
    const key = (on: boolean) => {
      const e = new KeyboardEvent("keydown", { key: "A" });
      Object.defineProperty(e, "getModifierState", { value: (k: string) => k === "CapsLock" && on });
      input.dispatchEvent(e);
    };
    expect(caps.hidden).toBe(true);
    key(true);
    expect(caps.hidden).toBe(false);
    expect(caps.getAttribute("role")).toBe("status");
    expect(caps.textContent).toBe("Caps Lock is on");
    key(false);
    expect(caps.hidden).toBe(true);
    key(true);
    input.dispatchEvent(new Event("blur"));
    expect(caps.hidden).toBe(true);
  });

  test("the strength meter tracks the typed text with a word, a bar count and a band", () => {
    const { el, root, meter, type } = mount();
    expect(meter.hidden).toBe(true);
    type("kitchen-Sink");
    expect(meter.hidden).toBe(false);
    const bars = root.querySelector("[role=meter]")!;
    expect(bars.getAttribute("aria-valuenow")).toBe("3");
    expect(bars.getAttribute("aria-valuetext")).toBe("Good");
    expect(root.querySelectorAll(".bar[data-on]").length).toBe(3);
    expect(meter.style.getPropertyValue("--_band")).toBe("var(--_nominal)");
    expect(el.getAttribute("data-strength")).toBe("3");
    type("abc");
    expect(root.querySelector("[part=word]")!.textContent).toBe("Very weak");
    expect(meter.style.getPropertyValue("--_band")).toBe("var(--_critical)");
    el.setAttribute("strength-labels", "Te kort,Zwak,Matig,Goed,Sterk");
    expect(root.querySelector("[part=word]")!.textContent).toBe("Te kort");
  });

  test("without the strength flag no meter shows", () => {
    const { meter, type } = mount(`<talos-password-field><input type="password"></talos-password-field>`);
    type("kitchen-Sink-42x");
    expect(meter.hidden).toBe(true);
  });

  test("creates a native password input from its own attributes when none is given", async () => {
    document.body.innerHTML = `<form><talos-password-field name="secret" autocomplete="new-password" required></talos-password-field></form>`;
    const el = document.querySelector("talos-password-field") as TalosPasswordField;
    await Promise.resolve();
    const input = el.querySelector("input")!;
    expect(el.querySelectorAll("input").length).toBe(1);
    expect(input.type).toBe("password");
    expect(input.className).toBe("talos-input");
    expect([input.name, input.getAttribute("autocomplete"), input.required]).toEqual(["secret", "new-password", true]);
    expect(el.input).toBe(input);
    expect(new FormData(input.form!).get("secret")).toBe("");
  });

  test("a given input is adopted, never preceded by a created one; disabled disables the reveal button", async () => {
    const { el, reveal, input } = mount(`<talos-password-field><input type="password" disabled></talos-password-field>`);
    await Promise.resolve();
    expect(el.querySelectorAll("input").length).toBe(1);
    expect(el.input).toBe(input);
    expect(reveal.disabled).toBe(true);
    reveal.click();
    expect(input.type).toBe("password");
  });
});
