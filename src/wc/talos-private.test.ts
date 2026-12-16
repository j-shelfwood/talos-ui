import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./index";
import type { TalosPrivate } from "./talos-private";

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
async function mount(mode = ""): Promise<{ el: TalosPrivate; btn: HTMLButtonElement; changes: boolean[] }> {
  document.body.innerHTML = `<form><talos-private ${mode}><span class="talos-private__value">€ 12.340,00</span><button data-reveal>Show</button></talos-private></form>`;
  await tick();
  const el = document.querySelector("talos-private") as TalosPrivate;
  const changes: boolean[] = [];
  el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.revealed));
  return { el, btn: el.querySelector("button")!, changes };
}
const key = (b: Element, type: string, k = " ") => b.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

afterEach(() => {
  document.body.innerHTML = "";
});

describe("<talos-private>", () => {
  test("hold (default): revealed only while the pointer is down on the button", async () => {
    const { el, btn, changes } = await mount();
    expect(el.revealed).toBe(false);
    btn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(el.hasAttribute("revealed")).toBe(true);
    btn.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    expect(el.revealed).toBe(false);
    btn.click();
    expect(el.revealed).toBe(false);
    expect(changes).toEqual([true, false]);
    expect(btn.hasAttribute("aria-pressed")).toBe(false);
  });

  test("hold from the keyboard: Space down shows, up hides, nothing submits", async () => {
    const { el, btn } = await mount();
    let submitted = 0;
    document.querySelector("form")!.addEventListener("submit", (e) => (submitted++, e.preventDefault()));
    expect(key(btn, "keydown")).toBe(false);
    expect(el.revealed).toBe(true);
    key(btn, "keyup");
    expect(el.revealed).toBe(false);
    btn.click();
    expect(submitted).toBe(0);
    expect(btn.getAttribute("type")).toBe("button");
  });

  test("toggle: a press flips it, aria-pressed follows, aria-controls names the values", async () => {
    const { el, btn, changes } = await mount('mode="toggle"');
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    btn.click();
    expect(el.revealed).toBe(true);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    btn.click();
    expect(el.revealed).toBe(false);
    expect(changes).toEqual([true, false]);
    const value = el.querySelector(".talos-private__value")!;
    expect(btn.getAttribute("aria-controls")).toBe(value.id);
  });

  test("the CSS masks unrevealed values without colour and keeps their box", () => {
    const css = readFileSync(join(import.meta.dir, "../talos-feedback.css"), "utf8");
    expect(css).toMatch(/talos-private:not\(\[revealed\]\) \.talos-private__value \{[^}]*visibility: hidden/);
    expect(css).toMatch(/talos-private:not\(\[revealed\]\) \.talos-private__value::after \{[^}]*content: "••••••" \/ "hidden";[^}]*visibility: visible/);
  });
});
