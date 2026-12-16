import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installMedia } from "../../test/dom/media";
import { define } from "./register";
import { TalosCarousel } from "./talos-carousel";

define("talos-carousel", TalosCarousel);

let media: ReturnType<typeof installMedia>;
let intervals: { fn: () => void; ms: number; id: number }[];
const saved = { set: globalThis.setInterval, clear: globalThis.clearInterval };

beforeEach(() => {
  media = installMedia();
  intervals = [];
  let next = 1;
  globalThis.setInterval = ((fn: () => void, ms: number) => {
    const id = next++;
    intervals.push({ fn, ms, id });
    return id;
  }) as unknown as typeof setInterval;
  globalThis.clearInterval = ((id: number) => {
    intervals = intervals.filter((t) => t.id !== id);
  }) as unknown as typeof clearInterval;
});
afterEach(() => {
  document.body.innerHTML = "";
  media.restore();
  globalThis.setInterval = saved.set;
  globalThis.clearInterval = saved.clear;
});

const mount = (attrs = "", n = 4) => {
  document.body.innerHTML = `<talos-carousel label="Stations" ${attrs}>${Array.from({ length: n }, (_, i) => `<article>Station ${i}</article>`).join("")}</talos-carousel>`;
  const el = document.querySelector("talos-carousel") as TalosCarousel;
  const $ = (p: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${p}"]`)!;
  const slides = [...el.children] as HTMLElement[];
  const changes: number[] = [];
  el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.index));
  return { el, $, slides, changes };
};

describe("<talos-carousel>", () => {
  test("APG semantics: a named carousel region of numbered slides, a polite track, no rotation control without autoplay", () => {
    const { $, slides } = mount();
    expect($("carousel").getAttribute("aria-roledescription")).toBe("carousel");
    expect($("carousel").getAttribute("aria-label")).toBe("Stations");
    expect(slides[2].getAttribute("role")).toBe("group");
    expect(slides[2].getAttribute("aria-roledescription")).toBe("slide");
    expect(slides[2].getAttribute("aria-label")).toBe("3 of 4");
    expect($("track").getAttribute("aria-live")).toBe("polite");
    expect($("rotation").hidden).toBe(true);
    expect($("position").textContent).toBe("1 / 4");
    expect(intervals.length).toBe(0);
  });

  test("next/prev move the position and stop at the ends; loop wraps; keys on the track do the same", () => {
    const { el, $, changes } = mount();
    expect(($("prev") as HTMLButtonElement).disabled).toBe(true);
    ($("next") as HTMLButtonElement).click();
    expect(el.index).toBe(1);
    expect($("position").textContent).toBe("2 / 4");
    const key = (k: string) => $("track").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    key("End");
    expect(el.index).toBe(3);
    expect(($("next") as HTMLButtonElement).disabled).toBe(true);
    el.next();
    expect(el.index).toBe(3);
    el.setAttribute("loop", "");
    el.next();
    expect(el.index).toBe(0);
    key("ArrowLeft");
    expect(el.index).toBe(3);
    expect(changes).toEqual([1, 3, 0, 3]);
    expect([...$("ticks").children].map((t) => t.hasAttribute("data-current"))).toEqual([false, false, false, true]);
  });

  test("goTo scrolls the track to the slide, instantly when static", () => {
    const { el, $, slides } = mount(`static`);
    const track = $("track");
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100, x: 0, y: 0, toJSON() {} });
    slides.forEach((s, i) => (s.getBoundingClientRect = () => ({ left: i * 312, top: 0, width: 300, height: 100, right: i * 312 + 300, bottom: 100, x: i * 312, y: 0, toJSON() {} })));
    const calls: ScrollToOptions[] = [];
    track.scrollTo = ((o: ScrollToOptions) => calls.push(o)) as typeof track.scrollTo;
    el.goTo(2);
    expect(calls).toEqual([{ left: 624, behavior: "instant" }]);
  });

  test("a swipe that comes to rest on another slide makes it current", () => {
    const { el, $, slides, changes } = mount();
    const track = $("track");
    let scrollLeft = 0;
    Object.defineProperty(track, "scrollLeft", { get: () => scrollLeft, set: (v: number) => (scrollLeft = v), configurable: true });
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 100, right: 300, bottom: 100, x: 0, y: 0, toJSON() {} });
    slides.forEach((s, i) => (s.getBoundingClientRect = () => {
      const left = i * 300 - scrollLeft;
      return { left, top: 0, width: 300, height: 100, right: left + 300, bottom: 100, x: left, y: 0, toJSON() {} };
    }));
    scrollLeft = 610;
    track.dispatchEvent(new Event("scrollend"));
    expect(el.index).toBe(2);
    expect(changes).toEqual([2]);
  });

  test("autoplay rotates, wraps, pauses on hover and focus, the button stops it, the page switch holds it, and reduced motion never starts it", async () => {
    const { el, $ } = mount(`autoplay="3000"`, 3);
    expect(intervals.map((t) => t.ms)).toEqual([3000]);
    expect($("rotation").getAttribute("aria-label")).toBe("Stop slide rotation");
    expect($("track").getAttribute("aria-live")).toBe("off");
    intervals[0].fn();
    intervals[0].fn();
    intervals[0].fn();
    expect(el.index).toBe(0);
    el.dispatchEvent(new Event("pointerenter"));
    expect(intervals.length).toBe(0);
    el.dispatchEvent(new Event("pointerleave"));
    expect(intervals.length).toBe(1);
    ($("rotation") as HTMLButtonElement).click();
    expect(el.playing).toBe(false);
    expect($("rotation").getAttribute("aria-label")).toBe("Start slide rotation");
    expect($("track").getAttribute("aria-live")).toBe("polite");
    ($("rotation") as HTMLButtonElement).click();
    expect(el.playing).toBe(true);
    document.documentElement.setAttribute("data-talos-motion", "off");
    await new Promise((r) => setTimeout(r, 0));
    expect(el.playing).toBe(false);
    document.documentElement.removeAttribute("data-talos-motion");
    await new Promise((r) => setTimeout(r, 0));
    expect(el.playing).toBe(true);
    el.remove();
    media.flip("(prefers-reduced-motion: reduce)", true);
    const still = mount(`autoplay`, 3).el;
    expect(still.playing).toBe(false);
    expect(intervals.length).toBe(0);
  });

  test("with two slides in view the end is the last pair: End stops at count - 2, Next disables, the position names the range", () => {
    const { el, $, slides } = mount(`per-view="2"`, 5);
    el.goTo(9);
    expect(el.index).toBe(3);
    expect($("position").textContent).toBe("4–5 / 5");
    expect(($("next") as HTMLButtonElement).disabled).toBe(true);
    expect(slides.map((s) => s.hasAttribute("data-current"))).toEqual([false, false, false, true, true]);
  });
});
