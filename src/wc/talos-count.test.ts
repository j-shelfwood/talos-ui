import { afterEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosCount } from "./talos-count";

const mount = (attrs: string): TalosCount => {
  document.body.innerHTML = `<button class="talos-button" aria-label="Inbox">✉ <talos-count ${attrs}></talos-count></button>`;
  return document.querySelector("talos-count") as TalosCount;
};
const shown = (el: HTMLElement) => el.querySelector("[aria-hidden]")?.textContent ?? null;
const spoken = (el: HTMLElement) => el.querySelector(":not([aria-hidden])")?.textContent?.trim() ?? null;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("<talos-count>", () => {
  test("shows the count and speaks it with its noun", () => {
    const el = mount('value="7" label="unread" locale="en"');
    expect(shown(el)).toBe("7");
    expect(spoken(el)).toBe("7 unread");
    expect(el.hasAttribute("data-empty")).toBe(false);
  });

  test("caps the figure at max (default 99) but speaks the full count", () => {
    const el = mount('value="12800" label="unread" locale="en"');
    expect(shown(el)).toBe("99+");
    expect(spoken(el)).toBe("12,800 unread");
    expect(el.hasAttribute("data-capped")).toBe(true);
    el.setAttribute("max", "9");
    expect(shown(el)).toBe("9+");
    el.value = 9;
    expect(shown(el)).toBe("9");
    expect(el.hasAttribute("data-capped")).toBe(false);
  });

  test("zero and no data hide it; show-zero shows 0; never a fabricated 0", () => {
    const el = mount('value="0"');
    expect(el.hasAttribute("data-empty")).toBe(true);
    expect(el.childNodes.length).toBe(0);
    el.toggleAttribute("show-zero", true);
    expect(shown(el)).toBe("0");
    el.value = null;
    expect(el.hasAttribute("value")).toBe(false);
    expect(el.hasAttribute("data-empty")).toBe(true);
    el.setAttribute("value", "abc");
    expect(el.hasAttribute("data-empty")).toBe(true);
  });

  test("tone takes the severity vocabulary; unknown reads neutral", () => {
    const el = mount('value="3" tone="crit"');
    expect(el.getAttribute("data-tone")).toBe("critical");
    el.setAttribute("tone", "purple");
    expect(el.getAttribute("data-tone")).toBe("idle");
    el.removeAttribute("tone");
    expect(el.hasAttribute("data-tone")).toBe(false);
  });

  test("a value property set before connect is applied", () => {
    const pre = document.createElement("talos-count") as TalosCount;
    pre.value = 5;
    document.body.append(pre);
    expect(shown(pre)).toBe("5");
  });
});
