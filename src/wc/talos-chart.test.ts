import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosChart, type ChartHoverDetail } from "./talos-chart";
import type { ChartSeriesInput } from "./chart-series";

define("talos-chart", TalosChart);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

function mount(attrs = "", series?: ChartSeriesInput[], x?: unknown[]): TalosChart {
  document.body.innerHTML = `<talos-chart ${attrs}></talos-chart>`;
  const el = document.body.firstElementChild as TalosChart;
  if (x) el.x = x;
  if (series) el.series = series;
  return el;
}
const $ = (el: TalosChart, s: string) => el.shadowRoot!.querySelector(s) as HTMLElement;
const $$ = (el: TalosChart, s: string) => [...el.shadowRoot!.querySelectorAll(s)] as HTMLElement[];
const plot = (el: TalosChart) => $(el, ".plot");
const key = (el: TalosChart, k: string, shift = false) =>
  plot(el).dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey: shift, bubbles: true }));
const lines = (el: TalosChart) => $$(el, ".layers .series .line").map((p) => p.getAttribute("d"));

const TWO: ChartSeriesInput[] = [
  { id: "cpu", label: "CPU", values: [10, 20, 30, 40] },
  { id: "mem", label: "Mem", values: [50, null, 70, 60] },
];

describe("<talos-chart> line chart (multi-series, axes, ticks)", () => {
  test("one path per series, y ticks on nice numbers, x ticks per index", () => {
    const el = mount("", TWO);
    expect(lines(el).length).toBe(2);
    expect($$(el, ".grid .tick").map((t) => t.textContent)).toEqual(["0", "20", "40", "60", "80"]);
    expect($$(el, ".axis-x .tick").length).toBeGreaterThan(1);
  });

  test("a missing reading is a gap, never a 0", () => {
    const el = mount("", TWO);
    const mem = lines(el)[1]!;
    expect(mem.match(/M/g)!.length).toBe(2);
    expect($$(el, ".grid .tick")[0].textContent).toBe("0");
  });

  test("declarative data draws one series without the property", () => {
    const el = mount(`data="1 5 3" label="Load"`);
    expect(lines(el).length).toBe(1);
    expect($(el, "[part~='readout']").textContent).toBe("3");
    expect(plot(el).getAttribute("aria-label")).toContain("Load: 1 series");
  });

  test("no data reads — and the aria label says so", () => {
    const el = mount("", [{ values: [null, null] }]);
    expect($(el, "[part~='readout']").textContent).toBe("—");
    expect(plot(el).getAttribute("aria-label")).toContain("no data");
    expect(el.getAttribute("data-state")).toBe("unknown");
  });

  test("x-type=time labels ticks as dates", () => {
    const day = 864e5;
    const t0 = Date.UTC(2026, 0, 1);
    const el = mount(`x-type="time" locale="en-GB"`, [{ values: [1, 2, 3, 4, 5, 6, 7, 8] }], Array.from({ length: 8 }, (_, i) => t0 + i * day));
    expect($$(el, ".axis-x .tick").map((t) => t.textContent)).toContain("3 Jan");
  });

  test("properties set before upgrade are applied on connect", () => {
    const el = document.createElement("talos-chart") as TalosChart;
    Object.defineProperty(el, "series", { value: TWO, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "series")).toBe(false);
    expect(lines(el).length).toBe(2);
  });
});

