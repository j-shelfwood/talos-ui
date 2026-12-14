import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { createCanvas, type CanvasScene, type Viewport } from "./index";
import { type PaintState, RASTER_DROP, ZOOM_SETTLE_MS } from "./canvas";

/* happy-dom has no layout: give every element an 800 x 600 box so fit, culling and the lane heads have a pane. */
const rect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, toJSON() {} } as DOMRect; };
});
afterAll(() => { HTMLElement.prototype.getBoundingClientRect = rect; });

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const host = () => { const el = document.createElement("div"); document.body.append(el); return el; };
afterEach(() => { document.body.innerHTML = ""; });

type N = { id: string; x: number; y: number; w: number; h: number; label: string };
const scene = (n = 3): CanvasScene<N> => ({
  nodes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, x: 40 + i * 200, y: 20 + i * 60, w: 120, h: 40, label: `Node ${i}` })),
  edges: n > 1 ? [{ id: "e0", from: "n0", to: "n1", kind: "causes" }, ...(n > 2 ? [{ id: "e1", from: "n1", to: "n2", kind: "mentions" }] : [])] : [],
  lanes: [{ key: "a", at: 0, size: 100 }, { key: "b", at: 100, size: 200 }],
});
const renderNode = (n: N, _level: string, selected: boolean) => `<b class="lbl">${n.label}${selected ? "*" : ""}</b>`;
const click = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 5, clientY: 5 }));

