/**
 * Frame cost of the canvas zoomed out: DOM mode (400 boxes, each an SVG of 50 elements) against paint mode (the same
 * boxes drawn on one 2D canvas, 15 operations each). Fits the 14500 x 23800 px world (zoom ~0.027), pans 120 frames by
 * 4 px, and reports frame p50/p95/max (rAF deltas), the main-thread work per frame (workP50/P95: rAF timestamp to a
 * message posted in the frame, so script, style, layout and paint recording; not raster), long tasks (Chromium only)
 * and the mount time.
 * Run: bun run test:perf:canvas [chromium|webkit ...] (default: both); RUNS=n repeats each.
 * Not a pass/fail check: it prints numbers for a release note.
 */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, webkit, type BrowserType } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const built = await Bun.build({ entrypoints: [join(here, "canvas-perf-demo.ts")], target: "browser", format: "esm" });
if (!built.success) throw new AggregateError(built.logs, "canvas-perf-demo bundle failed");
const bundle = await built.outputs[0].text();
const engines: Record<string, BrowserType> = { chromium, webkit };
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["chromium", "webkit"];
const runs = Number(process.env.RUNS ?? 1);
/* UNCAPPED=1: Chromium without vsync or a frame-rate limit, so a frame's delta is its full cost, not the display's period */
const args = process.env.UNCAPPED ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : [];

for (const name of names) {
  const browser = await engines[name].launch({ args: name === "chromium" ? args : [], executablePath: name === "chromium" ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined : undefined });
  try {
    console.log(`${name} ${browser.version()}`);
    for (let r = 0; r < runs; r++) for (const mode of ["dom", "paint"] as const) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
      await page.goto(pathToFileURL(join(here, "canvas.html")).href);
      await page.addScriptTag({ content: bundle, type: "module" });
      await page.waitForFunction(() => "__perf" in window);
      const out = await page.evaluate((m) => (window as any).__perf(m), mode);
      console.log("  " + JSON.stringify(out));
      await page.close();
    }
  } finally { await browser.close(); }
}
