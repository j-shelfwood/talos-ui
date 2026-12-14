import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import "./index";
import { BAND_CUE_CSS } from "./bands";

/**
 * WCAG 1.4.1: warning and critical must read without colour. The host carries
 * data-band, and the shadow CSS turns it into a glyph before the readout
 * (▲ / ■), a glyph in the spark gutter, or a led shape.
 */

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  frames.flush(3);
  return document.body.firstElementChild as HTMLElement;
}
const css = (el: HTMLElement) =>
  [...el.shadowRoot!.querySelectorAll("style")].map((s) => s.textContent).join("\n");

const READOUTS: [string, string][] = [
  ["talos-gauge", `value="95" warn="70" crit="90"`],
  ["talos-meter", `value="95" warn="70" crit="90"`],
  ["talos-readout", `value="95" warn="70" crit="90"`],
  ["talos-stat", `value="95" warn="70" crit="90"`],
  ["talos-trend", `data="10 50 95" warn="70" crit="90"`],
];

describe("band cue", () => {
  test("the shared cue maps warning to ▲ and critical to ■ before the readout", () => {
    expect(BAND_CUE_CSS).toContain(`:host([data-band="warning"]) { --_cue: "\\25B2"; }`);
    expect(BAND_CUE_CSS).toContain(`:host([data-band="critical"]) { --_cue: "\\25A0"; }`);
    expect(BAND_CUE_CSS).toMatch(/\[part~="readout"\], \[part~="num"\]\)::before \{\s*content: var\(--_cue\);/);
  });

  test.each(READOUTS)("%s at a critical value carries the cue on its readout", (tag, attrs) => {
    const el = mount(`<${tag} ${attrs}></${tag}>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect(css(el)).toContain(BAND_CUE_CSS.trim());
    expect(el.shadowRoot!.querySelector('[part~="readout"], [part~="num"]')).not.toBeNull();
  });

  test.each(READOUTS)("%s at a nominal value has no cue", (tag, attrs) => {
    const el = mount(`<${tag} ${attrs.replace(/95"/, '5"')}></${tag}>`);
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("a value going back to no data drops the cue", async () => {
    const el = mount(`<talos-gauge value="95" crit="90"></talos-gauge>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    el.removeAttribute("value");
    await settle();
    frames.flush(3);
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("spark puts the glyph in a right gutter", () => {
    const el = mount(`<talos-spark data="10 95" crit="90"></talos-spark>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect(css(el)).toMatch(/:host\(\[data-band\]\)::after \{\s*content: var\(--_cue\);/);
  });

  test.each([
    [`value="95" warn="70" crit="90"`, "critical"],
    [`state="crit"`, "critical"],
    [`state="warn"`, "warning"],
  ])("led %s changes shape (%s)", (attrs, band) => {
    const el = mount(`<talos-led ${attrs}></talos-led>`);
    expect(el.getAttribute("data-band")).toBe(band);
    expect(css(el)).toContain(`:host([data-band="${band}"]) .dot { border-radius: 0;`);
  });

  test.each([`state="ok"`, `state="idle"`, ""])("led %s stays round", (attrs) => {
    expect(mount(`<talos-led ${attrs}></talos-led>`).hasAttribute("data-band")).toBe(false);
  });
});
