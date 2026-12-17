/**
 * Real-browser contract: instrument value labels stay whole and inside the element at narrow and wide stages.
 * Run: bun run test:visual   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 *
 *   - <talos-waterfall> with currency steps: no value label is clipped (no ellipsis, no overflow of its own
 *     box), no two labels overlap, and every label stays inside the host, at 260, 400 and 900 px stages,
 *     with two adjacent totals, and after the stage shrinks from 900 to 260 px (the resize refit)
 *   - <talos-percentile> with p99 near the right edge (and p05 near the left): every percentile label lies
 *     inside the element's box
 * and writes screenshots to $TMPDIR/talos-labels-{waterfall,percentile}-<case>.png.
 */
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const built = await Bun.build({ entrypoints: [join(here, "labels-demo.ts")], target: "browser", format: "esm" });
if (!built.success) throw new AggregateError(built.logs, "labels-demo bundle failed");
const bundle = await built.outputs[0].text();
const css = await Bun.file(join(here, "../../src/all.css")).text();

/** The step data the docs site's waterfall scenario feeds (a cloud-spend bridge in euros). */
const BRIDGE = [
  { label: "Nov", value: 9800 },
  { label: "compute", value: 1240 },
  { label: "egress", value: 310 },
  { label: "reserved", value: -1850 },
  { label: "tiering", value: -420 },
  { label: "run rate", total: true },
  { label: "ap-south", value: 2100 },
];

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
let failed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n").join("\n       ")}`);
  }
};

interface Box { text: string; left: number; right: number; clipped: boolean }

try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}
    body { margin: 0; padding: 24px; background: var(--talos-surface-0); color: var(--talos-text-primary); font-family: var(--talos-font-display); }
    .stage { padding: 16px; box-sizing: border-box; margin-bottom: 24px; }
  </style><main id="main"></main>`);
  await page.addScriptTag({ content: bundle, type: "module" });
  await page.waitForFunction(() => customElements.get("talos-waterfall") && customElements.get("talos-percentile"));

  /** Waterfall cases: the site's bridge at three stages; adjacent totals with a unit; a stage shrunk after render. */
  const SUBTOTAL_LAST = [...BRIDGE, { label: "sub", total: true }];
  const cases = [
    ...[260, 400, 900].map((width) => ({ name: `${width} px`, width, from: width, items: BRIDGE as unknown[], attrs: "" })),
    { name: "260 px, adjacent totals with a unit", width: 260, from: 260, items: SUBTOTAL_LAST, attrs: 'unit="/ month"' },
    { name: "900 px shrunk to 260 px", width: 260, from: 900, items: BRIDGE, attrs: "" },
  ];
  for (const c of cases) {
    await check(`waterfall labels whole and inside at ${c.name}`, async () => {
      const boxes = await page.evaluate(
        async ({ width, from, items, attrs }) => {
          const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const main = document.getElementById("main")!;
          main.innerHTML = `<div class="stage" id="stage" style="width:${from}px"><talos-waterfall id="wf" static total-label="Dec" format="currency" currency="EUR" precision="0" locale="en" warn="11000" crit="12500" label="spend bridge" ${attrs}></talos-waterfall></div>`;
          const el = document.getElementById("wf") as HTMLElement & { items: unknown };
          el.items = items;
          await frames();
          if (from !== width) {
            document.getElementById("stage")!.style.width = `${width}px`;
            await frames();
          }
          const host = el.getBoundingClientRect();
          return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="value"]')]
            .filter((v) => getComputedStyle(v).visibility !== "hidden" && v.textContent)
            .map((v) => {
              const r = v.getBoundingClientRect();
              return {
                text: v.textContent!,
                left: r.left - host.left,
                right: r.right - host.left,
                clipped: v.scrollWidth > v.clientWidth + 0.5 || r.right > host.right + 0.5 || r.left < host.left - 0.5,
              };
            });
        },
        c,
      );
      await page.locator("#stage").screenshot({ path: join(tmpdir(), `talos-labels-waterfall-${c.name.replace(/\W+/g, "-")}.png`) });
      assert.ok(boxes.length >= 1, `expected the final total labelled at least, got ${JSON.stringify(boxes)}`);
      const clipped = boxes.filter((b: Box) => b.clipped).map((b: Box) => b.text);
      assert.deepEqual(clipped, [], "clipped value labels");
      const sorted = [...boxes].sort((a: Box, b: Box) => a.left - b.left);
      for (let i = 1; i < sorted.length; i++) {
        assert.ok(sorted[i].left >= sorted[i - 1].right - 0.5, `"${sorted[i - 1].text}" overlaps "${sorted[i].text}"`);
      }
    });
  }

  for (const width of [260, 400, 900]) {
    await check(`percentile labels inside the element at ${width} px`, async () => {
      const out = await page.evaluate(async (width) => {
        const main = document.getElementById("main")!;
        const w = Math.min(320, width - 32);
        main.innerHTML = `<div class="stage" id="stage" style="width:${width}px">
          <talos-percentile id="pr" static p05="2" p25="45" p50="60" p75="78" p90="150" p99="380" min="0" max="390" warn="400" crit="700" label="request latency" unit="ms" width="${w}"></talos-percentile>
          <talos-percentile id="pr2" static p05="24" p25="45" p50="60" p75="78" p90="150" p99="372" min="0" max="400" unit="ms" width="${w}"></talos-percentile></div>`;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const outside: string[] = [];
        for (const id of ["pr", "pr2"]) {
          const el = document.getElementById(id)!;
          const host = el.getBoundingClientRect();
          for (const t of el.shadowRoot!.querySelectorAll("text")) {
            const r = t.getBoundingClientRect();
            if (r.left < host.left - 0.5 || r.right > host.right + 0.5) outside.push(`${id} "${t.textContent}" ${r.left - host.left | 0}..${r.right - host.left | 0} of 0..${host.width | 0}`);
          }
        }
        return outside;
      }, width);
      await page.locator("#stage").screenshot({ path: join(tmpdir(), `talos-labels-percentile-${width}.png`) });
      assert.deepEqual(out, [], "labels outside the element");
    });
  }

  await check("no page errors", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
}
console.log(failed ? `labels: ${failed} failed` : "labels: all checks passed");
process.exit(failed ? 1 : 0);
