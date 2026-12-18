import { describe, expect, test } from "bun:test";
import {
  extentX, extentY, lastReading, MAX_POINTS, MAX_SERIES, normalizeSeries, primarySeries, stackSeries, toX, rankSeries,
} from "./chart-series";
import { CHART_PATTERNS, DASHES, MARK_SHAPES, markFilled, markPath, patternDefs, patternFill } from "./chart-marks";
import { brushDomain, formatX, linearScale, niceDomain, niceTicks, timeTicks } from "./chart-scale";
import { areaPath, linePath, onBaseline } from "./chart-paths";
import { forecastCrossing, linearFit, periodDelta, bandwidth, density, quantile } from "./chart-stats";
import { nearestIndex, readingAt, stepIndex, xValues } from "./chart-reading";
import { renderLegend, renderTicks } from "./chart-frame";

const id = (v: number) => v;

describe("chart-frame series", () => {
  test("values map to index x; null and non-finite y are gaps, never 0", () => {
    const [s] = normalizeSeries([{ values: [1, null, NaN, 4, undefined] }]);
    expect(s.points).toEqual([{ x: 0, y: 1 }, { x: 1, y: null }, { x: 2, y: null }, { x: 3, y: 4 }, { x: 4, y: null }]);
  });

  test("shared x takes numbers, Dates and ISO strings; points sort by x", () => {
    const [s] = normalizeSeries([{ values: [1, 2, 3] }], { x: ["2026-01-02", new Date(Date.UTC(2026, 0, 1)), "bad"] });
    expect(s.points).toEqual([{ x: Date.UTC(2026, 0, 1), y: 2 }, { x: Date.UTC(2026, 0, 2), y: 1 }]);
    const [p] = normalizeSeries([{ points: [[3, 9], { x: 1, y: "5" }] }]);
    expect(p.points).toEqual([{ x: 1, y: 5 }, { x: 3, y: 9 }]);
    expect(toX("12")).toBe(12);
    expect(toX(Infinity)).toBeNull();
  });

  test("style defaults rotate marks, patterns and dashes so series differ without colour", () => {
    const ss = normalizeSeries(Array.from({ length: 7 }, () => ({ values: [1] })));
    expect(ss.map((s) => s.mark)).toEqual([...MARK_SHAPES, MARK_SHAPES[0]]);
    expect(ss[1].pattern).toBe(CHART_PATTERNS[1]);
    expect(ss[2].dash).toBe(DASHES[2]);
    expect(new Set(ss.slice(0, 6).map((s) => `${s.mark}|${s.dash}`)).size).toBe(6);
  });

  test("series and points are clamped to MAX_SERIES / MAX_POINTS, keeping the newest points", () => {
    expect(normalizeSeries(Array.from({ length: 100 }, () => ({ values: [1] }))).length).toBe(MAX_SERIES);
    const [s] = normalizeSeries([{ values: Array.from({ length: MAX_POINTS + 5 }, (_, i) => i) }]);
    expect(s.points.length).toBe(MAX_POINTS);
    expect(s.points[0].x).toBe(5);
  });

  test("a ghost series is re-indexed onto the first plain series' x", () => {
    const ss = normalizeSeries([
      { id: "now", points: [[100, 1], [200, 2]] },
      { id: "prev", ghost: true, points: [[0, 5], [10, 6], [20, 7]] },
    ]);
    expect(ss[1].points).toEqual([{ x: 100, y: 5 }, { x: 200, y: 6 }]);
    expect(ss[1].dash).toBe("3 3");
    expect(primarySeries(ss)!.id).toBe("now");
  });

  test("lastReading skips trailing gaps", () => {
    expect(lastReading([{ x: 0, y: 3 }, { x: 1, y: null }])).toEqual({ x: 0, y: 3 });
    expect(lastReading([])).toBeUndefined();
  });
});

