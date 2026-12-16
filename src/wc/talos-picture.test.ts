import { afterEach, describe, expect, test } from "bun:test";
import { parseRatio } from "./media";
import { define } from "./register";
import { TalosPicture } from "./talos-picture";

define("talos-picture", TalosPicture);

describe("parseRatio", () => {
  test("slash, colon and plain number; anything else is null", () => {
    expect(parseRatio("16/9")).toBeCloseTo(16 / 9);
    expect(parseRatio("4 : 3")).toBeCloseTo(4 / 3);
    expect(parseRatio("1.5")).toBe(1.5);
    expect([parseRatio("0/1"), parseRatio("wide"), parseRatio(null), parseRatio("3/0")]).toEqual([null, null, null, null]);
  });
});

describe("<talos-picture>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs: string, img = `<img alt="Flight deck">`) => {
    document.body.innerHTML = `<talos-picture ${attrs}>${img}</talos-picture>`;
    const el = document.querySelector("talos-picture")!;
    const frame = el.shadowRoot!.querySelector<HTMLElement>('[part="frame"]')!;
    const fallback = el.shadowRoot!.querySelector<HTMLElement>('[part="fallback"]')!;
    return { el, frame, fallback, img: el.querySelector("img")! };
  };

  test("the frame holds the ratio before the image loads: attribute, else the img's width/height, else square", () => {
    expect(mount(`ratio="16/9"`).frame.style.getPropertyValue("--_ratio")).toBe(String(16 / 9));
    expect(mount(``, `<img width="1200" height="800" alt="">`).frame.style.getPropertyValue("--_ratio")).toBe("1.5");
    expect(mount(``).frame.style.getPropertyValue("--_ratio")).toBe("1");
  });

  test("not loaded: placeholder showing, no data-loaded; load fades it in and fires talos:load", () => {
    const { el, img, fallback } = mount(`ratio="4/3"`);
    expect(el.hasAttribute("data-loaded")).toBe(false);
    expect(fallback.hidden).toBe(true);
    let loads = 0;
    el.addEventListener("talos:load", () => loads++);
    img.dispatchEvent(new Event("load"));
    expect(el.hasAttribute("data-loaded")).toBe(true);
    expect((el as TalosPicture).loaded).toBe(true);
    expect(loads).toBe(1);
  });

  test("an error keeps the placeholder and names the picture by its alt", () => {
    const { el, img, fallback } = mount(`ratio="4/3"`);
    let errors = 0;
    el.addEventListener("talos:error", () => errors++);
    img.dispatchEvent(new Event("error"));
    expect(el.hasAttribute("data-failed")).toBe(true);
    expect(el.hasAttribute("data-loaded")).toBe(false);
    expect(fallback.hidden).toBe(false);
    expect(fallback.textContent).toBe("Flight deck");
    expect(errors).toBe(1);
  });

  test("an image that failed before the element listened still shows the fallback", () => {
    document.body.innerHTML = `<talos-picture></talos-picture>`;
    const el = document.querySelector("talos-picture")!;
    const img = document.createElement("img");
    img.setAttribute("src", "/missing.png");
    img.alt = "Antenna";
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 0 } });
    el.append(img);
    el.shadowRoot!.querySelector("slot")!.dispatchEvent(new Event("slotchange"));
    expect(el.hasAttribute("data-failed")).toBe(true);
    expect(el.shadowRoot!.querySelector('[part="fallback"]')!.textContent).toBe("Antenna");
  });

  test("the fade has a static and a reduced-motion off switch; fit=contain reaches the image", () => {
    const { el, frame } = mount(`fit="contain"`);
    const css = el.shadowRoot!.querySelector("style")!.textContent!;
    expect(css).toContain(":host([static]) ::slotted(img)");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(frame.style.getPropertyValue("--_fit")).toBe("contain");
  });
});
