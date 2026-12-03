// Minimap: the whole world small, in a corner, readable at a glance: the lanes as columns (rows when time runs across)
// with their marks along the edge, every node as a block in its tone (at least 2 px, so a busy stretch reads as a dense
// patch), the time breaks as hatched gaps, and the viewport as a frame. Its box follows the world's shape inside MAX_W x
// MAX_H, so a tall world is not a thin strip. Drag it to pan, scroll it to zoom: @xyflow/system XYMinimap does the gestures
// against the canvas's PanZoom instance. A toggle folds it to one button so it never has to cover cards; it starts folded
// on a pane narrower than OPEN_FROM, and the choice holds for the canvas's life.
import { type PanZoomInstance, XYMinimap } from "@xyflow/system";
import type { LaneBand, Orientation } from "./lane";

const MAX_W = 220, MAX_H = 240, MIN = 72, HEAD = 18, OPEN_FROM = 1000;
export type MinimapBox = { x: number; y: number; w: number; h: number; id: string; tone?: string };

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export class Minimap {
  private svg: SVGSVGElement; private frame: SVGRectElement; private heads: HTMLElement; private mm: ReturnType<typeof XYMinimap>;
  private world = { w: 1, h: 1 }; private box = { w: MAX_W, h: MAX_H };
  private fold: (folded: boolean) => void = () => {}; private chosen = false;
  constructor(private el: HTMLElement, panZoom: PanZoomInstance, private transform: () => [number, number, number], private size: () => { width: number; height: number }, label = "Map") {
    el.innerHTML = `<button type="button" class="talos-graph__minimap-toggle" aria-expanded="true">${attr(label)}</button><div class="talos-graph__minimap-body"><div class="talos-graph__minimap-heads" aria-hidden="true"></div><svg role="img" aria-label="Minimap: drag to pan, scroll to zoom"><g class="talos-graph__minimap-scene"></g><rect class="talos-graph__minimap-frame"/></svg></div>`;
    this.svg = el.querySelector("svg")!; this.frame = el.querySelector(".talos-graph__minimap-frame")!; this.heads = el.querySelector(".talos-graph__minimap-heads")!;
    const toggle = el.querySelector<HTMLButtonElement>(".talos-graph__minimap-toggle")!;
    const fold = (folded: boolean) => { el.classList.toggle("is-folded", folded); toggle.setAttribute("aria-expanded", String(!folded)); toggle.title = folded ? "Show the minimap" : "Hide the minimap"; };
    this.fold = fold;
    toggle.addEventListener("click", () => { this.chosen = true; fold(!el.classList.contains("is-folded")); });
    this.mm = XYMinimap({ domNode: this.svg, panZoom, getTransform: transform, getViewScale: () => this.scale() });
  }
  private scale() { return Math.max(this.world.w / this.box.w, this.world.h / this.box.h); }
  setScene(width: number, height: number, lanes: LaneBand[], nodes: MinimapBox[], o: Orientation = "horizontal", breaks: { at: number; size: number }[] = []) {
    this.world = { w: Math.max(1, width), h: Math.max(1, height) };
    const pane = this.size().width;
    if (!this.chosen && pane > 0) { this.chosen = true; this.fold(pane < OPEN_FROM); }
    const maxH = Math.max(MIN, Math.min(MAX_H, this.size().height * 0.4)); // never more than 40% of a short pane
    const s = Math.min(MAX_W / this.world.w, maxH / this.world.h);
    this.box = { w: Math.max(MIN, Math.round(this.world.w * s)), h: Math.max(MIN, Math.round(this.world.h * s)) };
    this.svg.setAttribute("width", String(this.box.w)); this.svg.setAttribute("height", String(this.box.h));
    this.svg.setAttribute("viewBox", `0 0 ${this.world.w} ${this.world.h}`);
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const k = this.scale(), v = o === "vertical";
    const lanesSvg = lanes.map((l, i) => `<rect ${v ? `x="${l.at}" y="0" width="${l.size}" height="${height}"` : `x="0" y="${l.at}" width="${width}" height="${l.size}"`} class="talos-graph__minimap-lane${i % 2 ? " is-odd" : ""}"/>`).join("");
    const breaksSvg = breaks.map((b) => `<rect ${v ? `x="0" y="${b.at}" width="${width}" height="${Math.max(b.size, 2 * k)}"` : `x="${b.at}" y="0" width="${Math.max(b.size, 2 * k)}" height="${height}"`} class="talos-graph__minimap-break"/>`).join("");
    const nodesSvg = nodes.map((n) => `<rect x="${n.x}" y="${n.y}" width="${Math.max(n.w, 2 * k)}" height="${Math.max(n.h, 2 * k)}" class="talos-graph__minimap-node" data-tone="${attr(n.tone ?? "")}"/>`).join("");
    (this.svg.querySelector(".talos-graph__minimap-scene") as SVGGElement).innerHTML = lanesSvg + breaksSvg + nodesSvg;
    // the lanes' heads along the minimap's edge: the head's first element (a mark), its text as the tooltip
    const off = v ? (this.box.w - this.world.w / k) / 2 : (this.box.h - this.world.h / k) / 2;
    this.heads.className = `talos-graph__minimap-heads talos-graph__minimap-heads--${o}`;
    this.heads.style.cssText = v ? `width:${this.box.w}px;height:${HEAD}px` : `width:${HEAD}px;height:${this.box.h}px`;
    this.heads.innerHTML = lanes.map((l) => {
      const head = l.head ?? "", p = off + l.at / k, size = l.size / k, name = head.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const t = document.createElement("template"); t.innerHTML = head;
      const mark = t.content.firstElementChild?.outerHTML ?? "";
      return size < 6 ? "" : `<span class="talos-graph__minimap-head" title="${attr(name)}" style="${v ? `left:${p}px;width:${size}px` : `top:${p}px;height:${size}px`}">${mark}</span>`;
    }).join("");
    this.mm.update({ translateExtent: [[-Infinity, -Infinity], [Infinity, Infinity]], width: this.box.w, height: this.box.h });
    this.viewport();
  }
  viewport() {
    const [x, y, z] = this.transform(), { width, height } = this.size();
    this.frame.setAttribute("x", String(-x / z)); this.frame.setAttribute("y", String(-y / z));
    this.frame.setAttribute("width", String(width / z)); this.frame.setAttribute("height", String(height / z));
    this.frame.setAttribute("stroke-width", String(1.5 * this.scale()));
  }
  destroy() { this.mm.destroy(); this.el.innerHTML = ""; }
}