describe("chart-frame scales and ticks", () => {
  test("linearScale maps and inverts", () => {
    const s = linearScale([0, 10], [100, 0]);
    expect(s(5)).toBe(50);
    expect(s.invert(25)).toBe(7.5);
    expect(linearScale([3, 3], [0, 10])(3)).toBe(0);
  });

  test("niceDomain widens to whole 1-2-5 steps; flat domains widen", () => {
    expect(niceDomain(3, 97)).toEqual([0, 100]);
    expect(niceDomain(0.13, 0.42)).toEqual([0.1, 0.5]);
    expect(niceDomain(5, 5)).toEqual([4.5, 5.5]);
    expect(niceDomain(0, 0)).toEqual([0, 1]);
  });

  test("niceTicks are round numbers inside the domain", () => {
    expect(niceTicks(0, 100)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(-1, 1, 4)).toEqual([-1, -0.5, 0, 0.5, 1]);
    expect(niceTicks(0, 1e9, 10_000).length).toBeLessThanOrEqual(50);
  });

  test("timeTicks land on whole UTC days for a week", () => {
    const lo = Date.UTC(2026, 0, 1, 7);
    const ticks = timeTicks(lo, lo + 7 * 864e5, 7);
    expect(ticks.every((t) => t % 864e5 === 0)).toBe(true);
    expect(ticks.length).toBe(7);
  });

  test("formatX: number in locale, time by span", () => {
    const el = document.createElement("div");
    el.setAttribute("locale", "nl");
    expect(formatX(el, 12345.5, "number")).toBe("12.345,5");
    el.setAttribute("locale", "en-GB");
    expect(formatX(el, Date.UTC(2026, 2, 4, 13, 5), "time", 3600e3)).toBe("13:05");
    expect(formatX(el, Date.UTC(2026, 2, 4), "time", 30 * 864e5)).toBe("4 Mar");
  });

  test("extentX / extentY; areas and bars include zero; stacked reads the stack extent", () => {
    const ss = normalizeSeries([{ values: [5, 7] }, { values: [2, null], kind: "area" }]);
    expect(extentX(ss)).toEqual([0, 1]);
    expect(extentY([ss[0]])).toEqual([5, 7]);
    expect(extentY(ss)).toEqual([0, 7]);
    const areas = normalizeSeries([{ values: [1, 2], kind: "area" }, { values: [3, 4], kind: "area" }]);
    expect(extentY(areas, { stacked: stackSeries(areas) })).toEqual([0, 6]);
    expect(extentY(normalizeSeries([{ values: [] }]))).toBeNull();
  });

  test("extentY honours an axis and an x window", () => {
    const ss = normalizeSeries([{ values: [1, 50, 2] }, { values: [900], axis: "right" }]);
    expect(extentY(ss, { axis: "left", xDomain: [0.5, 2] })).toEqual([2, 50]);
    expect(extentY(ss, { axis: "right" })).toEqual([900, 900]);
  });

  test("stackSeries: gaps add nothing and draw as gaps", () => {
    const ss = normalizeSeries([{ id: "a", values: [1, null] }, { id: "b", values: [2, 3] }]);
    const st = stackSeries(ss);
    expect(st.get("a")).toEqual([{ x: 0, y0: 0, y1: 1 }, { x: 1, y0: 0, y1: null }]);
    expect(st.get("b")).toEqual([{ x: 0, y0: 1, y1: 3 }, { x: 1, y0: 0, y1: 3 }]);
  });
});

describe("chart-frame stack offsets", () => {
  const two = () => normalizeSeries([{ id: "a", values: [1, 3, null, 0], kind: "area" }, { id: "b", values: [3, 1, 2, 0], kind: "area" }]);

  test("expand: each x fills 0..1, a share per layer; an x totalling 0 is a gap, not 0%", () => {
    const st = stackSeries(two(), "expand");
    expect(st.get("a")).toEqual([{ x: 0, y0: 0, y1: 0.25 }, { x: 1, y0: 0, y1: 0.75 }, { x: 2, y0: 0, y1: null }, { x: 3, y0: 0, y1: null }]);
    expect(st.get("b")!.map((p) => p.y1)).toEqual([1, 1, 1, null]);
    expect(extentY(two(), { stacked: st })).toEqual([0, 1]);
  });

  test("center: the stack flows around 0, half its total above and below", () => {
    const st = stackSeries(two(), "center");
    expect(st.get("a")![0]).toEqual({ x: 0, y0: -2, y1: -1 });
    expect(st.get("b")![0]).toEqual({ x: 0, y0: -1, y1: 2 });
    expect(st.get("b")![2]).toEqual({ x: 2, y0: -1, y1: 1 });
    expect(extentY(two(), { stacked: st })).toEqual([-2, 2]);
  });
});

