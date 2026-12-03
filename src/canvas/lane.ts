// Lane: a band of the canvas (a swimlane of a UML activity diagram) and its head, sticky at the canvas's edge while the
// world pans. Horizontal canvases (time across) have lanes as rows with heads at the left; vertical ones (time down) have
// lanes as columns with heads along the top. A band is drawn in the world (canvas.ts); the heads follow the viewport here.
// `at` and `size` are the band's world start and extent across the time axis; `head` its inner HTML (a mark, a name, a
// count), escaped by the caller (or produced by the canvas's `renderLane`). Pure strings.
export type Orientation = "horizontal" | "vertical";
export type LaneBand = { key: string; at: number; size: number; head?: string };
export type LaneViewport = { x: number; y: number; zoom: number };
export const HEAD_H = 26;

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/* The world bands, alternate ones shaded. */
export function bandsHtml(lanes: LaneBand[], o: Orientation): string {
  return lanes.map((l, i) => `<div class="talos-graph__lane${i % 2 ? " is-odd" : ""}" data-lane-band="${attr(l.key)}" style="${o === "vertical" ? `left:${l.at}px;width:${l.size}px` : `top:${l.at}px;height:${l.size}px`}"></div>`).join("");
}

/* The heads of the lanes in view. Horizontal: one line at the lane's top, held while the lane is scrolled past it. Vertical:
   one cell per column along the top, as wide as its column on screen; narrower than NARROW px it shows its first element
   (the mark) alone, with the name as its tooltip. Clicking one names its key. */
export const NARROW = 120;
export function laneHeadsHtml(lanes: LaneBand[], vp: LaneViewport, extent: number, o: Orientation = "horizontal"): string {
  return lanes.map((l) => {
    const head = l.head ?? "";
    const start = l.at * vp.zoom + (o === "vertical" ? vp.x : vp.y), end = start + l.size * vp.zoom;
    if (end < 0 || start > extent) return "";
    if (o === "vertical") {
      const left = Math.max(start, 0), width = Math.max(0, Math.min(end, extent) - left);
      const narrow = width < NARROW, name = head.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      return `<button type="button" class="talos-graph__lane-head${narrow ? " is-narrow" : ""}" data-lane="${attr(l.key)}"${narrow ? ` title="${attr(name)}"` : ""} style="left:${left}px;width:${width}px;height:${HEAD_H}px">${head}</button>`;
    }
    const y = Math.min(Math.max(start, 0), end - HEAD_H);
    return `<button type="button" class="talos-graph__lane-head" data-lane="${attr(l.key)}" style="top:${y}px;height:${HEAD_H}px">${head}</button>`;
  }).join("");
}