describe("<talos-chart> area and bars", () => {
  test("kind=area fills under the line; stacked puts the second area on the first", () => {
    const series: ChartSeriesInput[] = [{ values: [1, 1] }, { values: [2, 2] }];
    const flat = mount(`kind="area"`, series);
    const ticksFlat = $$(flat, ".grid .tick").map((t) => t.textContent);
    expect($$(flat, ".area").length).toBe(2);
    const st = mount(`kind="area" stacked`, series);
    expect($$(st, ".grid .tick").map((t) => t.textContent)).not.toEqual(ticksFlat);
    expect($$(st, ".grid .tick").at(-1)!.textContent).toBe("3");
  });

  test("stacked=expand: shares of the whole on a 0-100 % axis, each share in the reading", () => {
    const el = mount(`kind="area" stacked="expand"`, [{ label: "A", values: [1, 3, null] }, { label: "B", values: [3, 1, 2] }]);
    expect($$(el, ".grid .tick").map((t) => t.textContent)).toEqual(["0%", "20%", "40%", "60%", "80%", "100%"]);
    key(el, "Home");
    expect($(el, "[part~='values']").textContent).toBe("0: A 1 (25%), B 3 (75%)");
    key(el, "End");
    expect($(el, "[part~='values']").textContent).toBe("2: A —, B 2 (100%)");
    expect(plot(el).getAttribute("aria-label")).toContain("shares of the total");
  });

  test("stacked=expand: a line next to the stack reads on the right axis, inside the plot", () => {
    const el = mount(`kind="area" stacked="expand"`, [{ values: [1, 3] }, { values: [3, 1] }, { kind: "line", values: [50, 70] }]);
    expect($$(el, ".axis-y2 .tick").length).toBeGreaterThan(0);
    const ys = [...$(el, ".kind-line .line").getAttribute("d")!.matchAll(/[ML][\d.]+ (-?[\d.]+)/g)].map((m) => +m[1]);
    for (const y of ys) expect(y >= 10 && y <= 198).toBe(true);
  });

  test("stacked=stream: layers centred on 0 with no y scale; the pile is symmetric", () => {
    const el = mount(`kind="area" stacked="stream" height="220"`, [{ values: [2, 4] }, { values: [2, 4] }]);
    expect($$(el, ".grid .tick").length).toBe(0);
    const ys = (d: string) => [...d.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => +m[1]);
    const [a, b] = $$(el, ".area").map((p) => ys(p.getAttribute("d")!));
    const mid = (10 + 198) / 2;
    expect(a.slice(0, 2)).toEqual([mid, mid]);
    expect(b.slice(2)).toEqual([mid, mid]);
    expect(mid - Math.min(...b)).toBe(Math.max(...a) - mid);
    expect(plot(el).getAttribute("aria-label")).toContain("stream");
  });

  test("areas use distinct patterns so they read without colour", () => {
    const el = mount(`kind="area"`, [{ values: [1, 2] }, { values: [2, 3] }, { values: [3, 1] }]);
    expect($$(el, ".area").map((a) => a.getAttribute("fill"))).toEqual(["currentColor", "url(#c-hatched)", "url(#c-dotted)"]);
    expect($(el, "defs #c-hatched")).not.toBeNull();
  });

  test("bars and a line on one frame, the line on a second axis", () => {
    const el = mount("", [
      { id: "orders", kind: "bar", values: [10, 20, 30] },
      { id: "rate", kind: "line", axis: "right", values: [0.1, 0.5, 0.9] },
    ]);
    expect($$(el, ".bar").length).toBe(3);
    expect(lines(el).length).toBe(1);
    expect($$(el, ".axis-y2 .tick").map((t) => t.textContent)).toContain("0.6");
    expect($$(el, ".grid .tick").at(-1)!.textContent).toBe("30");
  });

  test("the outermost bars stay inside the plot", () => {
    const el = mount(`width="480"`, [{ kind: "bar", values: [10, 20, 30, 40] }]);
    const rects = $$(el, "rect.bar").map((r) => [Number(r.getAttribute("x")), Number(r.getAttribute("width"))]);
    expect(Math.min(...rects.map(([x]) => x))).toBeGreaterThanOrEqual(44);
    expect(Math.max(...rects.map(([x, w]) => x + w))).toBeLessThanOrEqual(480 - 14);
  });
});

describe("<talos-chart> point marks", () => {
  test("each series gets its own mark shape; marks=off removes them", () => {
    const el = mount("", TWO);
    const marks = $$(el, "[part~='marks']").map((m) => m.getAttribute("d")!.slice(0, 20));
    expect(marks.length).toBe(2);
    expect(marks[0]).not.toBe(marks[1]);
    el.setAttribute("marks", "off");
    expect($$(el, "[part~='marks']").length).toBe(0);
  });

  test("marks=auto drops marks on long series", () => {
    const el = mount("", [{ values: Array.from({ length: 100 }, (_, i) => i) }]);
    expect($$(el, "[part~='marks']").length).toBe(0);
  });
});

