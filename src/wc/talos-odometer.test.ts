import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosOdometer } from "./talos-odometer";

define("talos-odometer", TalosOdometer);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosOdometer {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosOdometer;
}
const strips = (el: HTMLElement) =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(".strip")];
const offsets = (el: HTMLElement) => strips(el).map((s) => s.style.transform);

/** Count listeners a strip still holds for the roll-end events. */
function trackListeners(strip: HTMLElement): () => number {
  const live = new Set<EventListenerOrEventListenerObject>();
  const add = strip.addEventListener.bind(strip);
  const remove = strip.removeEventListener.bind(strip);
  strip.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, o?: unknown) => {
    if (type.startsWith("transition")) live.add(fn);
    add(type, fn, o as AddEventListenerOptions);
  }) as typeof strip.addEventListener;
  strip.removeEventListener = ((type: string, fn: EventListenerOrEventListenerObject, o?: unknown) => {
    if (type.startsWith("transition")) live.delete(fn);
    remove(type, fn, o as EventListenerOptions);
  }) as typeof strip.removeEventListener;
  return () => live.size;
}

describe("talos-odometer behaviour", () => {
  test("renders, reacts to a value set after connect, schedules no frames", async () => {
    const timeout = spyOn(globalThis, "setTimeout");
    const interval = spyOn(globalThis, "setInterval");
    let settles = 0;
    const tick = () => (settles++, settle());
    const el = mount(`<talos-odometer value="41" label="Requests" unit="req"></talos-odometer>`);
    expect(offsets(el)).toEqual(["translateY(-4em)", "translateY(-1em)"]);
    el.setAttribute("value", "42");
    await tick();
    expect(offsets(el)).toEqual(["translateY(-4em)", "translateY(-2em)"]);
    el.remove();
    expect(frames.pending).toBe(0);
    expect(timeout).toHaveBeenCalledTimes(settles); // only the test's own settle()
    expect(interval).not.toHaveBeenCalled();
    timeout.mockRestore();
    interval.mockRestore();
  });

  test("a roll before the previous wrap settled lands on the new digit", async () => {
    const el = mount(`<talos-odometer value="9"></talos-odometer>`);
    const [strip] = strips(el);
    el.setAttribute("value", "0"); // 9 -> 0 wraps through the trailing 0 cell
    await settle();
    el.setAttribute("value", "1"); // next roll before the wrap's transitionend
    await settle();
    strip.dispatchEvent(new Event("transitionend"));
    expect(strip.style.transform).toBe("translateY(-1em)");
  });

  test("a cancelled wrap transition still settles to the canonical cell", async () => {
    const el = mount(`<talos-odometer value="9"></talos-odometer>`);
    const [strip] = strips(el);
    el.setAttribute("value", "0");
    await settle();
    strip.dispatchEvent(new Event("transitioncancel"));
    expect(strip.style.transform).toBe("translateY(-0em)");
  });

  test("duration=0 snaps a wrap without the transition path or listeners", async () => {
    const el = mount(`<talos-odometer value="9" duration="0"></talos-odometer>`);
    const [strip] = strips(el);
    const live = trackListeners(strip);
    for (const v of ["0", "9", "0", "9", "0"]) {
      el.setAttribute("value", v);
      await settle();
    }
    expect(strip.style.transform).toBe("translateY(-0em)");
    expect(live()).toBe(0);
  });

  test("rapid wraps keep at most one pending settle per strip", async () => {
    const el = mount(`<talos-odometer value="9"></talos-odometer>`);
    const [strip] = strips(el);
    const live = trackListeners(strip);
    for (const v of ["0", "9", "0", "9", "0"]) {
      el.setAttribute("value", v);
      await settle();
    }
    expect(live()).toBeLessThanOrEqual(2); // one settle, bound to end + cancel
    strip.dispatchEvent(new Event("transitionend"));
    expect(live()).toBe(0);
  });

  test("the value is a label, never an aria-live announcement", async () => {
    const el = mount(`<talos-odometer value="1234" group label="Requests" unit="req"></talos-odometer>`);
    el.setAttribute("value", "1235");
    await settle();
    expect(el.getAttribute("aria-live")).toBeNull();
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("Requests: 1,235 req");
  });
});