describe("createCanvas", () => {
  test("renders the scene on the talos-graph chrome and updates it", () => {
    const el = host();
    const c = createCanvas(el, { scene: scene(3), renderNode, renderLane: (l) => `<i>${l.key.toUpperCase()}</i>` });
    expect(el.classList.contains("talos-graph")).toBe(true);
    expect(el.classList.contains("talos-graph--canvas")).toBe(true);
    expect([...el.querySelectorAll(".talos-graph__node")].map((n) => n.textContent)).toEqual(["Node 0", "Node 1", "Node 2"]);
    expect(el.querySelectorAll(".talos-graph__lane").length).toBe(2);
    expect([...el.querySelectorAll(".talos-graph__lane-head")].map((h) => h.textContent)).toEqual(["A", "B"]);
    expect(el.querySelectorAll(".talos-graph__edge").length).toBe(2);
    expect(el.querySelector(".talos-graph__edge--strong")?.getAttribute("data-edge")).toBe("e0");
    expect(el.querySelector(".talos-graph__minimap")).not.toBeNull();

    c.update({ ...scene(1), nodes: [{ id: "z", x: 0, y: 0, w: 50, h: 50, label: "Zed" }] });
    expect([...el.querySelectorAll(".talos-graph__node")].map((n) => n.textContent)).toEqual(["Zed"]);
    expect(el.querySelectorAll(".talos-graph__edge").length).toBe(0);
    c.destroy();
  });

  test("a time axis renders ticks in the given zone and only on a timed scene", () => {
    const el = host();
    const t0 = Date.UTC(2026, 10, 19, 12), msPerPx = 60_000; // 800 px = 13 h 20 m
    const c = createCanvas(el, { scene: scene(2), renderNode, viewport: { x: 0, y: 0, zoom: 1 }, timeAxis: { tz: "UTC", locale: "en-GB" } });
    expect(el.classList.contains("talos-graph--timed")).toBe(false);
    expect(el.querySelector(".talos-graph__axis")!.innerHTML).toBe("");
    c.update({ ...scene(2), time: { tOf: (p) => t0 + p * msPerPx } });
    expect(el.classList.contains("talos-graph--timed")).toBe(true);
    const ticks = [...el.querySelectorAll(".talos-graph__tick")].map((t) => t.textContent);
    expect(ticks.length).toBeGreaterThan(3);
    expect(ticks).toContain("15:00"); // 3 h steps: 1 h is 60 px here, under the 80 px minimum
    expect(ticks).toContain("Fri 20-11"); // UTC midnight, a major tick
    c.destroy();
  });

  test("a click on a node selects it, lights its edges and calls onSelect; the plane clears it", () => {
    const el = host(), seen: (string | null)[] = [];
    const c = createCanvas(el, { scene: scene(3), renderNode, onSelect: (id) => seen.push(id) });
    click(el.querySelector('[data-id="n1"] .lbl')!);
    expect(seen).toEqual(["n1"]);
    expect(el.classList.contains("is-tracing")).toBe(true);
    expect(el.querySelector('[data-id="n1"]')!.classList.contains("is-selected")).toBe(true);
    expect([...el.querySelectorAll(".talos-graph__node.is-lit")].map((n) => n.getAttribute("data-id")).sort()).toEqual(["n0", "n1", "n2"]);
    expect(el.querySelectorAll(".talos-graph__edge.is-lit").length).toBe(2);
    expect(c.canvas.selection()).toBe("n1");

    click(el.querySelector(".talos-graph__stage")!);
    expect(seen).toEqual(["n1", null]);
    expect(el.classList.contains("is-tracing")).toBe(false);
    // a lane head is a lane click, not a selection
    const lanes: string[] = [];
    c.canvas.on("lane", (k) => lanes.push(k));
    click(el.querySelector('[data-lane="b"]')!);
    expect(lanes).toEqual(["b"]);
    expect(seen).toEqual(["n1", null]);
    c.destroy();
  });

  test("setViewport moves the world, writes the chrome variables and calls onViewportChange", async () => {
    const el = host(), seen: Viewport[] = [];
    const c = createCanvas(el, { scene: scene(3), renderNode, viewport: { x: 0, y: 0, zoom: 1 }, onViewportChange: (v) => seen.push(v) });
    seen.length = 0;
    c.setViewport({ x: 30, y: -40, zoom: 2 });
    expect(c.viewport()).toEqual({ x: 30, y: -40, zoom: 2 });
    await frame(); await frame();
    expect(seen.at(-1)).toEqual({ x: 30, y: -40, zoom: 2 });
    // the grid layer follows at once (pan modulo a cell, a 64 px cell at zoom 2); the inherited zoom variable once the zoom holds
    const grid = el.querySelector(".talos-graph__grid") as HTMLElement;
    expect(grid.style.transform).toBe("translate3d(30px, 24px, 0)");
    expect(grid.style.backgroundSize).toBe("64px 64px");
    expect(el.style.getPropertyValue("--talos-graph-x")).toBe("");
    expect(el.style.getPropertyValue("--talos-graph-zoom")).toBe("1");
    await new Promise((r) => setTimeout(r, ZOOM_SETTLE_MS + 30));
    expect(el.style.getPropertyValue("--talos-graph-zoom")).toBe("2");
    expect((el.querySelector(".talos-graph__world") as HTMLElement).style.transform).toBe("translate(30px, -40px) scale(2)");
    // zoom is clamped to the canvas's range
    c.setViewport({ x: 0, y: 0, zoom: 99 });
    expect(c.viewport().zoom).toBe(2.5);
    c.destroy();
  });

  test("the world's layer is made again at a new zoom: at once on a steep zoom-out, else once the zoom settles", async () => {
    const el = host(), c = createCanvas(el, { scene: scene(3), renderNode, viewport: { x: 0, y: 0, zoom: 1 } });
    const world = el.querySelector(".talos-graph__world") as HTMLElement, seen: string[] = [];
    const settle = async () => { for (let i = 0; i < 6; i++) await frame(); };
    await settle();
    new MutationObserver(() => seen.push(world.style.willChange || "-")).observe(world, { attributeFilter: ["style"] });
    const changes = () => seen.filter((v, i) => v !== (seen[i - 1] ?? "-"));
    // under RASTER_DROP of the raster scale: dropped within the frames of the move, then the stylesheet's value again
    c.setViewport({ x: 0, y: 0, zoom: RASTER_DROP * 0.8 });
    await settle();
    expect(changes()).toEqual(["auto", "-"]);
    expect(world.style.willChange).toBe("");
    // a small change keeps the layer while it moves and remakes it once the zoom has held
    seen.length = 0;
    c.setViewport({ x: 0, y: 0, zoom: RASTER_DROP * 0.7 });
    await settle();
    expect(changes()).toEqual([]);
    await new Promise((r) => setTimeout(r, ZOOM_SETTLE_MS + 30));
    await settle();
    expect(changes()).toEqual(["auto", "-"]);
    // a pan at a held zoom never touches it
    seen.length = 0;
    c.setViewport({ x: 300, y: 40, zoom: RASTER_DROP * 0.7 });
    await settle();
    await new Promise((r) => setTimeout(r, ZOOM_SETTLE_MS + 30));
    expect(changes()).toEqual([]);
    // back to the held zoom before it settles: the layer drawn at the steep zoom-out is made again at once
    c.setViewport({ x: 300, y: 40, zoom: RASTER_DROP * 0.2 });
    await frame();
    seen.length = 0;
    c.setViewport({ x: 300, y: 40, zoom: RASTER_DROP * 0.7 });
    await settle();
    expect(changes()).toEqual(["auto", "-"]);
    // destroy cancels a pending remake: will-change stays as destroy found it
    c.setViewport({ x: 0, y: 0, zoom: RASTER_DROP * 0.1 });
    await frame();
    expect(world.style.willChange).toBe("auto");
    c.destroy();
    await settle();
    expect(world.style.willChange).toBe("auto");
  });

  test("fit with no viewport frames the scene", () => {
    const el = host();
    const c = createCanvas(el, { scene: scene(3), renderNode });
    const v = c.viewport();
    expect(v.zoom).not.toBe(1);
    expect(v.zoom).toBeGreaterThan(0.05);
    c.destroy();
  });

  test("with no viewport, a pane laid out later is fitted on its first size", () => {
    const RO = globalThis.ResizeObserver, observers: { cb: () => void; on: boolean }[] = [];
    globalThis.ResizeObserver = class { r: { cb: () => void; on: boolean }; constructor(cb: () => void) { this.r = { cb, on: false }; observers.push(this.r); } observe() { this.r.on = true; } unobserve() {} disconnect() { this.r.on = false; } } as unknown as typeof ResizeObserver;
    const sized = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, toJSON() {} } as DOMRect; };
    try {
      const el = host();
      const c = createCanvas(el, { scene: scene(3), renderNode });
      expect(c.viewport()).toEqual({ x: 0, y: 0, zoom: 1 });
      HTMLElement.prototype.getBoundingClientRect = sized;
      for (const o of observers) if (o.on) (o.cb as (e: unknown[]) => void)([]);
      expect(c.viewport().zoom).not.toBe(1);
      expect(observers.filter((o) => o.on).length).toBe(2); // the fit observer let go; the canvas's and xyflow's remain
      c.destroy();
      expect(observers.filter((o) => o.on).length).toBe(0);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = sized;
      globalThis.ResizeObserver = RO;
    }
  });

  test("culling keeps only boxes near the viewport in the DOM", async () => {
    const el = host();
    const far: CanvasScene<N> = { nodes: [{ id: "near", x: 10, y: 10, w: 50, h: 50, label: "near" }, { id: "far", x: 50_000, y: 10, w: 50, h: 50, label: "far" }], edges: [], lanes: [] };
    const c = createCanvas(el, { scene: far, renderNode, viewport: { x: 0, y: 0, zoom: 1 } });
    await frame();
    expect([...el.querySelectorAll(".talos-graph__node")].map((n) => n.getAttribute("data-id"))).toEqual(["near"]);
    c.setViewport({ x: -49_900, y: 0, zoom: 1 });
    await frame(); await frame();
    expect([...el.querySelectorAll(".talos-graph__node")].map((n) => n.getAttribute("data-id"))).toEqual(["far"]);
    c.destroy();
  });

  describe("paint mode", () => {
    type Call = { id: string; t: number[]; s: PaintState };
    /* a recording 2D context: happy-dom's getContext returns null */
    const fakeCtx = (calls: Call[]) => {
      let t = [1, 0, 0, 1, 0, 0];
      return { setTransform: (...m: number[]) => { t = m; }, clearRect() {}, save() {}, restore() {}, fillRect() {}, __t: () => t, calls } as unknown as CanvasRenderingContext2D & { __t: () => number[] };
    };
    const painted = (el: HTMLElement) => (el.querySelector(".talos-graph__paint") as HTMLElement).style.display !== "none";
    const ids = (el: HTMLElement) => [...el.querySelectorAll(".talos-graph__node")].map((n) => n.getAttribute("data-id"));
    const at = (el: Element, type: string, x: number, y: number) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));

    test("crossing `below` swaps the DOM nodes and the paint layer in one frame, both ways", async () => {
      const el = host(), calls: Call[] = [];
      const get = HTMLCanvasElement.prototype.getContext;
      let ctx: ReturnType<typeof fakeCtx> | null = null;
      HTMLCanvasElement.prototype.getContext = function () { return (ctx = fakeCtx(calls)); } as unknown as typeof get;
      try {
        const c = createCanvas(el, { scene: scene(3), renderNode, viewport: { x: 0, y: 0, zoom: 1 }, paint: { below: 0.5, node: (cx, n, s) => calls.push({ id: n.id, t: (cx as typeof ctx & {}).__t(), s }) } });
        await frame();
        expect(ids(el)).toEqual(["n0", "n1", "n2"]);
        expect(painted(el)).toBe(false);
        expect(calls).toEqual([]);
        c.setViewport({ x: 10, y: 20, zoom: 0.4 });
        await frame(); await frame();
        expect(ids(el)).toEqual([]);
        expect(painted(el)).toBe(true);
        expect(el.querySelectorAll(".talos-graph__edge").length).toBe(2); // edges stay SVG
        const last = calls.slice(-3);
        expect(last.map((k) => k.id)).toEqual(["n0", "n1", "n2"]);
        const dpr = devicePixelRatio || 1;
        expect(last[0].t).toEqual([dpr * 0.4, 0, 0, dpr * 0.4, dpr * 10, dpr * 20]);
        expect(last[0].s).toEqual({ zoom: 0.4, selected: false, lit: false, tracing: false, hovered: false });
        // select repaints with the selection's state
        calls.length = 0;
        c.select("n1");
        await frame();
        expect(calls.map((k) => [k.id, k.s.selected, k.s.lit, k.s.tracing])).toEqual([["n0", false, true, true], ["n1", true, true, true], ["n2", false, true, true]]);
        calls.length = 0;
        c.setViewport({ x: 0, y: 0, zoom: 0.5 }); // at `below`: DOM again
        await frame(); await frame();
        expect(ids(el)).toEqual(["n0", "n1", "n2"]);
        expect(painted(el)).toBe(false);
        expect(calls).toEqual([]);
        c.destroy();
      } finally { HTMLCanvasElement.prototype.getContext = get; }
    });

    test("without a 2D context nothing is painted, and a click hit-tests the node boxes: topmost wins, empty space is null", async () => {
      const el = host(), seen: (string | null)[] = [];
      // n0 (40,20 120x40) and "top" over it (100,30), later in scene order
      const s = scene(3);
      s.nodes.push({ id: "top", x: 100, y: 30, w: 100, h: 40, label: "top" });
      const c = createCanvas(el, { scene: s, renderNode, viewport: { x: 0, y: 0, zoom: 0.25 }, onSelect: (id) => seen.push(id), paint: { below: 0.5, node: () => { throw new Error("painted without a context"); } } });
      await frame();
      expect(ids(el)).toEqual([]);
      const stage = el.querySelector(".talos-graph__stage")!;
      at(stage, "click", 50 * 0.25, 25 * 0.25); // world (50, 25): n0 only
      at(stage, "click", 150 * 0.25, 50 * 0.25); // world (150, 50): n0 and top
      at(stage, "click", 700, 500); // empty
      expect(seen).toEqual(["n0", "top", null]);
      // a pan (drag past 4 px) is not a click
      stage.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }));
      at(stage, "click", 50 * 0.25, 25 * 0.25);
      expect(seen).toEqual(["n0", "top", null]);
      c.destroy();
    });

    test("hover hit-tests too: fires hover with the id, toggles is-pointing, traces quiet edges", async () => {
      const el = host(), hovers: (string | null)[] = [];
      const s = scene(3);
      s.edges = [{ id: "q", from: "n0", to: "n1", kind: "mentions", quiet: true }];
      const c = createCanvas(el, { scene: s, renderNode, viewport: { x: 0, y: 0, zoom: 0.25 }, onHover: (id) => hovers.push(id), paint: { below: 0.5, node: () => {} } });
      await frame();
      const stage = el.querySelector(".talos-graph__stage")!;
      expect(el.querySelectorAll(".talos-graph__edge").length).toBe(0);
      at(stage, "pointermove", 50 * 0.25, 25 * 0.25);
      expect(hovers).toEqual(["n0"]);
      expect(el.classList.contains("is-pointing")).toBe(true);
      expect(el.querySelector(".talos-graph__edge")?.getAttribute("data-edge")).toBe("q");
      at(stage, "pointermove", 700, 500);
      expect(hovers).toEqual(["n0", null]);
      expect(el.classList.contains("is-pointing")).toBe(false);
      expect(el.querySelectorAll(".talos-graph__edge").length).toBe(0);
      c.destroy();
    });

    test("without `paint` there is no paint layer", () => {
      const el = host();
      const c = createCanvas(el, { scene: scene(3), renderNode, viewport: { x: 0, y: 0, zoom: 0.1 } });
      expect(el.querySelector(".talos-graph__paint")).toBeNull();
      expect(ids(el)).toEqual(["n0", "n1", "n2"]);
      c.destroy();
    });
  });

  test("destroy removes every listener it added to live targets, the observers, and empties the root", async () => {
    type Rec = { target: EventTarget; type: string; fn: unknown; signal?: AbortSignal; removed: boolean };
    const recs: Rec[] = [];
    // happy-dom's nodes inherit addEventListener from its own EventTarget; the window (Bun's global) has its own
    const owner = (o: object) => { while (o && !Object.prototype.hasOwnProperty.call(o, "addEventListener")) o = Object.getPrototypeOf(o); return o as EventTarget; };
    const owners = [...new Set([owner(document.createElement("div")), owner(document), owner(globalThis)])];
    const saved = owners.map((t) => [t, t.addEventListener, t.removeEventListener] as const);
    for (const [t, add, remove] of saved) {
      t.addEventListener = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) {
        recs.push({ target: this, type, fn, signal: typeof o === "object" ? o.signal : undefined, removed: false });
        return add.call(this, type, fn, o);
      };
      t.removeEventListener = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) {
        for (const r of recs) if (r.target === this && r.type === type && r.fn === fn) r.removed = true;
        return remove.call(this, type, fn, o);
      };
    }
    const RO = globalThis.ResizeObserver, observing = new Set<object>();
    globalThis.ResizeObserver = class { constructor(_cb: unknown) {} observe() { observing.add(this); } unobserve() {} disconnect() { observing.delete(this); } } as unknown as typeof ResizeObserver;
    let selects = 0;
    try {
      const el = host();
      const c = createCanvas(el, { scene: scene(3), renderNode, onSelect: () => selects++ });
      const ours = () => recs.filter((r) => !r.removed && !r.signal?.aborted);
      expect(ours().some((r) => r.target === el)).toBe(true);
      expect(ours().some((r) => r.target === window)).toBe(true);
      expect(observing.size).toBeGreaterThan(0);

      const node = el.querySelector(".talos-graph__node")!;
      c.destroy();
      const left = ours();
      expect(left.filter((r) => r.target === el || r.target === window || r.target === document)).toEqual([]);
      // what d3 keeps on the pane and the minimap svg leaves the document with them
      expect(left.filter((r) => (r.target as Node).isConnected)).toEqual([]);
      expect(observing.size).toBe(0);
      expect(el.innerHTML).toBe("");
      expect(el.className).toBe("");
      expect(el.hasAttribute("tabindex")).toBe(false);
      click(el); click(node);
      expect(selects).toBe(0);
      c.destroy(); // idempotent
    } finally {
      for (const [t, add, remove] of saved) { t.addEventListener = add; t.removeEventListener = remove; }
      globalThis.ResizeObserver = RO;
    }
  });
});
