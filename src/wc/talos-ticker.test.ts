import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosTicker, type TickerEvent } from "./talos-ticker";

define("talos-ticker", TalosTicker);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosTicker {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosTicker;
}
const rows = (el: HTMLElement) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(".row")];
const msgs = (el: HTMLElement) => rows(el).map((r) => r.querySelector(".msg")!.textContent);

describe("talos-ticker behaviour", () => {
  test("renders pushes, reacts to cap and label after connect, schedules no frames", async () => {
    const timeout = spyOn(globalThis, "setTimeout");
    const interval = spyOn(globalThis, "setInterval");
    let settles = 0;
    const tick = () => (settles++, settle());
    const el = mount(`<talos-ticker cap="3"></talos-ticker>`);
    el.push({ msg: "a", time: "t" });
    el.push({ msg: "b", level: "warn", time: "t" });
    expect(msgs(el)).toEqual(["WARNING: b", "a"]);
    el.setAttribute("label", "Events");
    el.setAttribute("cap", "1");
    await tick();
    expect(el.shadowRoot!.querySelector(".caption")!.textContent).toBe("Events");
    expect(msgs(el)).toEqual(["WARNING: b"]);
    el.remove();
    expect(frames.pending).toBe(0);
    expect(timeout).toHaveBeenCalledTimes(settles); // only the test's own settle()
    expect(interval).not.toHaveBeenCalled();
    timeout.mockRestore();
    interval.mockRestore();
  });

  test("a push prepends one row and keeps the existing row nodes", () => {
    const el = mount(`<talos-ticker cap="3"></talos-ticker>`);
    for (const m of ["a", "b", "c"]) el.push({ msg: m, time: "t" });
    const before = rows(el);
    el.push({ msg: "d", time: "t" });
    const after = rows(el);
    expect(msgs(el)).toEqual(["d", "c", "b"]);
    expect(after[1] === before[0] && after[2] === before[1]).toBe(true);
    expect(before[2].isConnected).toBe(false);
  });

  test("`events` set before upgrade is applied on connect", () => {
    const el = document.createElement("talos-ticker") as TalosTicker;
    const seed: TickerEvent[] = [{ msg: "old", time: "t" }, { msg: "new", time: "t" }];
    Object.defineProperty(el, "events", { value: seed, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(msgs(el)).toEqual(["new", "old"]);
    expect(Object.prototype.hasOwnProperty.call(el, "events")).toBe(false);
  });
});

describe("talos-ticker no data", () => {
  test("an empty window is unknown until an event arrives, and again when cleared", () => {
    const el = mount(`<talos-ticker></talos-ticker>`);
    expect(el.getAttribute("data-state")).toBe("unknown");
    el.push({ msg: "up", time: "t" });
    expect(el.getAttribute("data-state")).toBe("live");
    el.events = [];
    expect(el.getAttribute("data-state")).toBe("unknown");
    el.events = [{ msg: "seeded", time: "t" }];
    expect(el.getAttribute("data-state")).toBe("live");
  });
});

describe("talos-ticker cap", () => {
  test("cap is clamped to MAX_CAP (256)", () => {
    const el = mount(`<talos-ticker cap="100000"></talos-ticker>`);
    el.events = Array.from({ length: 1000 }, (_, i) => ({ msg: String(i), time: "t" }));
    expect(rows(el).length).toBe(256);
  });
});