describe("<talos-chart> reading line", () => {
  test("arrow keys move it, Home/End jump, every series' value is announced", () => {
    const el = mount("", TWO);
    const seen: ChartHoverDetail[] = [];
    el.addEventListener("talos:hover", (e) => seen.push((e as CustomEvent<ChartHoverDetail>).detail));
    key(el, "ArrowRight");
    expect($(el, "[part~='values']").textContent).toBe("0: CPU 10, Mem 50");
    key(el, "ArrowRight");
    expect($(el, ".sr").getAttribute("aria-label")).toBe("1: CPU 20, Mem —");
    expect(plot(el).getAttribute("aria-activedescendant")).toBe("reading-1");
    key(el, "End");
    expect(seen.at(-1)!.values.map((v) => v.y)).toEqual([40, 60]);
    key(el, "Home");
    expect(seen.at(-1)!.index).toBe(0);
    expect($$(el, ".reading .reading-line").length).toBe(1);
    expect($$(el, ".reading .reading-dot").length).toBe(2);
    key(el, "Escape");
    expect($$(el, ".reading-line").length).toBe(0);
    expect(plot(el).hasAttribute("aria-activedescendant")).toBe(false);
  });

  test("the plot is a focusable listbox, not an image", () => {
    const el = mount("", TWO);
    expect(plot(el).getAttribute("role")).toBe("listbox");
    expect(plot(el).getAttribute("tabindex")).toBe("0");
    expect(el.getAttribute("role")).toBeNull();
  });
});

describe("<talos-chart> legend", () => {
  test("toggling a series hides it, rescales and fires talos:select", () => {
    const el = mount("", TWO);
    const items = $$(el, "[part~='legend-item']");
    expect(items.map((b) => b.textContent)).toEqual(["CPU", "Mem"]);
    let detail: unknown;
    el.addEventListener("talos:select", (e) => (detail = (e as CustomEvent).detail));
    items[1].click();
    expect(detail).toEqual({ id: "mem", visible: false });
    expect(lines(el).length).toBe(1);
    expect($$(el, ".grid .tick").at(-1)!.textContent).toBe("40");
    expect($(el, "[data-id='mem']").getAttribute("aria-pressed")).toBe("false");
    expect(plot(el).getAttribute("aria-label")).toContain("1 hidden");
    $(el, "[data-id='mem']").click();
    expect(lines(el).length).toBe(2);
  });

  test("a single series has no legend unless legend=on", () => {
    const el = mount(`data="1 2"`);
    expect($$(el, "[part~='legend-item']").length).toBe(0);
    el.setAttribute("legend", "on");
    expect($$(el, "[part~='legend-item']").length).toBe(1);
  });
});

describe("<talos-chart> range selector", () => {
  test("zoomTo narrows the x domain, fires talos:zoom; reset restores", () => {
    const el = mount("brush", [{ values: Array.from({ length: 21 }, (_, i) => i) }]);
    const events: unknown[] = [];
    el.addEventListener("talos:zoom", (e) => events.push((e as CustomEvent).detail));
    el.zoomTo(5, 10);
    expect(el.zoom).toEqual([5, 10]);
    expect($$(el, ".axis-x .tick").map((t) => t.textContent)).toContain("6");
    expect(($(el, "[part~='reset']") as HTMLButtonElement).hidden).toBe(false);
    key(el, "End");
    expect($(el, "[part~='values']").textContent).toBe("10: Series 1 10");
    $(el, "[part~='reset']").click();
    expect(el.zoom).toBeNull();
    expect(events).toEqual([{ from: 5, to: 10 }, { from: null, to: null }]);
  });

  test("keyboard brush: Shift+arrows select, Enter zooms, Escape zooms out", () => {
    const el = mount("brush", [{ values: Array.from({ length: 10 }, (_, i) => i) }]);
    key(el, "Home");
    key(el, "ArrowRight", true);
    key(el, "ArrowRight", true);
    key(el, "ArrowRight", true);
    expect($(el, ".brush").getAttribute("visibility")).toBe("visible");
    key(el, "Enter");
    expect(el.zoom).toEqual([0, 3]);
    key(el, "Escape");
    expect(el.zoom).toBeNull();
  });
});

describe("<talos-chart> compare two periods", () => {
  test("the ghost series sits under the current one and the head shows the delta", () => {
    const el = mount(`locale="en"`, [
      { id: "now", label: "This week", points: [[100, 10], [200, 30], [300, null]] },
      { id: "prev", label: "last week", ghost: true, values: [10, 10, 99] },
    ]);
    expect($$(el, ".series.ghost").length).toBe(1);
    expect($(el, "[part~='delta']").textContent).toBe("▴ +20 (+100%) vs last week");
    key(el, "ArrowRight", false);
    key(el, "ArrowRight", false);
    expect($(el, "[part~='values']").textContent).toBe("200: This week 30, last week 10, Δ +20 vs last week");
  });
});

