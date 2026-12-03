import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosPercentile, type PercentileStats } from "./talos-percentile";

define("talos-percentile", TalosPercentile);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosPercentile {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosPercentile;
}
const marks = (el: HTMLElement) => [...el.shadowRoot!.querySelectorAll<SVGElement>(".marks > *")];
const label = (el: HTMLElement, cls: string) => el.shadowRoot!.querySelector<SVGElement>(`.lbl.${cls}`)!;

describe("talos-percentile behaviour", () => {
  test("renders, reacts to an attribute set after connect, schedules no frames", () => {
    const timeout = spyOn(globalThis, "setTimeout");
    const interval = spyOn(globalThis, "setInterval");
    const el = mount(`<talos-percentile p50="10" p90="50" p99="90" min="0" max="100" crit="80" unit="ms"></talos-percentile>`);
    expect(el.getAttribute("aria-label")).toBe("p50 10ms, p90 50ms, p99 90ms");
    el.setAttribute("p99", "70");
    expect(el.getAttribute("aria-label")).toBe("p50 10ms, p90 50ms, p99 70ms");
    expect(label(el, "p99").textContent).toBe("p99 70ms");
    el.remove();
    expect(frames.pending).toBe(0);
    expect(timeout).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
    timeout.mockRestore();
    interval.mockRestore();
  });

  test("an update moves the existing mark nodes instead of rebuilding them", () => {
    const el = mount(`<talos-percentile p50="10" p90="50" p99="90" min="0" max="100"></talos-percentile>`);
    const before = marks(el);
    const p99Before = label(el, "p99").style.transform;
    el.setAttribute("p99", "60");
    const after = marks(el);
    expect(after).toHaveLength(before.length);
    expect(after.every((node, i) => node === before[i])).toBe(true);
    expect(label(el, "p99").style.transform).not.toBe(p99Before);
  });

  test("labels of close percentiles sit on different rows", () => {
    const el = mount(`<talos-percentile p50="50" p90="51" p99="95" min="0" max="100"></talos-percentile>`);
    expect(label(el, "median").getAttribute("y")).not.toBe(label(el, "p90").getAttribute("y"));
  });

  test("`stats` set before upgrade is applied on connect", () => {
    const el = document.createElement("talos-percentile") as TalosPercentile;
    const stats: PercentileStats = { p50: 1, p90: 2, p99: 3 };
    Object.defineProperty(el, "stats", { value: stats, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(el.getAttribute("aria-label")).toBe("p50 1, p90 2, p99 3");
    expect(el.stats).toBe(stats);
  });
});
