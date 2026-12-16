import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import "./index";

let frames: ReturnType<typeof installFrames>;
let calls: ScrollToOptions[] = [];
const savedScrollTo = window.scrollTo;
const scrollTo = (y: number) => {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  window.dispatchEvent(new Event("scroll"));
  frames.flush();
};
beforeEach(() => {
  frames = installFrames();
  calls = [];
  window.scrollTo = ((o: ScrollToOptions) => void calls.push(o)) as typeof window.scrollTo;
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
});
afterEach(() => {
  frames.restore();
  window.scrollTo = savedScrollTo;
  document.body.innerHTML = "";
});

describe("<talos-back-to-top>", () => {
  test("shows only past the threshold, after a scroll", () => {
    document.body.innerHTML = `<main><h1>Top</h1></main><talos-back-to-top threshold="300"></talos-back-to-top>`;
    const el = document.querySelector("talos-back-to-top")!;
    expect(el.hasAttribute("data-shown")).toBe(false);
    scrollTo(450);
    expect(el.hasAttribute("data-shown")).toBe(true);
    scrollTo(100);
    expect(el.hasAttribute("data-shown")).toBe(false);
  });

  test("a press scrolls to the top and moves focus to <main>, which becomes focusable only while focused", () => {
    document.body.innerHTML = `<main><h1>Top</h1></main><talos-back-to-top threshold="10"></talos-back-to-top>`;
    const el = document.querySelector("talos-back-to-top")!;
    const main = document.querySelector("main")!;
    let selected: unknown;
    el.addEventListener("talos:select", (e) => (selected = (e as CustomEvent).detail.target));
    scrollTo(500);
    el.shadowRoot!.querySelector("button")!.click();
    expect(calls).toEqual([{ top: 0, behavior: "smooth" }]);
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute("tabindex")).toBe("-1");
    expect(selected).toBe(main);
    main.blur();
    expect(main.hasAttribute("tabindex")).toBe(false);
  });

  test("jumps without smooth scroll when motion is off, to the named target; unlabelled it is named 'Back to top'", () => {
    document.documentElement.setAttribute("data-talos-motion", "off");
    document.body.innerHTML = `<header><a id="skip" href="#">Home</a></header><talos-back-to-top target="skip"></talos-back-to-top>`;
    const el = document.querySelector("talos-back-to-top")!;
    const button = el.shadowRoot!.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe("Back to top");
    (el as unknown as { jump(): void }).jump();
    expect(calls[0].behavior).toBe("auto");
    expect(document.activeElement!.id).toBe("skip");
    document.documentElement.removeAttribute("data-talos-motion");
  });
});
