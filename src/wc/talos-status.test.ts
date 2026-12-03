import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosStatus } from "./talos-status";

define("talos-status", TalosStatus);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosStatus {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosStatus;
}
const word = (el: TalosStatus) => el.shadowRoot!.querySelector(".word")!.textContent;
const counts = (el: TalosStatus) => el.shadowRoot!.querySelector(".counts")!.textContent;

describe("talos-status", () => {
  test("rolls channels up worst-of and updates when channels change after connect", () => {
    const el = mount(`<talos-status label="Core" channels="ok,ok,warn"></talos-status>`);
    expect(word(el)).toBe("DEGRADED");
    expect(el.getAttribute("data-band")).toBe("warning");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_warning)");
    el.setAttribute("channels", "ok,crit,warn,idle");
    expect(word(el)).toBe("ALARMED");
    expect(counts(el)).toBe("1 crit · 1 warn · 1 ok");
    expect(el.getAttribute("aria-label")).toBe("Core: ALARMED — 1 critical, 1 warning, 1 nominal");
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("zero channels reads NO DATA, not NOMINAL", () => {
    const el = mount(`<talos-status channels=""></talos-status>`);
    expect(word(el)).toBe("NO DATA");
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("System: NO DATA — no channels reporting");
    expect(el.style.getPropertyValue("--_c")).not.toContain("--_nominal");
  });

  test("only idle channels also read NO DATA; a real channel clears it", () => {
    const el = mount(`<talos-status channels="idle,idle"></talos-status>`);
    expect(word(el)).toBe("NO DATA");
    el.setAttribute("channels", "ok,idle");
    expect(word(el)).toBe("NOMINAL");
    expect(el.getAttribute("data-state")).toBe("live");
    expect(el.getAttribute("data-band")).toBe("nominal");
  });

  test("the scan colour derives from the band variable, not hard-coded HSL", () => {
    const el = mount(`<talos-status channels="crit" scan></talos-status>`);
    const css = el.shadowRoot!.querySelector("style")!.textContent!;
    expect(el.style.getPropertyValue("--_c-hsl")).toBe("");
    expect(css).not.toContain("--_c-hsl");
    expect(css).toMatch(/\.bar::after\s*\{[^}]*color-mix\(in srgb, var\(--_c\)/);
    expect(el.style.getPropertyValue("--_scan-dur")).toBe("1.2s");
  });
});
