// Canvas: an infinite, pannable and zoomable plane of boxes (nodes), the edges between them, horizontal bands (lanes) and
// a time axis, for any view that lays its things out in world coordinates. Generic: it knows boxes, not what they are; the
// view hands it render functions. Drawn on the .talos-graph chrome (talos-graph.css): the root becomes a .talos-graph. The
// dot grid is its own layer (.talos-graph__grid), moved by a transform of less than one cell per frame and resized only
// when the zoom changes, so a pan repaints nothing; --talos-graph-zoom (for counter-scaled strokes and text in the boxes) is
// written once a zoom settles (ZOOM_SETTLE_MS). A custom property on the root is inherited by every box and the root's
// background repaints under the world, so writing either per frame cost 50-150 ms a pan frame with a few hundred boxes
// in view (zoomed out).
//
//   pan, zoom     @xyflow/system XYPanZoom (d3-zoom): drag or two-finger scroll pans, pinch or Ctrl/⌘+scroll zooms,
//                 double-click zooms in; keys: arrows pan, + and - zoom, 0 fits everything, f fits the selection
//   semantic zoom `levels` maps the zoom to a level the render functions receive; a level change redraws every box
//   culling       only the boxes inside the viewport (plus a margin) are in the DOM, so thousands stay cheap
//   paint mode    with `paint`, below `paint.below` the nodes in view are drawn on one 2D <canvas> covering the stage
//                 (.talos-graph__paint, above the world as the node layer is above lanes and edges) instead of mounted;
//                 crossing it swaps the two in one frame. Clicks and hovers hit-test the scene's node boxes in world coords
//   time axis     sticky at the top (or the left edge when `orientation` is vertical), ticks from `time.tOf` (time-axis.ts)
//   lanes         bands in the world, their heads sticky at the left (or along the top when vertical) (lane.ts)
//   minimap       @xyflow/system XYMinimap: the world's boxes and the viewport; drag it to pan, scroll it to zoom; a toggle
//                 folds it (folded from the start on a narrow pane) (minimap.ts)
//
// Elements with the class `nopan` (no drag-pan) or `nowheel` (no scroll-pan) opt out of the gestures, as in xyflow.
// Usage: const c = new Canvas(root, { renderNode }); c.setScene(scene); c.fit(); c.select(id); c.on(...); c.destroy()
// or the factory in create.ts.
import { getViewportForBounds, PanOnScrollMode, type PanZoomInstance, XYPanZoom } from "@xyflow/system";
import { type Box, EDGE_STYLES, type EdgeStyle, edgeMarkers, edgeSvg } from "./edge";
import { bandsHtml, laneHeadsHtml, type LaneBand, type Orientation } from "./lane";
import { legendHtml, type LegendGroup } from "./legend";
import { Minimap } from "./minimap";
import type { TimeFormat } from "./ticks";
import { type AxisTime, timeAxisHtml } from "./time-axis";

/* `tone`: a minimap colour (info, success, warning, danger, accent; anything else is the foreground) */
export type CanvasNode = Box & { id: string; tone?: string };
/* `quiet`: drawn only while one of its ends is hovered or selected (weak links would otherwise criss-cross the plane) */
/* `channel`: a world x for a bracket between boxes stacked in one column (edge.ts edgePath) */
/* `badge`: SVG markup drawn at the midpoint, the caller's (not escaped) */
export type CanvasEdge = { id: string; from: string; to: string; kind: string; badge?: string; title?: string; quiet?: boolean; channel?: number };
export type CanvasScene<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode> = {
  nodes: N[]; edges: CanvasEdge[]; lanes: LaneBand[];
  /* the world's size; default: the far edge of the nodes and lanes */
  width?: number; height?: number;
  /* boxes drawn instead of nodes at the levels `clusterLevels` names (a far zoom) */
  clusters?: C[];
  /* the time axis; with `breaks`, each quiet stretch is also drawn across the world as a hatched strip */
  time?: AxisTime;
};
export type Viewport = { x: number; y: number; zoom: number };
/* What a painted node is drawn as: `lit` is the selection and its neighbours, `tracing` that a node is selected (the DOM
   dims the unlit nodes then, .is-tracing); the painter draws these states itself. */
