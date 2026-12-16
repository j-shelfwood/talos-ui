import { describe, expect, test } from "bun:test";
import { apportion, chartItems, finite, sectorPath, seriesClass, seriesDefs, seriesFill, shareText, SERIES_STYLES } from "./chart";

describe("chart items", () => {
  test("missing, empty and non-numeric values are NaN, never 0", () => {
    expect(finite(null)).toBeNaN();
    expect(finite(undefined)).toBeNaN();
    expect(finite("")).toBeNaN();
    expect(finite("x")).toBeNaN();
    expect(finite("12")).toBe(12);
    const items = chartItems([{ label: "a", value: 3 }, { label: "b" }, { label: "c", value: null }, 7]);
    expect(items.map((i) => i.value)).toEqual([3, NaN, NaN, 7]);
    expect(items.map((i) => i.label)).toEqual(["a", "b", "c", "4"]);
  });

  test("items are clamped to the max count", () => {
    expect(chartItems(Array.from({ length: 10 }, (_, i) => i), 4).length).toBe(4);
    expect(chartItems(null)).toEqual([]);
  });
});

describe("apportion", () => {
  test("parts always sum to the total (largest remainder)", () => {
    expect(apportion([1, 1, 1], 100)).toEqual([34, 33, 33]);
    expect(apportion([50, 30, 20], 100)).toEqual([50, 30, 20]);
    expect(apportion([0, 0], 100)).toEqual([0, 0]);
    expect(apportion([2, -1, NaN, 2], 10)).toEqual([5, 0, 0, 5]);
  });
});

describe("series without hue", () => {
  test("each of the series styles is a different fill, and they repeat after SERIES_STYLES", () => {
    const fills = Array.from({ length: SERIES_STYLES }, (_, i) => seriesFill(i));
    expect(new Set(fills).size).toBe(SERIES_STYLES);
    expect(seriesFill(SERIES_STYLES)).toBe(fills[0]);
    expect(seriesClass(SERIES_STYLES + 1)).toBe("series hatched");
    for (const id of ["hatched", "dotted", "crosshatch"]) expect(seriesDefs()).toContain(`id="talos-series-${id}"`);
    for (let i = 0; i < SERIES_STYLES; i++) {
      const f = seriesFill(i);
      if (f.startsWith("url(")) expect(seriesDefs()).toContain(`id="${f.slice(5, -1)}"`);
    }
  });
});

describe("sectorPath", () => {
  test("an empty span draws nothing; a full turn closes as two halves", () => {
    expect(sectorPath(50, 50, 20, 40, 0.3, 0.3)).toBe("");
    expect(sectorPath(50, 50, 20, 40, 0, 1).match(/M/g)!.length).toBe(2);
  });

  test("a quarter from 12 o'clock ends at 3 o'clock", () => {
    expect(sectorPath(50, 50, 0, 40, 0, 0.25)).toBe("M50.00 10.00A40.00 40.00 0 0 1 90.00 50.00L50.00 50.00Z");
  });
});

describe("shareText", () => {
  test("a share is a whole percent in the element's locale, whatever its format", () => {
    const el = document.createElement("span");
    el.setAttribute("locale", "en");
    el.setAttribute("format", "currency");
    expect(shareText(el, 0.425)).toBe("43%");
    expect(shareText(el, NaN)).toBe("—");
  });
});