describe("chart-frame distributions and ranks", () => {
  test("quantile interpolates; bandwidth follows Silverman and never collapses to 0", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNaN();
    expect(bandwidth([5, 5, 5])).toBe(1);
    const bw = bandwidth([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(bw).toBeGreaterThan(1);
    expect(bw).toBeLessThan(3);
  });

  test("density integrates to about 1 and peaks at the cluster", () => {
    const vals = [10, 11, 12, 11, 10, 30];
    const at = Array.from({ length: 801 }, (_, i) => -20 + i * 0.1);
    const d = density(vals, at);
    const area = d.reduce((a, v) => a + v * 0.1, 0);
    expect(area).toBeGreaterThan(0.99);
    expect(area).toBeLessThan(1.01);
    const peak = at[d.indexOf(Math.max(...d))];
    expect(peak).toBeGreaterThan(9);
    expect(peak).toBeLessThan(13);
    expect(density([NaN], [0, 1])).toEqual([0, 0]);
  });

  test("rankSeries: 1 = highest, ties share the better rank, a gap has no rank", () => {
    const ss = normalizeSeries([{ id: "a", values: [5, 1, null] }, { id: "b", values: [3, 9, 4] }, { id: "c", values: [5, 2, 1] }]);
    const r = rankSeries(ss);
    expect(r.get("a")!.map((p) => p.y)).toEqual([1, 3, null]);
    expect(r.get("b")!.map((p) => p.y)).toEqual([3, 1, 1]);
    expect(r.get("c")!.map((p) => p.y)).toEqual([1, 2, 2]);
    expect(rankSeries(ss, "asc").get("b")!.map((p) => p.y)).toEqual([1, 3, 2]);
  });
});

describe("chart-frame paths", () => {
  test("linePath breaks at a gap", () => {
    const d = linePath([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: null }, { x: 3, y: 4 }], id, id);
    expect(d).toBe("M0.0 1.0L1.0 2.0M3.0 4.0");
  });

  test("areaPath closes one region per run of readings", () => {
    const d = areaPath(onBaseline([{ x: 0, y: 2 }, { x: 1, y: 3 }, { x: 2, y: null }, { x: 3, y: 1 }, { x: 4, y: 1 }], 0), id, id);
    expect(d.split("Z").filter(Boolean).length).toBe(2);
    expect(d.startsWith("M0.0 2.0L1.0 3.0L1.0 0.0L0.0 0.0Z")).toBe(true);
  });

  test("every mark shape draws a distinct path; cross and plus are stroked", () => {
    const ds = MARK_SHAPES.map((m) => markPath(m, 10, 10, 3));
    expect(new Set(ds).size).toBe(MARK_SHAPES.length);
    expect(MARK_SHAPES.filter((m) => !markFilled(m))).toEqual(["cross", "plus"]);
  });

  test("patterns: a url per textured pattern, solid and outline paint directly", () => {
    expect(patternFill("c", "hatched")).toBe("url(#c-hatched)");
    expect(patternFill("c", "solid")).toBe("currentColor");
    expect(patternFill("c", "outline")).toBe("none");
    const defs = patternDefs("c");
    for (const p of ["hatched", "dotted", "crosshatch"]) expect(defs).toContain(`id="c-${p}"`);
  });
});

describe("chart-frame reading line", () => {
  const ss = normalizeSeries([{ id: "a", values: [1, 2, 3] }, { id: "b", points: [[0, 9], [2, null], [5, 7]] }]);

  test("xValues is the sorted union, optionally windowed", () => {
    expect(xValues(ss)).toEqual([0, 1, 2, 5]);
    expect(xValues(ss, [1, 3])).toEqual([1, 2]);
  });

  test("nearestIndex snaps to the closest x", () => {
    const xs = [0, 1, 2, 5];
    expect(nearestIndex(xs, 3.4)).toBe(2);
    expect(nearestIndex(xs, 3.6)).toBe(3);
    expect(nearestIndex(xs, -10)).toBe(0);
    expect(nearestIndex([], 1)).toBe(-1);
  });

  test("readingAt gives every series' value at x; no reading is null", () => {
    expect(readingAt(ss, 2).map((r) => [r.id, r.y])).toEqual([["a", 3], ["b", null]]);
    expect(readingAt(ss, 5).map((r) => r.y)).toEqual([null, 7]);
  });

  test("stepIndex: arrows, page keys, Home/End; unknown keys are null", () => {
    expect(stepIndex("ArrowRight", -1, 20)).toBe(0);
    expect(stepIndex("ArrowLeft", -1, 20)).toBe(19);
    expect(stepIndex("ArrowRight", 19, 20)).toBe(19);
    expect(stepIndex("ArrowLeft", 0, 20)).toBe(0);
    expect(stepIndex("PageUp", 3, 20)).toBe(13);
    expect(stepIndex("PageDown", 3, 20)).toBe(0);
    expect(stepIndex("Home", 7, 20)).toBe(0);
    expect(stepIndex("End", 7, 20)).toBe(19);
    expect(stepIndex("a", 7, 20)).toBeNull();
    expect(stepIndex("End", -1, 0)).toBeNull();
  });
});