describe("<talos-chart> usage forecast", () => {
  test("projects to the limit and names the crossing x", () => {
    const el = mount(`limit="100" forecast locale="en"`, [{ values: [10, 20, 30, 40] }]);
    expect($(el, "[part~='forecast']").textContent).toBe("reaches 100 at 9");
    expect($(el, ".projection").getAttribute("d")).toBeTruthy();
    expect($$(el, ".rule.limit").length).toBe(1);
    expect(plot(el).getAttribute("aria-label")).toContain("reaches 100 at 9");
  });

  test("a trend running away from the limit says so", () => {
    const el = mount(`limit="100" forecast`, [{ values: [40, 30, 20] }]);
    expect($(el, "[part~='forecast']").textContent).toBe("not reaching 100");
  });

  test("x-type=time names the crossing date", () => {
    const t0 = Date.UTC(2026, 0, 1);
    const el = mount(`limit="100" forecast x-type="time" locale="en-GB"`, [{ values: [10, 20, 30, 40] }], [0, 1, 2, 3].map((i) => t0 + i * 864e5));
    expect($(el, "[part~='forecast']").textContent).toBe("reaches 100 at 10 Jan");
  });
});

describe("<talos-chart> bands", () => {
  test("the primary series' current reading sets the band, the cue and the rules", () => {
    const el = mount(`warn="30" crit="50"`, [{ values: [10, 60] }]);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect($$(el, ".rule").length).toBe(2);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_critical)");
    el.series = [{ values: [60, 10] }];
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_fg)");
  });
});

describe("<talos-chart> replay", () => {
  test("draws in x order over duration, then rests", () => {
    const el = mount(`replay duration="160"`, [{ values: [1, 2, 3, 4, 5] }]);
    expect(el.hasAttribute("data-replaying")).toBe(true);
    frames.flush(1);
    const early = Number($(el, "clipPath rect").getAttribute("width"));
    frames.flush(5);
    const later = Number($(el, "clipPath rect").getAttribute("width"));
    expect(later).toBeGreaterThan(early);
    frames.flush(10);
    expect(el.hasAttribute("data-replaying")).toBe(false);
    expect($(el, "[part~='readout']").textContent).toBe("5");
    expect(frames.pending).toBe(0);
  });

  test("the readout follows the replay cutoff", () => {
    const el = mount(`replay duration="1600"`, [{ values: [1, 2, 3, 4, 5] }]);
    frames.flush(2);
    expect($(el, "[part~='readout']").textContent).toBe("1");
  });

  test("static shows the whole chart at once and schedules nothing", () => {
    const el = mount(`replay static`, [{ values: [1, 2, 3] }]);
    expect(el.hasAttribute("data-replaying")).toBe(false);
    expect(frames.pending).toBe(0);
    expect($(el, "[part~='readout']").textContent).toBe("3");
  });

  test("disconnect cancels a running replay", () => {
    const el = mount(`replay`, [{ values: [1, 2, 3] }]);
    frames.flush(1);
    el.remove();
    expect(frames.pending).toBe(0);
  });
});

describe("<talos-chart> review regressions", () => {
  test("a replay of unchanged data fires no talos:band", () => {
    const el = mount(`warn="50" duration="160"`, [{ values: [10, 20, 60, 70] }]);
    const seen: string[] = [];
    el.addEventListener("talos:band", (e) => seen.push(`${(e as CustomEvent).detail.from}->${(e as CustomEvent).detail.to}`));
    el.replay();
    expect(el.hasAttribute("data-band")).toBe(false);
    frames.flush(20);
    expect(el.getAttribute("data-band")).toBe("warning");
    expect(seen).toEqual([]);
  });

  test("the ghost aligns onto the first shown series, not a hidden one", () => {
    const el = mount("", [
      { id: "a", hidden: true, points: [[0, 1], [1, 2], [2, 3]] },
      { id: "b", points: [[10, 5], [11, 6], [12, 7]] },
      { id: "prev", ghost: true, values: [4, 4, 4] },
    ]);
    expect($(el, "[part~='delta']").textContent).toContain("+6");
    key(el, "Home");
    expect($(el, "[part~='values']").textContent).toContain("Δ +1");
  });
});
