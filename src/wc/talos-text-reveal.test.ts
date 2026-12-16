import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { settle } from "../../test/dom/frames";
import "./index";

type IOCallback = (entries: Array<{ isIntersecting: boolean }>) => void;
let observers: Array<{ cb: IOCallback; targets: Element[] }> = [];
const SavedIO = globalThis.IntersectionObserver;
beforeEach(() => {
  observers = [];
  globalThis.IntersectionObserver = class {
    private rec: { cb: IOCallback; targets: Element[] };
    constructor(cb: IOCallback) {
      this.rec = { cb, targets: [] };
      observers.push(this.rec);
    }
    observe(el: Element) {
      this.rec.targets.push(el);
    }
    disconnect() {
      this.rec.targets = [];
    }
  } as unknown as typeof IntersectionObserver;
});
afterEach(() => {
  globalThis.IntersectionObserver = SavedIO;
  document.body.innerHTML = "";
});
const enter = () => observers.filter((o) => o.targets.length).forEach((o) => o.cb([{ isIntersecting: true }]));
const units = (el: Element) => [...el.shadowRoot!.querySelectorAll('[part="unit"]')] as HTMLElement[];

describe("<talos-text-reveal>", () => {
  test("splits the prose into staggered word units, keeps one accessible string, and reveals on entering view", async () => {
    document.body.innerHTML = `<talos-text-reveal step="50" duration="10">Every relay   reports in.</talos-text-reveal>`;
    const el = document.querySelector("talos-text-reveal")!;
    await settle();
    const u = units(el);
    expect(u.map((s) => s.textContent)).toEqual(["Every", "relay", "reports", "in."]);
    expect(u.map((s) => s.style.getPropertyValue("--_i"))).toEqual(["0", "1", "2", "3"]);
    expect(el.shadowRoot!.querySelector('[part="text"]')!.getAttribute("aria-hidden")).toBe("true");
    expect(el.shadowRoot!.querySelector('[part="sr"]')!.textContent).toBe("Every relay reports in.");
    expect(el.hasAttribute("data-revealed")).toBe(false);
    let done = false;
    el.addEventListener("talos:done", () => (done = true));
    enter();
    expect(el.hasAttribute("data-revealed")).toBe(true);
    await new Promise((r) => setTimeout(r, 3 * 50 + 10 + 20));
    expect(done).toBe(true);
  });

  test("with motion off it shows at once, without waiting for the viewport", () => {
    document.body.innerHTML = `<talos-text-reveal static>Held still.</talos-text-reveal>`;
    expect(document.querySelector("talos-text-reveal")!.hasAttribute("data-revealed")).toBe(true);
    expect(observers.every((o) => !o.targets.length)).toBe(true);
  });

  test("trigger=load reveals on connect; a change to the text re-renders the units", async () => {
    document.body.innerHTML = `<talos-text-reveal trigger="load">One two</talos-text-reveal>`;
    const el = document.querySelector("talos-text-reveal")!;
    expect(el.hasAttribute("data-revealed")).toBe(true);
    el.textContent = "Three four five";
    await settle();
    expect(units(el).map((s) => s.textContent)).toEqual(["Three", "four", "five"]);
  });
});
