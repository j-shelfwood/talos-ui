import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { settle } from "../test/dom/frames";
import { daylightChannels, dominantColour, initDaylight } from "./ambient";

const root = document.documentElement;
afterEach(() => {
  root.removeAttribute("data-talos-scheme");
});

describe("daylight (ambient)", () => {
  test("noon is the neutral default, night cool, dusk warm; the light scheme mirrors the lightness", () => {
    expect(daylightChannels(13)).toBe("0 0% 100%");
    expect(daylightChannels(0)).toBe("225 45% 62%");
    const [dusk] = daylightChannels(19).split(" ").map(parseFloat);
    expect(dusk).toBe(15);
    expect(daylightChannels(13, "light")).toBe("0 0% 0%");
    expect(daylightChannels(24 + 13)).toBe(daylightChannels(13));
  });

  test("hue crosses midnight the short way (no sweep through green)", () => {
    const hue = parseFloat(daylightChannels(22.5));
    expect(hue).toBeGreaterThan(225);
    expect(hue).toBeLessThan(240);
  });

  test("initDaylight writes the hour's colour, wakes once at the next quarter hour, follows the scheme and cleans up", async () => {
    let now = new Date(2026, 11, 16, 13, 14, 59, 990);
    const target = document.createElement("div");
    const dispose = initDaylight({ target, now: () => now });
    const read = () => target.style.getPropertyValue("--talos-ambient-hsl");
    expect(read()).toBe(daylightChannels(13 + 14 / 60));
    now = new Date(2026, 11, 16, 19, 0, 0);
    await new Promise((r) => setTimeout(r, 30));
    expect(read()).toBe(daylightChannels(19));
    root.setAttribute("data-talos-scheme", "light");
    await settle();
    expect(read()).toBe(daylightChannels(19, "light"));
    dispose();
    expect(read()).toBe("");
  });
});

describe("image glow (ambient)", () => {
  const px = (...rgba: number[][]) => Uint8ClampedArray.from(rgba.flat());

  test("the heaviest saturated hue wins over a larger grey area", () => {
    const grey = Array.from({ length: 20 }, () => [128, 128, 128, 255]);
    const red = Array.from({ length: 4 }, () => [220, 30, 30, 255]);
    const blue = [[30, 30, 220, 255]];
    const [h, s] = dominantColour(px(...grey, ...red, ...blue))!.split(" ").map(parseFloat);
    expect(h).toBe(0);
    expect(s).toBeGreaterThan(60);
  });

  test("a grey image glows grey; black, white and transparent pixels carry nothing", () => {
    expect(dominantColour(px([100, 100, 100, 255], [0, 0, 0, 255], [255, 255, 255, 255]))).toBe("0 0% 39%");
    expect(dominantColour(px([200, 10, 10, 0], [0, 0, 0, 255]))).toBeNull();
  });

  test(".ambient-glow paints only from --talos-glow-hsl, which has no fallback", () => {
    const css = readFileSync(join(import.meta.dir, "talos.css"), "utf8");
    const rule = css.match(/\.ambient-glow \{([^}]*)\}/)![1];
    expect(rule).toContain("hsl(var(--talos-glow-hsl) /");
    expect(rule).toContain("pointer-events: none");
  });
});