describe("chart-frame brush, forecast, compare", () => {
  test("brushDomain inverts the dragged px span, clamped to the range; tiny drags are null", () => {
    const sx = linearScale([0, 100], [0, 200]);
    expect(brushDomain(sx, 150, 50)).toEqual([25, 75]);
    expect(brushDomain(sx, -40, 20)).toEqual([0, 10]);
    expect(brushDomain(sx, 10, 12)).toBeNull();
  });

  test("linearFit recovers a line", () => {
    const fit = linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: null }, { x: 3, y: 7 }])!;
    expect(fit.slope).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(1);
    expect(linearFit([{ x: 0, y: 1 }])).toBeNull();
  });

  test("forecastCrossing projects from the last reading to the limit", () => {
    const pts = [0, 1, 2, 3].map((x) => ({ x, y: 10 + 10 * x }));
    expect(forecastCrossing(pts, 100)!.x).toBeCloseTo(9);
    expect(forecastCrossing(pts, 0)!.x).toBeNull();
    expect(forecastCrossing(pts, 40)!.x).toBe(3);
    expect(forecastCrossing([{ x: 0, y: 1 }], 5)).toBeNull();
  });

  test("forecastCrossing window fits only the tail", () => {
    const pts = [{ x: 0, y: 50 }, { x: 1, y: 0 }, { x: 2, y: 10 }, { x: 3, y: 20 }];
    expect(forecastCrossing(pts, 50, 3)!.x).toBeCloseTo(6);
  });

  test("periodDelta compares like-for-like positions", () => {
    const now = [{ x: 0, y: 10 }, { x: 1, y: 20 }, { x: 2, y: null }];
    const prev = [{ x: 0, y: 5 }, { x: 1, y: 15 }, { x: 2, y: 100 }];
    expect(periodDelta(now, prev)).toEqual({ current: 30, previous: 20, delta: 10, ratio: 0.5 });
    expect(periodDelta([{ x: 0, y: 1 }], [{ x: 0, y: 0 }])!.ratio).toBeNull();
    expect(periodDelta([{ x: 0, y: null }], [{ x: 0, y: 1 }])).toBeNull();
  });
});

describe("chart-frame DOM", () => {
  test("renderTicks writes labels and grid lines", () => {
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g") as SVGGElement;
    renderTicks(g, [{ value: 0, pos: 100, text: "0" }, { value: 50, pos: 50, text: "50" }], "left", 40, [40, 300]);
    expect([...g.querySelectorAll("text")].map((t) => t.textContent)).toEqual(["0", "50"]);
    expect(g.querySelectorAll("line.gridline").length).toBe(2);
    expect(g.querySelector("text")!.getAttribute("text-anchor")).toBe("end");
  });

  test("renderLegend: one pressed toggle per series with a colourless swatch", () => {
    const box = document.createElement("div");
    const ss = normalizeSeries([{ id: "a", label: "CPU" }, { id: "b", label: "Disk", kind: "area", hidden: true }]);
    renderLegend(box, ss, "c");
    const items = [...box.querySelectorAll("button")];
    expect(items.map((b) => [b.dataset.id, b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["a", "CPU", "true"],
      ["b", "Disk", "false"],
    ]);
    expect(items[0].querySelector("path.mark")).not.toBeNull();
    expect(items[1].querySelector("rect")!.getAttribute("fill")).toBe("url(#c-hatched)");
  });
});
