import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { extractPalette, luminance, toHex } from "./palette";
import { define } from "./register";
import { TalosPalette } from "./talos-palette";

define("talos-palette", TalosPalette);

/** RGBA buffer of `n` pixels per [r, g, b, a] entry. */
const pixels = (...runs: [number, [number, number, number, number?]][]) => {
  const out: number[] = [];
  for (const [n, [r, g, b, a = 255]] of runs) for (let i = 0; i < n; i++) out.push(r, g, b, a);
  return new Uint8ClampedArray(out);
};

describe("extractPalette", () => {
  test("two flat areas are two colours, largest share first, whatever count asks", () => {
    const p = extractPalette(pixels([30, [255, 0, 0]], [70, [0, 0, 255]]), 5);
    expect(p.map((c) => [c.hex, Math.round(c.share * 100)])).toEqual([["#0000ff", 70], ["#ff0000", 30]]);
  });

  test("count caps the colours; near shades average into one", () => {
    const data = pixels([40, [250, 10, 10]], [40, [240, 20, 20]], [20, [10, 200, 10]]);
    const p = extractPalette(data, 2);
    expect(p.length).toBe(2);
    expect(p[0].hex).toBe("#f50f0f");
    expect(p[0].share).toBeCloseTo(0.8);
    expect(p[1].hex).toBe("#0ac80a");
  });

  test("transparent pixels carry no colour; all transparent is no palette", () => {
    expect(extractPalette(pixels([50, [0, 0, 0, 0]], [10, [0, 255, 0]]), 3).map((c) => c.hex)).toEqual(["#00ff00"]);
    expect(extractPalette(pixels([10, [9, 9, 9, 0]]))).toEqual([]);
  });

  test("hex and luminance helpers", () => {
    expect(toHex([31, 111, 235])).toBe("#1f6feb");
    expect(luminance([255, 255, 255])).toBeCloseTo(1);
    expect(luminance([0, 0, 0])).toBe(0);
  });
});

describe("<talos-palette>", () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  let sample = pixels([60, [255, 0, 0]], [40, [0, 128, 0]]);
  beforeAll(() => {
    (HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ({
      drawImage() {},
      getImageData: () => ({ data: sample }),
    });
  });
  afterAll(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  test("reads a loaded <img> named by `for`: swatches with hex and share, a proportional bar, talos:load", async () => {
    document.body.innerHTML = `<img id="src" alt=""><talos-palette for="src" label="Frame palette"></talos-palette>`;
    const img = document.getElementById("src") as HTMLImageElement;
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
    const el = document.querySelector("talos-palette") as TalosPalette;
    const loaded = new Promise<CustomEvent>((r) => el.addEventListener("talos:load", (e) => r(e as CustomEvent), { once: true }));
    el.setAttribute("count", "4");
    const e = await loaded;
    expect(e.detail.colors.map((c: { hex: string }) => c.hex)).toEqual(["#ff0000", "#008000"]);
    const root = el.shadowRoot!;
    expect([...root.querySelectorAll('[part="hex"]')].map((n) => n.textContent)).toEqual(["#ff0000", "#008000"]);
    expect([...root.querySelectorAll('[part="share"]')].map((n) => n.textContent)).toEqual(["60%", "40%"]);
    expect(root.querySelector('[part="list"]')!.getAttribute("aria-label")).toBe("Frame palette");
    expect(root.querySelector('[part="swatch"]')!.getAttribute("aria-label")).toBe("#ff0000, 60% of the picture. Copy");
    expect(root.querySelectorAll('[part="bar"] span').length).toBe(2);
    expect(el.hasAttribute("data-state")).toBe(false);
  });

  test("a swatch press copies its hex, marks it and announces it", async () => {
    const written: string[] = [];
    const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void written.push(t) }, configurable: true });
    document.body.innerHTML = `<talos-palette format="rgb"></talos-palette>`;
    const el = document.querySelector("talos-palette") as TalosPalette;
    el.colors = [{ hex: "#1f6feb", rgb: [31, 111, 235], share: 1 }];
    let picked = "";
    el.addEventListener("talos:select", (e) => (picked = (e as CustomEvent).detail.hex));
    const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="swatch"]')!;
    swatch.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(written).toEqual(["rgb(31 111 235)"]);
    expect(picked).toBe("#1f6feb");
    expect(swatch.hasAttribute("data-copied")).toBe(true);
    expect(el.shadowRoot!.querySelector('[part="live"]')!.textContent).toBe("Copied rgb(31 111 235)");
    if (saved) Object.defineProperty(navigator, "clipboard", saved);
  });

  test("an unreadable canvas is reported, never guessed; no source shows no data", async () => {
    document.body.innerHTML = `<img id="x" alt=""><talos-palette></talos-palette>`;
    const el = document.querySelector("talos-palette") as TalosPalette;
    expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent).toBe("—");
    const img = document.getElementById("x") as HTMLImageElement;
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 10 }, naturalHeight: { value: 10 } });
    (HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ({
      drawImage() {},
      getImageData() {
        throw new DOMException("The canvas has been tainted by cross-origin data.", "SecurityError");
      },
    });
    const failed = new Promise<CustomEvent>((r) => el.addEventListener("talos:error", (e) => r(e as CustomEvent), { once: true }));
    el.setAttribute("for", "x");
    const e = await failed;
    expect(e.detail.message).toBe("Colours unavailable: the image is cross-origin without CORS");
    expect(el.hasAttribute("data-failed")).toBe(true);
    expect(el.colors).toEqual([]);
    expect(el.shadowRoot!.querySelectorAll('[part="swatch"]').length).toBe(0);
  });

  test("the copied mark resets in place: the focused swatch keeps focus", async () => {
    const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
    const realTimeout = globalThis.setTimeout;
    const timers: (() => void)[] = [];
    document.body.innerHTML = `<talos-palette></talos-palette>`;
    const el = document.querySelector("talos-palette") as TalosPalette;
    el.colors = [{ hex: "#1f6feb", rgb: [31, 111, 235], share: 0.5 }, { hex: "#000000", rgb: [0, 0, 0], share: 0.5 }];
    const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="swatch"]')!;
    swatch.focus();
    globalThis.setTimeout = ((fn: () => void, ms?: number) => (ms === 1500 ? (timers.push(fn), 0) : realTimeout(fn, ms))) as typeof setTimeout;
    try {
      swatch.click();
      await new Promise((r) => realTimeout(r, 0));
      expect(timers.length).toBe(1);
      timers[0]();
    } finally {
      globalThis.setTimeout = realTimeout;
    }
    expect(el.shadowRoot!.activeElement).toBe(swatch);
    expect(swatch.hasAttribute("data-copied")).toBe(false);
    expect(swatch.querySelector('[part="share"]')!.textContent).toBe("50%");
    if (saved) Object.defineProperty(navigator, "clipboard", saved);
  });
});
