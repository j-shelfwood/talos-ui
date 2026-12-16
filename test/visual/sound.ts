/**
 * Real-browser check for the sound kit (src/sound): every cue, the hold build
 * and a loading run render in Chromium's own Web Audio engine through an
 * OfflineAudioContext at full volume, and each output must be
 *   - non-silent (peak above -40 dBFS),
 *   - bounded (silent again by the length the cue reports, and under 1 s),
 *   - unclipped (peak below 1.0).
 * One cue also goes through a SoundKit at volume 1 to cover the master chain.
 * Run: bun run test:visual:sound   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright-core";

const built = await Bun.build({ entrypoints: [join(import.meta.dir, "../../src/sound/index.ts")], format: "esm", target: "browser" });
if (!built.success) throw new AggregateError(built.logs, "sound bundle failed");
const code = (await built.outputs[0].text()).replace(/^export\s*\{[^}]*\};?\s*$/m, "");

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.setContent("<!doctype html><title>sound</title>");
await page.addScriptTag({ content: `${code}\nwindow.talosSound = { CUE_NAMES, scheduleCue, SoundKit, holdVoice };` });

type Result = { name: string; reported: number; peak: number; audible: number };

const results: Result[] = await page.evaluate(async () => {
  const { CUE_NAMES, scheduleCue, holdVoice, SoundKit } = (window as any).talosSound;
  const SR = 48000;
  const FLOOR = 1e-3;
  const measure = async (name: string, reported: number, ctx: OfflineAudioContext) => {
    const data = (await ctx.startRendering()).getChannelData(0);
    let peak = 0;
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
      if (a > FLOOR) last = i;
    }
    return { name, reported, peak, audible: last / SR };
  };
  const out: Result[] = [];
  for (const name of CUE_NAMES) {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const reported = scheduleCue({ ctx, node: ctx.destination }, name, 0, { index: 3, seed: 7 });
    out.push(await measure(name, reported, ctx));
  }
  {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const v = holdVoice({ ctx, node: ctx.destination }, 0);
    v.set(0.5, 0.2);
    v.set(1, 0.5);
    v.release(0.8, 0.05);
    const tail = scheduleCue({ ctx, node: ctx.destination }, "hold-finish", 0.8);
    out.push(await measure("hold build + finish", 0.8 + tail, ctx));
  }
  {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    let end = 0;
    for (let i = 0; i < 6; i++) end = i * 0.12 + scheduleCue({ ctx, node: ctx.destination }, "tick", i * 0.12, { index: i });
    out.push(await measure("loading (6 ticks)", end, ctx));
  }
  {
    const ctx = new OfflineAudioContext(1, SR * 2, SR);
    const kit = new SoundKit({ context: () => ctx, storage: null });
    kit.enabled = true;
    kit.volume = 1;
    kit.unlock();
    if (!kit.play("success")) throw new Error("kit refused to play");
    out.push(await measure("kit: success at volume 1", 0.5, ctx));
  }
  return out;
});

await browser.close();

let failed = 0;
for (const r of results) {
  const problems: string[] = [];
  if (!(r.peak > 0.01)) problems.push(`silent (peak ${r.peak.toFixed(4)})`);
  if (!(r.peak < 1)) problems.push(`clips (peak ${r.peak.toFixed(3)})`);
  if (r.audible > r.reported + 0.01) problems.push(`sounds ${r.audible.toFixed(3)} s, reports ${r.reported.toFixed(3)} s`);
  if (r.name.startsWith("hold") ? r.audible > 1.5 : r.audible >= 1) problems.push(`too long (${r.audible.toFixed(3)} s)`);
  console.log(`${problems.length ? "FAIL" : "ok  "} ${r.name.padEnd(26)} peak ${r.peak.toFixed(3)}  audible ${(r.audible * 1000).toFixed(0)} ms${problems.length ? "  " + problems.join("; ") : ""}`);
  failed += problems.length ? 1 : 0;
}
assert.equal(results.length >= 26, true, `expected every cue plus hold, loading and kit runs, got ${results.length}`);
console.log(`sound: ${results.length - failed}/${results.length} renders non-silent, bounded and unclipped`);
process.exit(failed ? 1 : 0);
