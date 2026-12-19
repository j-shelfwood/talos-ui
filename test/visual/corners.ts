/**
 * Pixel measurement of chamfer cuts: screenshot each `[data-cuts]` element at
 * the harness DPR, measure every corner's cut and the hairline along its
 * diagonal in the page, and check both against the declared cuts.
 */
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { DPR, check } from "./harness";

const BG: [number, number, number] = [24, 56, 96]; // kit.html page background
const TOLERANCE_PX = 2; // device px, anti-aliasing on the clip edge
const MIN_EDGE_LIFT = 12; // hairline luminance above the fill next to it (0-255)

type Corner = "tl" | "tr" | "br" | "bl";
export type Cuts = Partial<Record<Corner, number>>;

const parseCuts = (s: string): Cuts =>
  Object.fromEntries(s.split(",").map((p) => [p.split(":")[0], Number(p.split(":")[1])])) as Cuts;

/** Runs in the page: decode the element screenshot and measure cuts and diagonals. */
const analyze = async ({ b64, dpr, cuts, bg, lift }: { b64: string; dpr: number; cuts: Cuts; bg: number[]; lift: boolean }) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { data, width: W, height: H } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const lum = (p: number[]) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  const isBg = (p: number[]) => p.every((v, i) => Math.abs(v - bg[i]) <= 3);
  // Normalise every corner to "bottom-right" so one routine measures all four.
  const flip: Record<string, (x: number, y: number) => [number, number]> = {
    br: (x, y) => [x, y],
    tr: (x, y) => [x, H - 1 - y],
    bl: (x, y) => [W - 1 - x, y],
    tl: (x, y) => [W - 1 - x, H - 1 - y],
  };
  const result: Record<string, { expected: number; measured: number; weakest: number; gaps: number }> = {};
  for (const corner of ["tl", "tr", "br", "bl"]) {
    const f = flip[corner];
    const expected = (cuts[corner as Corner] ?? 0) * dpr;
    // Measure on a row ROW px inside the edge: element heights are fractional, so the
    // outermost screenshot row is a blend. A 45-degree cut shrinks by ROW there.
    const ROW = 4;
    let measured = 0;
    for (let x = W - 1; x >= 0; x--) {
      const [ax, ay] = f(x, H - 1 - ROW);
      if (isBg(px(ax, ay))) measured++;
      else break;
    }
    measured += expected > 0 ? ROW : 0;
    let weakest = 255;
    let gaps = 0;
    if (expected > 0 && lift) {
      const boundary = W + H - expected; // x' + y' on the clip edge
      for (let t = 3; t < expected - 3; t++) {
        const yN = Math.floor(H - expected + t);
        const xb = Math.floor(boundary - yN);
        let best = 0;
        // A pixel lies wholly inside the cut from two device px in: nearer the edge it
        // blends with the page, which is brighter than a dark fill and reads as a hairline.
        for (let k = -(dpr * 2 + 1); k <= -2; k++) {
          const xN = xb + k;
          if (xN < 0 || xN >= W) continue;
          const [ax, ay] = f(xN, yN);
          best = Math.max(best, lum(px(ax, ay)));
        }
        // Fill reference 5 CSS px inward along the diagonal's normal: a reference on the
        // same row lands on the straight border near the cut's end when the box is fractional.
        const [fx, fy] = f(Math.max(0, xb - dpr * 5), Math.max(0, yN - dpr * 5));
        const lift = best - lum(px(fx, fy));
        weakest = Math.min(weakest, lift);
        if (lift < 12) gaps++;
      }
    }
    result[corner] = { expected, measured, weakest: Math.round(weakest), gaps };
  }
  return result;
};

/** Check one element's four corners: each declared cut at its size with a hairline along it, the rest square. */
export async function checkCuts(page: Page, name: string, target: Locator, cuts: Cuts, lift = true, bg = BG) {
  const png = await target.screenshot({ animations: "disabled" });
  const r = await page.evaluate(analyze, { b64: png.toString("base64"), dpr: DPR, cuts, bg, lift });
  for (const corner of ["tl", "tr", "br", "bl"] as Corner[]) {
    const m = r[corner];
    check(`${name} ${corner}: ${m.expected ? `cut ${cuts[corner]}px` : "square"}`, () => {
      assert.ok(Math.abs(m.measured - m.expected) <= TOLERANCE_PX, `measured ${m.measured / DPR}px, expected ${m.expected / DPR}px`);
      if (m.expected && lift) assert.equal(m.gaps, 0, `${m.gaps} diagonal samples without a hairline (weakest lift ${m.weakest}, need ${MIN_EDGE_LIFT})`);
    });
  }
}

export async function cornerChecks(page: Page, selector = "[data-cuts]") {
  const ids = await page.$$eval(selector, (els) => els.map((e) => [e.id, e.getAttribute("data-cuts")!, e.getAttribute("data-edge") ?? ""]));
  for (const [id, spec, edge] of ids) await checkCuts(page, id, page.locator(`#${id}`), parseCuts(spec), edge !== "same-as-fill");
}
