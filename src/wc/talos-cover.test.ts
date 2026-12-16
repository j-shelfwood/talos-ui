import { afterEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosCover } from "./talos-cover";

afterEach(() => {
  document.body.innerHTML = "";
});
const parts = (el: Element) => ({
  cover: el.shadowRoot!.querySelector('[part="cover"]') as HTMLElement,
  content: el.shadowRoot!.querySelector('[part="content"]') as HTMLElement,
});
const key = (target: EventTarget, k: string) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true }));

describe("<talos-cover>", () => {
  test("covered: the content is inert and the cover is a named, focusable button", async () => {
    document.body.innerHTML = `<talos-cover><span slot="cover">Reveal window</span><p>T-0 14:32</p></talos-cover>`;
    const el = document.querySelector("talos-cover")!;
    await new Promise((r) => setTimeout(r, 0));
    const { cover, content } = parts(el);
    expect(content.inert).toBe(true);
    expect(cover.getAttribute("role")).toBe("button");
    expect(cover.tabIndex).toBe(0);
    expect(cover.getAttribute("aria-expanded")).toBe("false");
    expect(cover.hasAttribute("aria-label")).toBe(false);
  });

  test("Enter slides it open, moves focus into the content and fires talos:open; Escape closes and returns focus", () => {
    document.body.innerHTML = `<talos-cover from="up"><span slot="cover">Reveal</span><p>secret</p></talos-cover>`;
    const el = document.querySelector("talos-cover") as TalosCover;
    const { cover, content } = parts(el);
    const seen: string[] = [];
    el.addEventListener("talos:open", () => seen.push("open"));
    el.addEventListener("talos:close", () => seen.push("close"));
    expect(el.style.getPropertyValue("--_slide")).toBe("translateY(-101%)");
    key(cover, "Enter");
    expect(el.open).toBe(true);
    expect(el.hasAttribute("open")).toBe(true);
    expect(content.inert).toBe(false);
    expect(cover.inert).toBe(true);
    expect(el.shadowRoot!.activeElement).toBe(content);
    key(content, "Escape");
    expect(el.open).toBe(false);
    expect(el.shadowRoot!.activeElement).toBe(cover);
    expect(seen).toEqual(["open", "close"]);
  });

  test("a click opens it; setting .open from script changes state without an event; no cover text falls back to the label", () => {
    document.body.innerHTML = `<talos-cover label="Show key"><p>sk_live</p></talos-cover>`;
    const el = document.querySelector("talos-cover") as TalosCover;
    const { cover } = parts(el);
    expect(cover.getAttribute("aria-label")).toBe("Show key");
    let events = 0;
    el.addEventListener("talos:open", () => events++);
    el.open = true;
    expect(cover.getAttribute("aria-expanded")).toBe("true");
    expect(events).toBe(0);
    el.open = false;
    cover.click();
    expect(el.open).toBe(true);
    expect(events).toBe(1);
  });
});
