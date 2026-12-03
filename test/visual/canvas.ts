/**
 * Real-browser contract for the canvas module (src/canvas) on the .talos-graph chrome.
 * Run: bun run test:visual:canvas   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 *
 * Bundles test/visual/canvas-demo.ts (with @xyflow/system), injects it into canvas.html, and checks:
 *   - the scene renders: nodes, edge paths, lanes and their heads, axis ticks, minimap blocks, legend
 *   - a mouse drag on the stage pans the world and moves the dot grid (--talos-graph-x)
 *   - the dot grid scales with the zoom (--talos-graph-zoom drives background-size)
 *   - a click on a node selects it and traces its edges
 *   - destroy empties the root
 * and writes a screenshot to $TMPDIR/talos-canvas.png.
 */
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const built = await Bun.build({ entrypoints: [join(here, "canvas-demo.ts")], target: "browser", format: "esm" });
if (!built.success) throw new AggregateError(built.logs, "canvas-demo bundle failed");
const bundle = await built.outputs[0].text();

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
let failed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  try { await fn(); console.log(`  ok   ${name}`); } catch (e) { failed++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n").join("\n       ")}`); }
};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(join(here, "canvas.html")).href);
  await page.addScriptTag({ content: bundle, type: "module" });
  await page.waitForSelector(".talos-graph__node");
  await page.waitForTimeout(100);

  await check("the scene renders on the talos-graph chrome", async () => {
    const s = await page.evaluate(() => {
      const q = (sel: string) => document.querySelectorAll(sel);
      return {
        root: document.getElementById("graph")!.className,
        nodes: [...q(".talos-graph__node")].map((n) => n.getAttribute("data-id")).join(","),
        edges: [...q(".talos-graph__edge path")].filter((p) => (p.getAttribute("d") ?? "").startsWith("M")).length,
        lanes: q(".talos-graph__lane").length, heads: q(".talos-graph__lane-head").length,
        ticks: q(".talos-graph__tick").length, gaps: q(".talos-graph__gap").length,
        mm: q(".talos-graph__minimap-node").length, legend: q(".talos-graph__legend-entry").length,
        axisH: document.querySelector<HTMLElement>(".talos-graph__axis")!.getBoundingClientRect().height,
      };
    });
    assert.match(s.root, /talos-graph talos-graph--canvas talos-graph--horizontal/);
    // n7 lies past the pane plus the culling margin: in the minimap, not in the DOM
    assert.equal(s.nodes, "n0,n1,n2,n3,n4,n5,n6"); assert.equal(s.edges, 7); // n6 -> n7 crosses the view, so it stays assert.equal(s.lanes, 4); assert.equal(s.heads, 4); assert.equal(s.mm, 8);
    assert.equal(s.legend, 7);
    assert.ok(s.ticks >= 3, `ticks ${s.ticks}`); assert.ok(s.gaps >= 1, `gaps ${s.gaps}`);
    assert.equal(s.axisH, 26);
  });

  await check("no page errors", async () => assert.deepEqual(errors, []));

  await check("a drag on the empty stage pans the world and the dot grid", async () => {
    const before = await page.evaluate(() => (window as any).__canvas.viewport());
    await page.mouse.move(700, 600); await page.mouse.down(); await page.mouse.move(600, 550, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(50);
    const after = await page.evaluate(() => ({ v: (window as any).__canvas.viewport(), x: getComputedStyle(document.getElementById("graph")!).getPropertyValue("--talos-graph-x").trim(), t: document.querySelector<HTMLElement>(".talos-graph__world")!.style.transform }));
    assert.equal(Math.round(after.v.x - before.x), -100); assert.equal(Math.round(after.v.y - before.y), -50);
    assert.equal(after.x, `${after.v.x}px`);
    assert.match(after.t, /^translate\(-100px, -50px\) scale\(1\)$/);
  });

  await check("the dot grid scales with the zoom", async () => {
    await page.evaluate(() => (window as any).__canvas.setViewport({ x: 0, y: 0, zoom: 1.5 }));
    await page.waitForTimeout(50);
    const bs = await page.evaluate(() => getComputedStyle(document.getElementById("graph")!).backgroundSize);
    assert.equal(bs, "48px 48px"); // --talos-grid-cell 32px x 1.5
  });

  await check("a click on a node selects it and traces its edges", async () => {
    await page.evaluate(() => (window as any).__canvas.setViewport({ x: 0, y: 0, zoom: 1 }));
    await page.waitForTimeout(50);
    await page.click('.talos-graph__node[data-id="n1"]');
    const s = await page.evaluate(() => ({
      tracing: document.getElementById("graph")!.classList.contains("is-tracing"),
      selected: document.querySelector('.talos-graph__node[data-id="n1"]')!.classList.contains("is-selected"),
      lit: document.querySelectorAll(".talos-graph__edge.is-lit").length,
      dim: getComputedStyle(document.querySelector(".talos-graph__edge:not(.is-lit)")!).opacity,
    }));
    assert.deepEqual(s, { tracing: true, selected: true, lit: 3, dim: "0.18" });
  });

  const shot = join(tmpdir(), "talos-canvas.png");
  await page.screenshot({ path: shot });
  console.log(`  shot ${shot}`);

  await check("destroy empties the root", async () => {
    const html = await page.evaluate(() => { (window as any).__canvas.destroy(); return document.getElementById("graph")!.outerHTML; });
    assert.equal(html, '<main id="graph" class="" style=""></main>');
  });
} finally {
  await browser.close();
}
if (failed) { console.log(`\n${failed} canvas check(s) failed`); process.exit(1); }
console.log("\nall canvas checks passed");
