/**
 * The chamfer contract inside shadow roots (src/wc/chamfer.ts): every component
 * with a cut surface is measured like the light-DOM kit, on the native path and
 * on the gradient path. Called from chamfer.ts; runs alone with
 * `bun test/visual/shadow-cuts.ts`.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import { checkCuts, type Cuts } from "./corners";
import { DPR, failures } from "./harness";

/** Black: a page pixel blended into the clip edge is never brighter than the fill, so it cannot pass for a hairline. */
const BG: [number, number, number] = [0, 0, 0];
const IMG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90"/></svg>')}`;

const HTML = /* html */ `
  <talos-rating id="rating" value="3" max="5" style="--talos-rating-size:40px"></talos-rating>
  <talos-number-field id="field" label="Quantity" value="5"></talos-number-field>
  <talos-combobox id="combobox" label="Host"><option value="a">a</option></talos-combobox>
  <talos-time-picker id="time" label="Start" value="10:30"></talos-time-picker>
  <talos-color-picker id="color" value="#336699"></talos-color-picker>
  <talos-file-upload id="upload" label="Log"></talos-file-upload>
  <talos-signature-pad id="sign" label="Sign"></talos-signature-pad>
  <talos-expanding-picker id="expand" label="Plan"><div value="a" label="A">one</div><div value="b" label="B">two</div></talos-expanding-picker>
  <talos-wheel-picker id="wheel" label="Hour"><option value="1">1</option><option value="2">2</option></talos-wheel-picker>
  <talos-number-pad id="pad" value="12"></talos-number-pad>
  <talos-seat-map id="seats" rows="2" cols="3" taken="A3" style="--talos-seat-size:32px"></talos-seat-map>
  <talos-range-slider id="range" min="0" max="10" value="2 8"></talos-range-slider>
  <talos-palette id="palette"></talos-palette>
  <talos-audio id="audio" label="Log"></talos-audio>
  <talos-calendar id="calendar" value="2026-12-01"></talos-calendar>
  <talos-theme-toggle id="theme"></talos-theme-toggle>
  <talos-cover id="cover" style="width:240px;height:120px">x<span slot="cover">Open</span></talos-cover>
  <talos-picture id="picture" ratio="16/9" style="width:200px"><img src="${IMG}" alt="x"></talos-picture>
  <talos-before-after id="compare" ratio="16/9" style="width:240px"><img slot="before" src="${IMG}" alt=""><img slot="after" src="${IMG}" alt=""></talos-before-after>
  <talos-preview-rail id="rail" style="margin-top:160px;width:300px"></talos-preview-rail>
  <talos-gallery id="gallery" min="120px" style="width:300px"><img id="thumb" src="${IMG}" alt="x"><div id="tile">no picture</div></talos-gallery>`;

const TWO = (px: number): Cuts => ({ tr: px, bl: px });

/** [name, selector through the shadow root, cuts, edge and fill share a colour]. */
const CASES: [string, string, Cuts, boolean?][] = [
  ["rating hollow mark", "#rating .mark >> nth=4", { tr: 12 }],
  ["rating lit mark", "#rating .mark >> nth=0", { tr: 12 }, true],
  ["field", "#field .field", { br: 8 }],
  ["combobox", "#combobox .field", { br: 8 }],
  ["time-picker", "#time .field", { tr: 8 }],
  ["color-picker", "#color .panel", TWO(14)],
  ["file-upload", "#upload .zone", TWO(14)],
  ["signature-pad", "#sign .pad", TWO(14)],
  ["expanding-picker", "#expand .group", { tr: 14 }],
  ["wheel-picker", "#wheel .frame", TWO(14)],
  ["number-pad", "#pad .readout", { br: 8 }],
  ["seat", "#seats .seat >> nth=0", { br: 5 }],
  ["taken seat", "#seats .seat >> nth=2", { br: 5 }],
  ["range-slider thumb", "#range .thumb >> nth=0", {}],
  ["palette swatch", "#palette .swatch", { br: 8 }],
  ["audio", "#audio .player", { br: 10 }],
  ["calendar", "#calendar .panel", TWO(14)],
  ["theme-toggle", "#theme button", TWO(6)],
  ["cover", "#cover .cover", TWO(10)],
  ["picture", "#picture .frame", { br: 10 }],
  ["before-after", "#compare .frame", { br: 10 }],
  ["before-after handle", "#compare .handle", { br: 7 }],
  ["preview-rail", "#rail .preview", { br: 8 }],
  ["gallery tile", "#tile", { br: 10 }],
];

export async function shadowCutChecks(browser: Browser): Promise<void> {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/index.ts")], target: "browser" });
  const native = await bundle.outputs[0].text();
  const fallback = native.replaceAll("@supports (corner-shape: bevel)", "@supports (corner-shape: talos-unsupported)");
  if (fallback === native) throw new Error("no native @supports block in the bundle");

  await Promise.all(
    [["native", native] as const, ["fallback", fallback] as const].map(async ([path, code]) => {
      const page = await browser.newPage({ viewport: { width: 1000, height: 3600 }, deviceScaleFactor: DPR });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setContent(`<!doctype html><html lang="en"><body style="margin:20px;background:#000;color:#eee;--talos-overlay-scrim:transparent;display:grid;gap:20px;justify-items:start">${HTML}</body></html>`);
      await page.addScriptTag({ content: code, type: "module" });
      await page.waitForFunction(() => customElements.get("talos-rating") !== undefined);
      await page.evaluate((src) => {
        const el = (id: string) => document.getElementById(id) as any;
        el("palette").colors = [{ hex: "#1f6feb", rgb: [31, 111, 235], share: 1 }];
        el("rail").items = [{ label: "One" }, { label: "Two", src }, { label: "Three" }];
        // The drop zone's dashes run round the cut too; a solid line has no gaps to sample.
        el("upload").shadowRoot.querySelector(".zone").style.borderStyle = "solid";
        // The colour controls lie within 5px of the cuts, where the fill is sampled.
        for (const n of el("color").shadowRoot.querySelector(".panel").children) n.style.visibility = "hidden";
      }, IMG);
      await page.locator("#rail .tick >> nth=1").focus();
      const cut = (await page.locator("#range .thumb >> nth=0").evaluate((e) => (e as HTMLElement).offsetWidth)) * 0.3;
      for (const [name, selector, cuts, sameAsFill] of CASES)
        await checkCuts(page, `${path}: ${name}`, page.locator(selector), name === "range-slider thumb" ? { tr: cut } : cuts, !sameAsFill, BG);
      // A replaced element paints over its own background, so only the native border can follow its cut.
      if (path === "native") await checkCuts(page, "native: gallery image", page.locator("#thumb"), { br: 10 }, true, BG);

      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${path}.png` });
      await page.evaluate((src) => {
        document.body.innerHTML = `<talos-picture-viewer id="viewer" src="${src}" alt="x"></talos-picture-viewer>`;
        (document.getElementById("viewer") as any).show();
      }, IMG);
      await checkCuts(page, `${path}: picture-viewer`, page.locator("#viewer dialog"), { br: 14 }, true, BG);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/viewer-${path}.png` });
      await page.close();
    }),
  );
}

if (import.meta.main) {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  await shadowCutChecks(browser);
  await browser.close();
  console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
  process.exit(failures.length ? 1 : 0);
}
