import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import "./register/talos-stat-chart";
import type { TalosStatChart } from "./talos-stat-chart";
import type { TalosChart } from "./talos-chart";

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

function mount(attrs = ""): TalosStatChart {
  document.body.innerHTML = `<talos-stat-chart ${attrs}></talos-stat-chart>`;
  return document.body.firstElementChild as TalosStatChart;
}
const $ = (el: HTMLElement, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const chartOf = (el: TalosStatChart) => $(el, "talos-chart") as TalosChart | null;

describe("<talos-stat-chart> number that opens into a chart", () => {
  test("at rest: the current reading as a number, no chart built yet", () => {
    const el = mount(`data="10 20 42" label="Requests" unit="rps"`);
    expect($(el, "[part~='readout']").textContent).toBe("42rps");
    expect($(el, "[part~='toggle']").getAttribute("aria-expanded")).toBe("false");
    expect($(el, "[part~='toggle']").getAttribute("aria-label")).toBe("Requests: 42 rps; show chart");
    expect(chartOf(el)).toBeNull();
  });

  test("activating it opens the chart of the same series and fires talos:open / talos:close", () => {
    const el = mount(`data="10 20 42" label="Requests" static`);
    const events: string[] = [];
    el.addEventListener("talos:open", () => events.push("open"));
    el.addEventListener("talos:close", () => events.push("close"));
    $(el, "[part~='toggle']").click();
    expect(el.open).toBe(true);
    const chart = chartOf(el)!;
    expect(chart.getAttribute("data")).toBe("10 20 42");
    expect(chart.shadowRoot!.querySelectorAll(".layers .line").length).toBe(1);
    expect($(el, "[part~='toggle']").getAttribute("aria-expanded")).toBe("true");
    $(el, "[part~='toggle']").click();
    expect(el.open).toBe(false);
    expect(events).toEqual(["open", "close"]);
  });

  test("the series property flows into the open chart", () => {
    const el = mount(`open static`);
    el.series = [{ label: "A", values: [1, 2] }, { label: "B", values: [3, 4] }];
    expect($(el, "[part~='readout']").textContent).toBe("2");
    expect(chartOf(el)!.shadowRoot!.querySelectorAll(".layers .line").length).toBe(2);
  });

  test("opening replays the chart when motion is on; static shows it whole", () => {
    const el = mount(`data="1 2 3"`);
    $(el, "[part~='toggle']").click();
    expect(chartOf(el)!.hasAttribute("data-replaying")).toBe(true);
    frames.flush(400);
    expect(chartOf(el)!.hasAttribute("data-replaying")).toBe(false);
    const still = mount(`data="1 2 3" static`);
    $(still, "[part~='toggle']").click();
    expect(chartOf(still)!.hasAttribute("data-replaying")).toBe(false);
  });

  test("band on the current reading, with the non-colour cue; no data has no band", () => {
    const el = mount(`data="10 95" warn="70" crit="90"`);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect($(el, "[part~='toggle']").getAttribute("aria-label")).toContain("critical");
    const empty = mount(`data=""`);
    expect($(empty, "[part~='readout']").textContent).toBe("—");
    expect(empty.hasAttribute("data-band")).toBe(false);
  });

  test("attributes set later reach the open chart", () => {
    const el = mount(`data="1 2" open static`);
    el.setAttribute("unit", "ms");
    expect(chartOf(el)!.getAttribute("unit")).toBe("ms");
  });
});

describe("<talos-stat-chart> review regressions", () => {
  test("one band change fires one talos:band from the stat, none from the inner chart", () => {
    const el = mount(`data="42" warn="50" open static`);
    const seen: string[] = [];
    el.addEventListener("talos:band", (e) => seen.push((e.target as Element).tagName));
    el.setAttribute("data", "42 60");
    expect(seen).toEqual(["TALOS-STAT-CHART"]);
  });

  test("the folded chart is inert, so it leaves the tab order", () => {
    const el = mount(`data="1 2" static`);
    $(el, "[part~='toggle']").click();
    expect(($(el, "[part~='panel']") as HTMLElement & { inert: boolean }).inert).toBe(false);
    $(el, "[part~='toggle']").click();
    expect(($(el, "[part~='panel']") as HTMLElement & { inert: boolean }).inert).toBe(true);
  });
});
