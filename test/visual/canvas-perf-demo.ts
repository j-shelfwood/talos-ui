// The perf scene of test/visual/canvas-perf.ts: 400 boxes on a 20 x 20 grid (world 14500 x 23800 px, like fleet-ui's
// Cascades view zoomed out), each box in DOM mode an SVG of 50 elements, in paint mode 15 canvas operations.
// window.__perf(mode) mounts it, fits it, pans 120 frames and returns the frame times and long tasks.
import { createCanvas, type CanvasNode } from "../../src/canvas/index";

const COLS = 20, ROWS = 20, W = 560, H = 960, PX = 725, PY = 1190;
const nodes: CanvasNode[] = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) nodes.push({ id: `b${r}-${c}`, x: c * PX + 80, y: r * PY + 115, w: W, h: H });
const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, from: nodes[i].id, to: n.id, kind: "causes" }));

/* 50 SVG elements: 16 rects, 16 paths, 16 texts, 2 lines */
const svg = (() => {
  let s = "";
  for (let i = 0; i < 16; i++) {
    const y = 20 + i * 56;
    s += `<rect x="20" y="${y}" width="520" height="44" fill="none" stroke="currentColor" stroke-width="1"/>`;
    s += `<path d="M40 ${y + 22}h80l20 -10h60" fill="none" stroke="currentColor"/>`;
    s += `<text x="220" y="${y + 28}" font-size="14" fill="currentColor">step ${i}</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" style="display:block;color:#ccc">${s}<line x1="0" y1="0" x2="${W}" y2="0" stroke="#888"/><line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#888"/></svg>`;
})();
/* 15 operations: the box, its border, 5 rects, 5 paths, 3 texts */
const paintNode = (ctx: CanvasRenderingContext2D, n: CanvasNode) => {
  ctx.fillStyle = "#151515"; ctx.fillRect(n.x, n.y, n.w, n.h);
  ctx.strokeStyle = "#888"; ctx.lineWidth = 1; ctx.strokeRect(n.x, n.y, n.w, n.h);
  ctx.strokeStyle = "#ccc";
  for (let i = 0; i < 5; i++) {
    const y = n.y + 20 + i * 180;
    ctx.strokeRect(n.x + 20, y, 520, 44);
    ctx.beginPath(); ctx.moveTo(n.x + 40, y + 22); ctx.lineTo(n.x + 120, y + 22); ctx.lineTo(n.x + 140, y + 12); ctx.lineTo(n.x + 200, y + 12); ctx.stroke();
  }
  ctx.fillStyle = "#ccc"; ctx.font = "14px sans-serif";
  for (let i = 0; i < 3; i++) ctx.fillText(`step ${i}`, n.x + 220, n.y + 48 + i * 300);
};

const raf = () => new Promise<number>((r) => requestAnimationFrame(r));
/* a frame's main-thread work: from its rAF timestamp (frame start) to a message posted in it, which runs after the
   frame's rAF callbacks, style, layout and paint recording (raster and compositing happen off the main thread) */
const ch = new MessageChannel(), posted: ((t: number) => void)[] = [];
ch.port1.onmessage = () => posted.shift()?.(performance.now());
const frame = () => new Promise<{ t: number; work: number }>((r) => requestAnimationFrame((t) => { posted.push((end) => r({ t, work: end - t })); ch.port2.postMessage(0); }));
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

async function perf(mode: "dom" | "paint") {
  const root = document.getElementById("graph")!;
  const t0 = performance.now();
  const h = createCanvas(root, { scene: { nodes, edges, lanes: [] }, renderNode: () => svg, minZoom: 0.01, viewport: { x: 0, y: 0, zoom: 0.03 }, ...(mode === "paint" ? { paint: { below: 0.2, node: paintNode } } : {}) });
  h.canvas.fit(null, 0);
  await raf(); await raf();
  const mount = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 400));
  const long: number[] = [];
  const po = typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("longtask")
    ? new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(e.duration); }) : null;
  po?.observe({ type: "longtask" });
  const v = h.viewport(), dt: number[] = [], work: number[] = [];
  let last = (await frame()).t;
  for (let i = 1; i <= 120; i++) {
    h.setViewport({ ...v, x: v.x - i * 4 });
    const f = await frame(); dt.push(f.t - last); work.push(f.work); last = f.t;
  }
  await raf(); await new Promise((r) => setTimeout(r, 100));
  po?.disconnect();
  const out = {
    mode, zoom: +h.viewport().zoom.toFixed(4), domNodes: root.querySelectorAll(".talos-graph__node").length, elements: root.querySelectorAll("*").length,
    mountMs: +mount.toFixed(1), p50: +q(dt, 0.5).toFixed(1), p95: +q(dt, 0.95).toFixed(1), max: +Math.max(...dt).toFixed(1),
    workP50: +q(work, 0.5).toFixed(1), workP95: +q(work, 0.95).toFixed(1),
    longTasks: po ? long.length : "n/a", longTaskMs: po ? +long.reduce((a, b) => a + b, 0).toFixed(0) : "n/a",
  };
  h.destroy();
  return out;
}
Object.assign(window, { __perf: perf });