export type PaintState = { zoom: number; selected: boolean; lit: boolean; tracing: boolean; hovered: boolean };
export type CanvasOptions<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode, L extends string = string> = {
  /* the node's inner HTML at a level; the canvas positions and sizes its box */
  renderNode: (n: N, level: L, selected: boolean) => string;
  /* a lane head's inner HTML (default: the lane's `head`, else its key, escaped) */
  renderLane?: (lane: LaneBand) => string;
  renderCluster?: (c: C, level: L) => string;
  /* the semantic zoom level at a zoom (default: one level, "default") */
  levels?: (zoom: number) => L;
  clusterLevels?: L[];
  /* the boxes an edge is drawn between, at a level (default: the nodes' own boxes) */
  edgeBox?: (n: N, level: L) => Box;
  /* the look of each edge kind (default EDGE_STYLES; give a `linked` entry for unknown kinds) */
  edgeStyles?: Record<string, EdgeStyle>;
  /* the time axis's timezone and locale (default: the runtime's) */
  timeAxis?: TimeFormat;
  /* a key in the bottom-left corner */
  legend?: LegendGroup[];
  minZoom?: number; maxZoom?: number;
  /* the lowest zoom fitNodes (a selection, the f key) goes to */
  fitFloor?: number;
  /* margin, in screen px, of culling */
  margin?: number;
  minimap?: boolean;
  /* where time runs: across (lanes are rows, the axis on top) or down (lanes are columns, the axis at the left) */
  orientation?: Orientation;
  /* below `below` (a zoom) the nodes are painted, not mounted: no .talos-graph__node exists. `node` draws one node in
     WORLD coordinates; the canvas has applied devicePixelRatio, pan and zoom to ctx and saves and restores around it. */
  paint?: { below: number; node: (ctx: CanvasRenderingContext2D, n: N, s: PaintState) => void };
};
type Listeners<L extends string> = {
  select: ((id: string | null) => void)[];
  hover: ((id: string | null, e: PointerEvent) => void)[];
  viewport: ((v: Viewport, level: L) => void)[];
  lane: ((key: string) => void)[];
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ROOT_CLASSES = ["talos-graph", "talos-graph--canvas"];
/* how long the zoom must hold before --talos-graph-zoom follows it (until then the boxes' strokes scale with the world) */
export const ZOOM_SETTLE_MS = 120;
/* the world's layer is made again at once when the zoom falls under this share of the scale it was rasterized at */
export const RASTER_DROP = 0.5;
let instances = 0;

export class Canvas<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode, L extends string = string> {
  private pane: HTMLElement; private world: HTMLElement; private bands: HTMLElement; private edgesSvg: SVGSVGElement; private edgeLayer: SVGGElement; private nodesEl: HTMLElement;
  private axis: HTMLElement; private heads: HTMLElement; private grid: HTMLElement; private cell: number; private gridZoom = 0; private minimap: Minimap | null = null;
  private panZoom: PanZoomInstance;
  private scene: Required<Pick<CanvasScene<N, C>, "nodes" | "edges" | "lanes" | "width" | "height">> & CanvasScene<N, C> = { width: 0, height: 0, nodes: [], edges: [], lanes: [] };
  private byId = new Map<string, N>();
  private shown = new Map<string, HTMLElement>();
  private vp: Viewport = { x: 0, y: 0, zoom: 1 };
  private level: L;
  private selected: string | null = null;
  private lit = new Set<string>();
  private hovered: string | null = null;
  private clustered = false;
  private painting = false;
  private paintEl: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private paintRaf = 0;
  private cull: (b: Box) => boolean = () => true;
  private raf = 0;
  private zoomVar: number | null = null;
  private zoomTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private rasterZoom: number | null = null;
  private rasterRaf = 0;
  private ns = `talos-graph-${++instances}`;
  private abort = new AbortController();
  private resize: ResizeObserver | null = null;
  private keyZoom: (e: KeyboardEvent) => void = () => {};
  private listeners: Listeners<L> = { select: [], hover: [], viewport: [], lane: [] };
  private get orientation(): Orientation { return this.o.orientation ?? "horizontal"; }
  private get levelOf(): (zoom: number) => L { return this.o.levels ?? (() => "default" as L); }
  private get minZoom() { return this.o.minZoom ?? 0.05; }
  private get maxZoom() { return this.o.maxZoom ?? 2.5; }

  constructor(private root: HTMLElement, private o: CanvasOptions<N, C, L>) {
    root.classList.add(...ROOT_CLASSES, `talos-graph--${this.orientation}`);
    root.tabIndex = 0;
    root.innerHTML = `<div class="talos-graph__grid" aria-hidden="true"></div><div class="talos-graph__stage"><div class="talos-graph__world"><div class="talos-graph__lanes"></div><svg class="talos-graph__edges" aria-hidden="true">${edgeMarkers(this.ns)}<g class="talos-graph__edge-layer"></g></svg><div class="talos-graph__nodes"></div></div>${o.paint ? `<canvas class="talos-graph__paint" aria-hidden="true" style="display:none"></canvas>` : ""}</div>
      <div class="talos-graph__axis nopan nowheel" aria-hidden="true"></div><div class="talos-graph__lane-heads nowheel"></div>${o.minimap === false ? "" : `<div class="talos-graph__minimap talos-graph__minimap--live nopan nowheel"></div>`}${o.legend?.length ? legendHtml(o.legend) : ""}`;
    const q = <E extends Element>(s: string) => root.querySelector<E>(s)!;
    this.pane = q(".talos-graph__stage"); this.world = q(".talos-graph__world"); this.bands = q(".talos-graph__lanes");
    this.edgesSvg = q(".talos-graph__edges"); this.edgeLayer = q(".talos-graph__edge-layer"); this.nodesEl = q(".talos-graph__nodes");
    if (o.paint) {
      this.paintEl = q<HTMLCanvasElement>(".talos-graph__paint");
      // a DOM without a 2D context (happy-dom) paints nothing; hit testing still works
      try { this.ctx = this.paintEl.getContext?.("2d") ?? null; } catch { this.ctx = null; }
    }
    this.axis = q(".talos-graph__axis"); this.heads = q(".talos-graph__lane-heads"); this.grid = q(".talos-graph__grid");
    this.cell = parseFloat(getComputedStyle(root).getPropertyValue("--talos-grid-cell")) || 32;
    this.level = this.levelOf(1);
    this.panZoom = XYPanZoom({
      domNode: this.pane, minZoom: this.minZoom, maxZoom: this.maxZoom, viewport: this.vp,
      translateExtent: [[-Infinity, -Infinity], [Infinity, Infinity]], onDraggingChange: (d) => root.classList.toggle("is-panning", d),
    });
    this.panZoom.update({ ...this.updateBase(), zoomActivationKeyPressed: false });
    // Ctrl or ⌘ held turns scrolling into zooming (a mouse wheel has no pinch)
    this.keyZoom = (e: KeyboardEvent) => this.panZoom.update({ ...this.updateBase(), zoomActivationKeyPressed: e.type === "keydown" && (e.metaKey || e.ctrlKey) });
    window.addEventListener("keydown", this.keyZoom, { signal: this.abort.signal }); window.addEventListener("keyup", this.keyZoom, { signal: this.abort.signal });
    if (o.minimap !== false) this.minimap = new Minimap(q(".talos-graph__minimap"), this.panZoom, () => [this.vp.x, this.vp.y, this.vp.zoom], () => this.size());
    this.bind();
    if (typeof ResizeObserver !== "undefined") { this.resize = new ResizeObserver(() => this.schedule()); this.resize.observe(root); }
  }
  private updateBase() {
    return {
      noWheelClassName: "nowheel", noPanClassName: "nopan", preventScrolling: true, panOnScroll: true, panOnDrag: true, panOnScrollMode: PanOnScrollMode.Free,
      panOnScrollSpeed: 0.8, zoomOnPinch: true, zoomOnScroll: false, zoomOnDoubleClick: true, userSelectionActive: false, lib: "talos", connectionInProgress: false,
      paneDragThreshold: 3, onTransformChange: ([x, y, zoom]: [number, number, number]) => { this.vp = { x, y, zoom }; this.schedule(); },
    };
  }

  on<K extends keyof Listeners<L>>(k: K, f: Listeners<L>[K][number]) { (this.listeners[k] as unknown[]).push(f); }
  size() { const r = this.pane.getBoundingClientRect(); return { width: r.width, height: r.height }; }
  viewport(): Viewport { return { ...this.vp }; }
  /* The selected node's id, or null. */
  selection() { return this.selected; }

  setScene(scene: CanvasScene<N, C>) {
    const lanes = scene.lanes.map((l) => ({ ...l, head: this.o.renderLane ? this.o.renderLane(l) : (l.head ?? esc(l.key)) }));
    const v = this.orientation === "vertical";
    const width = scene.width ?? Math.max(0, ...scene.nodes.map((n) => n.x + n.w), ...(v ? lanes.map((l) => l.at + l.size) : []));
    const height = scene.height ?? Math.max(0, ...scene.nodes.map((n) => n.y + n.h), ...(v ? [] : lanes.map((l) => l.at + l.size)));
    this.scene = { ...scene, lanes, width, height };
    this.byId = new Map(scene.nodes.map((n) => [n.id, n]));
    if (this.selected && !this.byId.has(this.selected)) { this.selected = null; this.lit.clear(); this.root.classList.remove("is-tracing"); }
    this.root.classList.toggle("talos-graph--timed", !!scene.time);
    this.world.style.width = `${width}px`; this.world.style.height = `${height}px`;
    this.edgesSvg.setAttribute("width", String(width)); this.edgesSvg.setAttribute("height", String(height));
    this.bands.innerHTML = bandsHtml(lanes, this.orientation) + (scene.time?.breaks ?? []).map((b) => `<div class="talos-graph__break" style="${v ? `top:${b.at}px;height:${b.size}px;left:0;width:${width}px` : `left:${b.at}px;width:${b.size}px;top:0;height:${height}px`}"></div>`).join("");
    for (const el of this.shown.values()) el.remove();
    this.shown.clear();
    const card = (n: N) => (this.o.edgeBox ? { ...this.o.edgeBox(n, this.level), id: n.id, tone: n.tone } : n);
    this.minimap?.setScene(width, height, lanes, scene.nodes.map(card), this.orientation, scene.time?.breaks);
    this.draw(true);
  }

  /* Fit a box (world coords), or everything, into view. */
  fit(b: Box | null = null, duration = 250) {
    const box = b ?? { x: 0, y: 0, w: this.scene.width, h: this.scene.height };
    const { width, height } = this.size();
    if (!width || !height || !box.w || !box.h) return;
    const v = getViewportForBounds({ x: box.x, y: box.y, width: box.w, height: box.h }, width, height, this.minZoom, this.maxZoom, 0.08);
    void this.panZoom.setViewport(v, { duration });
  }
  /* Fit the given nodes (the selection and what it links to, say), never below `fitFloor` (so the nodes stay readable):
     when they do not fit at that zoom, the first of them (the focus) is centred at it instead. */
  fitNodes(ids: string[], duration = 250) {
    const ns = ids.map((id) => this.byId.get(id)).filter((n): n is N => !!n);
    if (!ns.length) return;
    const x0 = Math.min(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y)), x1 = Math.max(...ns.map((n) => n.x + n.w)), y1 = Math.max(...ns.map((n) => n.y + n.h));
    const box = { x: x0 - 40, y: y0 - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 }, { width, height } = this.size(), floor = this.o.fitFloor ?? 0;
    if (!width || !height) return;
    const v = getViewportForBounds({ x: box.x, y: box.y, width: box.w, height: box.h }, width, height, this.minZoom, this.maxZoom, 0.08);
    if (v.zoom >= floor) { void this.panZoom.setViewport(v, { duration }); return; }
    const f = ns[0], b = this.o.edgeBox ? this.o.edgeBox(f, this.levelOf(floor)) : f;
    void this.panZoom.setViewport({ x: width / 2 - (b.x + b.w / 2) * floor, y: height / 2 - (b.y + b.h / 2) * floor, zoom: floor }, { duration });
  }
  /* Centre a world x (a time) without changing the zoom. */
  centreX(x: number, duration = 250) { const { width } = this.size(); void this.panZoom.setViewport({ ...this.vp, x: width / 2 - x * this.vp.zoom }, { duration }); }
  setViewport(v: Viewport, duration = 0) {
    void this.panZoom.setViewport({ ...v, zoom: Math.min(this.maxZoom, Math.max(this.minZoom, v.zoom)) }, { duration });
  }

  select(id: string | null) {
    this.selected = id;
    this.lit = new Set(id ? [id, ...this.scene.edges.filter((e) => e.from === id || e.to === id).flatMap((e) => [e.from, e.to])] : []);
    this.root.classList.toggle("is-tracing", !!id);
    for (const [k, el] of this.shown) { el.classList.toggle("is-selected", k === id); el.classList.toggle("is-lit", this.lit.has(k)); }
    this.drawEdges();
    this.repaint();
  }

  private schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(false); }); }

  private draw(force: boolean) {
    const { x, y, zoom } = this.vp;
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    this.drawGrid(x, y, zoom);
    this.writeZoom(zoom);
    if (this.rasterZoom === null) this.rasterZoom = zoom;
    else if (zoom < this.rasterZoom * RASTER_DROP) this.reraster(zoom);
    const level = this.levelOf(zoom);
    if (level !== this.level) { this.level = level; force = true; }
    this.root.dataset.level = level;
    const clustered = !!this.scene.clusters && !!this.o.renderCluster && (this.o.clusterLevels ?? []).includes(level);
    const painting = !!this.o.paint && zoom < this.o.paint.below && !clustered;
    if (painting !== this.painting) { this.painting = painting; force = true; if (!painting) this.root.classList.remove("is-pointing"); }
    if (force) { for (const el of this.shown.values()) el.remove(); this.shown.clear(); }
    const { width, height } = this.size(), m = (this.o.margin ?? 200) / zoom;
    const vx0 = -x / zoom - m, vy0 = -y / zoom - m, vx1 = (width - x) / zoom + m, vy1 = (height - y) / zoom + m;
    // a pane with no size yet (not laid out, or a DOM without layout) culls nothing
    const inView = !width || !height ? () => true : (b: Box) => b.x + b.w >= vx0 && b.x <= vx1 && b.y + b.h >= vy0 && b.y <= vy1;
    const boxes: (N | C)[] = clustered ? this.scene.clusters! : this.scene.nodes;
    const want = new Set<string>();
    if (!painting) for (const b of boxes) if (inView(b)) want.add(b.id);
    for (const [id, el] of this.shown) if (!want.has(id)) { el.remove(); this.shown.delete(id); }
    const frag = document.createDocumentFragment();
    for (const b of boxes) {
      if (!want.has(b.id) || this.shown.has(b.id)) continue;
      const el = document.createElement("div");
      el.className = clustered ? "talos-graph__cluster" : `talos-graph__node${b.id === this.selected ? " is-selected" : ""}${this.lit.has(b.id) ? " is-lit" : ""}`;
      el.dataset.id = b.id;
      el.style.cssText = `transform:translate(${b.x}px,${b.y}px);width:${b.w}px;height:${b.h}px`;
      el.innerHTML = clustered ? this.o.renderCluster!(b as C, level) : this.o.renderNode(b as N, level, b.id === this.selected);
      frag.append(el); this.shown.set(b.id, el);
    }
    this.nodesEl.append(frag);
    this.clustered = clustered; this.cull = inView;
    this.paint(width, height);
    this.drawEdges();
    const v = this.orientation === "vertical";
    this.axis.innerHTML = this.scene.time ? timeAxisHtml(this.scene.time, this.vp, v ? height : width, this.orientation, this.o.timeAxis) : "";
    this.heads.innerHTML = laneHeadsHtml(this.scene.lanes, this.vp, v ? width : height, this.orientation);
    this.minimap?.viewport();
    for (const f of this.listeners.viewport) f(this.viewport(), level);
  }

  /* The dot grid: a layer one cell larger on every side, shifted by the pan modulo a cell (a compositor move); its cell
     size, and so a repaint, only when the zoom changes. */
  private drawGrid(x: number, y: number, zoom: number) {
    const c = this.cell * zoom;
    if (zoom !== this.gridZoom) { this.gridZoom = zoom; this.grid.style.inset = `${-c}px`; this.grid.style.backgroundSize = `${c}px ${c}px`; }
    const m = (v: number) => ((v % c) + c) % c;
    this.grid.style.transform = `translate3d(${m(x)}px, ${m(y)}px, 0)`;
  }

  /* --talos-graph-zoom restyles every box: the first value at once, a change once it has held ZOOM_SETTLE_MS */
  private writeZoom(zoom: number) {
    if (zoom === this.zoomVar) {
      if (this.zoomTimer) { clearTimeout(this.zoomTimer); this.zoomTimer = 0; }
      if (this.rasterZoom !== null && zoom !== this.rasterZoom) this.reraster(zoom);
      return;
    }
    const set = () => {
      this.zoomTimer = 0; this.zoomVar = this.vp.zoom; this.root.style.setProperty("--talos-graph-zoom", String(this.vp.zoom));
      if (this.rasterZoom !== null && this.vp.zoom !== this.rasterZoom) this.reraster(this.vp.zoom);
    };
    if (this.zoomVar === null) return set();
    if (this.zoomTimer) clearTimeout(this.zoomTimer);
    this.zoomTimer = setTimeout(set, ZOOM_SETTLE_MS);
  }

  /* The world is its own compositor layer (will-change: transform), which the browser rasterizes at the scale it had
     when the layer was made and keeps while the zoom changes. Zoomed far out from there, the tiles of that scale in view
     run past the GPU budget and whole layers paint black, the page's header included (Chrome, 2026-12-06). So the layer
     is made again at the new scale: once a zoom settles, and at once when the zoom drops under RASTER_DROP of it. Two
     frames without will-change, then the stylesheet's value back. */
  private reraster(zoom: number) {
    this.rasterZoom = zoom;
    if (this.rasterRaf) cancelAnimationFrame(this.rasterRaf);
    this.world.style.willChange = "auto";
    this.rasterRaf = requestAnimationFrame(() => {
      this.rasterRaf = requestAnimationFrame(() => { this.rasterRaf = 0; this.world.style.removeProperty("will-change"); });
    });
  }

  /* The paint layer: shown only while painting (so the swap with the DOM nodes is one frame), its backing store the
     pane's size in device pixels; each call clears it and draws the nodes in view in scene order (the last on top). */
  private paint(width = this.size().width, height = this.size().height) {
    const el = this.paintEl;
    if (!el) return;
    el.style.display = this.painting ? "" : "none";
    const ctx = this.ctx;
    if (!ctx) return;
    const dpr = (typeof devicePixelRatio === "number" && devicePixelRatio) || 1, bw = Math.round(width * dpr), bh = Math.round(height * dpr);
    if (el.width !== bw || el.height !== bh) { el.width = bw; el.height = bh; } // resizing clears it
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, bw, bh); }
    if (!this.painting) return;
    const { x, y, zoom } = this.vp, node = this.o.paint!.node, inView = this.cull, tracing = !!this.selected;
    for (const n of this.scene.nodes) {
      if (!inView(n)) continue;
      ctx.save();
      ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * x, dpr * y);
      try { node(ctx, n, { zoom, selected: n.id === this.selected, lit: this.lit.has(n.id), tracing, hovered: n.id === this.hovered }); } finally { ctx.restore(); }
    }
  }
  /* repaint on the next frame (a selection or hover change), without the rest of draw() */
  private repaint() {
    if (!this.painting || this.paintRaf) return;
    this.paintRaf = requestAnimationFrame(() => { this.paintRaf = 0; this.paint(); });
  }
  /* The id of the topmost painted node under a client point (the last in scene order whose box holds it), or null. */
  private hit(cx: number, cy: number): string | null {
    const r = this.pane.getBoundingClientRect(), { x, y, zoom } = this.vp;
    const wx = (cx - r.left - x) / zoom, wy = (cy - r.top - y) / zoom, ns = this.scene.nodes;
    for (let i = ns.length - 1; i >= 0; i--) { const n = ns[i]; if (wx >= n.x && wx <= n.x + n.w && wy >= n.y && wy <= n.y + n.h) return n.id; }
    return null;
  }
  /* the node a pointer event is on: from the DOM when mounted, from a hit test while painting (only over the stage) */
  private nodeAt(e: MouseEvent, sel: string): string | null {
    const t = e.target as Element;
    if (this.painting) return t.closest?.(".talos-graph__stage") ? this.hit(e.clientX, e.clientY) : null;
    return t.closest?.<HTMLElement>(sel)?.dataset.id ?? null;
  }

  private lastEdges = "";
  private drawEdges() {
    const inView = this.cull;
    const level = this.level, box = (n: N) => (this.o.edgeBox ? this.o.edgeBox(n, level) : n);
    const near = (e: CanvasEdge) => !e.quiet || [e.from, e.to].some((x) => x === this.selected || x === this.hovered);
    const edges = this.clustered ? [] : this.scene.edges.filter(near);
    const html = edges.flatMap((e) => {
      const a = this.byId.get(e.from), b = this.byId.get(e.to);
      if (!a || !b) return [];
      const ba = box(a), bb = box(b);
      if (!inView({ x: Math.min(ba.x, bb.x), y: Math.min(ba.y, bb.y), w: Math.abs(bb.x - ba.x) + bb.w, h: Math.abs(bb.y - ba.y) + bb.h })) return [];
      return [edgeSvg(esc(e.id), esc(e.kind), ba, bb, { orientation: this.orientation, channel: e.channel, badge: e.badge, styles: this.o.edgeStyles ?? EDGE_STYLES, ns: this.ns, lit: this.lit.has(e.from) && this.lit.has(e.to) && (e.from === this.selected || e.to === this.selected), title: e.title ? esc(e.title) : undefined })];
    }).join("");
    if (html !== this.lastEdges) { this.edgeLayer.innerHTML = html; this.lastEdges = html; }
  }

  private bind() {
    const signal = this.abort.signal;
    let down: { x: number; y: number } | null = null;
    this.root.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; }, { signal });
    this.root.addEventListener("click", (e) => {
      const moved = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
      down = null;
      if (moved) return;
      const t = e.target as Element;
      if (t.closest("a, button, input, select, summary, .talos-graph__minimap, .talos-graph__legend")) {
        const lane = t.closest<HTMLElement>("[data-lane]")?.dataset.lane;
        if (lane !== undefined) for (const f of this.listeners.lane) f(lane);
        return;
      }
      const cl = t.closest<HTMLElement>(".talos-graph__cluster");
      if (cl) { const c = this.scene.clusters?.find((x) => x.id === cl.dataset.id); if (c) this.fit({ x: c.x, y: c.y, w: c.w, h: c.h }); return; }
      const id = this.nodeAt(e, ".talos-graph__node");
      for (const f of this.listeners.select) f(id);
    }, { signal });
    this.root.addEventListener("pointermove", (e) => {
      const id = this.nodeAt(e, ".talos-graph__node, .talos-graph__cluster");
      if (id !== this.hovered) { this.hovered = id; this.drawEdges(); this.repaint(); }
      if (this.painting) this.root.classList.toggle("is-pointing", id !== null);
      for (const f of this.listeners.hover) f(id, e);
    }, { signal });
    this.root.addEventListener("pointerleave", (e) => {
      if (this.painting) { this.root.classList.remove("is-pointing"); if (this.hovered !== null) { this.hovered = null; this.drawEdges(); this.repaint(); } }
      for (const f of this.listeners.hover) f(null, e);
    }, { signal });
    this.root.addEventListener("keydown", (e) => {
      if (e.target !== this.root || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = 90, { x, y, zoom } = this.vp, { width, height } = this.size();
      const zoomAt = (f: number) => { const z = Math.min(this.maxZoom, Math.max(this.minZoom, zoom * f)); const cx = width / 2, cy = height / 2; return { x: cx - ((cx - x) / zoom) * z, y: cy - ((cy - y) / zoom) * z, zoom: z }; };
      const moves: Record<string, Viewport | (() => void)> = {
        ArrowLeft: { x: x + step, y, zoom }, ArrowRight: { x: x - step, y, zoom }, ArrowUp: { x, y: y + step, zoom }, ArrowDown: { x, y: y - step, zoom },
        "+": zoomAt(1.25), "=": zoomAt(1.25), "-": zoomAt(0.8), "0": () => this.fit(), f: () => (this.selected ? this.fitNodes([...this.lit]) : this.fit()),
      };
      const m = moves[e.key];
      if (!m) return;
      e.preventDefault();
      if (typeof m === "function") m(); else void this.panZoom.setViewport(m, { duration: 120 });
    }, { signal });
  }

  /* Remove every listener (root, window, the pan/zoom and minimap gestures), the observer and the pending frame, and
     hand the root back empty. */
  destroy() {
    this.abort.abort();
    this.resize?.disconnect();
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.paintRaf) cancelAnimationFrame(this.paintRaf);
    if (this.rasterRaf) cancelAnimationFrame(this.rasterRaf);
    this.raf = 0; this.paintRaf = 0; this.rasterRaf = 0;
    if (this.zoomTimer) clearTimeout(this.zoomTimer);
    this.zoomTimer = 0;
    this.panZoom.destroy(); this.minimap?.destroy();
    // d3-zoom keeps its own listeners on the pane and the minimap svg; both leave the document with the root's children
    for (const k of Object.keys(this.listeners) as (keyof Listeners<L>)[]) this.listeners[k] = [];
    this.root.classList.remove(...ROOT_CLASSES, `talos-graph--${this.orientation}`, "talos-graph--timed", "is-tracing", "is-panning", "is-pointing");
    this.root.style.removeProperty("--talos-graph-zoom");
    delete this.root.dataset.level;
    this.root.removeAttribute("tabindex");
    this.root.innerHTML = "";
  }
}
