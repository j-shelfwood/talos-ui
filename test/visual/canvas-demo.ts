// The static scene of test/visual/canvas.html: four lanes, a day of items on a compressed time axis (timeScale), an edge
// of every default kind, the default legend and the minimap. Bundled and injected by test/visual/canvas.ts.
import { createCanvas, EDGE_STYLES, edgeLegend, timeScale, type CanvasNode, type PaintState } from "../../src/canvas/index";

type DemoNode = CanvasNode & { title: string; lane: string };
const H = 3_600_000, since = Date.UTC(2026, 10, 19, 6), until = since + 30 * H;
const lanes = ["ingest", "build", "deploy", "review"];
const items: { lane: number; at: number; title: string; tone?: string }[] = [
  { lane: 0, at: 1 * H, title: "fetch feed" }, { lane: 1, at: 2 * H, title: "compile", tone: "info" },
  { lane: 1, at: 3.5 * H, title: "test suite", tone: "danger" }, { lane: 2, at: 5 * H, title: "release", tone: "success" },
  { lane: 3, at: 6 * H, title: "review", tone: "warning" }, { lane: 0, at: 20 * H, title: "fetch feed" },
  { lane: 1, at: 21 * H, title: "compile", tone: "info" }, { lane: 2, at: 23 * H, title: "release", tone: "success" },
];
const scale = timeScale(items.map((i) => since + i.at), since, until, { origin: 20, pxPerMs: 160 / H, before: H / 2, after: H, minGap: 4 * H, breakPx: 28 });
const LANE = 110;
const nodes: DemoNode[] = items.map((i, n) => ({ id: `n${n}`, x: scale.pos(since + i.at), y: i.lane * LANE + 36, w: 140, h: 46, title: i.title, lane: lanes[i.lane], tone: i.tone }));
const kinds = Object.keys(EDGE_STYLES);
const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 4], [5, 6], [6, 7]].map(([a, b], k) => ({ id: `e${k}`, from: `n${a}`, to: `n${b}`, kind: kinds[k % kinds.length] }));

/* paint mode's painter: the .demo-node box (canvas.html) drawn in world coordinates, its colours read from the tokens */
const css = getComputedStyle(document.documentElement), tok = (n: string) => css.getPropertyValue(n).trim();
const paintNode = (ctx: CanvasRenderingContext2D, n: DemoNode, s: PaintState) => {
  ctx.globalAlpha = s.tracing && !s.lit ? 0.35 : 1;
  ctx.fillStyle = tok("--talos-surface-2"); ctx.fillRect(n.x, n.y, n.w, n.h);
  ctx.strokeStyle = s.selected ? tok("--talos-foreground") : tok("--talos-edge-default"); ctx.lineWidth = 1; ctx.strokeRect(n.x + 0.5, n.y + 0.5, n.w - 1, n.h - 1);
  ctx.fillStyle = tok("--talos-text-primary"); ctx.font = `12px ${tok("--talos-font-display")}`; ctx.fillText(n.title, n.x + 8, n.y + 18);
};
const mount = (paint: boolean) => createCanvas<DemoNode>(document.getElementById("graph")!, {
  scene: {
    nodes, edges,
    lanes: lanes.map((key, i) => ({ key, at: i * LANE, size: LANE })),
    width: scale.end + 40, height: lanes.length * LANE,
    time: { tOf: scale.time, pOf: scale.pos, pxPerMs: scale.pxPerMs, breaks: scale.breaks },
  },
  renderNode: (n) => `<div class="demo-node">${n.title}<small>${n.lane}</small></div>`,
  renderLane: (l) => `<b>${l.key[0].toUpperCase()}</b><span>${l.key}</span>`,
  timeAxis: { tz: "UTC", locale: "en-GB" },
  legend: [{ title: "Edges", entries: edgeLegend() }],
  viewport: { x: 0, y: 0, zoom: 1 },
  ...(paint ? { paint: { below: 0.6, node: paintNode } } : {}),
});
Object.assign(window, { __canvas: mount(false), __mount: mount });
