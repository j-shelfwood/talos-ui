/**
 * PanelShapeBuilder — constructs an SVG path string for a chamfered/notched
 * panel outline from a set of corner + notch segments.
 *
 * Ported from prj-talos-ui, stripped of all debug/console/drawing-step
 * scaffolding. Pure geometry: in → segments, out → SVG `d` string.
 */

export type Edge = "top" | "right" | "bottom" | "left";
export type CornerEdge = "top-left" | "top-right" | "bottom-right" | "bottom-left";

export interface Segment {
  type: "corner" | "notch";
  /** Corners: "top-left" | "top-right" | "bottom-right" | "bottom-left".
   *  Notches: "top" | "right" | "bottom" | "left". */
  edge: string;
  /** Corner only — chamfer length (px). */
  radius?: number;
  /** Notch only. */
  width?: number;
  depth?: number;
}

export interface PanelShapeOptions {
  width: number;
  height: number;
}

export class PanelShapeBuilder {
  private width: number;
  private height: number;

  constructor(opts: PanelShapeOptions) {
    this.width = opts.width;
    this.height = opts.height;
  }

  buildPath(segments: Segment[]): string {
    const corners: Record<CornerEdge, Segment | null> = {
      "top-left": null,
      "top-right": null,
      "bottom-right": null,
      "bottom-left": null,
    };
    const notches: Record<Edge, Segment | null> = {
      top: null,
      right: null,
      bottom: null,
      left: null,
    };

    for (const seg of segments) {
      if (seg.type === "corner" && seg.edge in corners) {
        corners[seg.edge as CornerEdge] = seg;
      } else if (seg.type === "notch" && seg.edge in notches) {
        notches[seg.edge as Edge] = seg;
      }
    }

    const w = clamp(this.width, 0, Infinity);
    const h = clamp(this.height, 0, Infinity);

    // A chamfer never exceeds half the short side, so opposite corners on one
    // edge can meet but never cross.
    const maxR = Math.min(w, h) / 2;
    const radius = (c: CornerEdge) => clamp(corners[c]?.radius ?? 0, 0, maxR);
    const tl = radius("top-left");
    const tr = radius("top-right");
    const br = radius("bottom-right");
    const bl = radius("bottom-left");

    // A notch plunges at most half the perpendicular side (so opposite notches
    // never cross), and its centred mouth stays between the corner chamfers and
    // clear of the neighbouring edges' notch depths (so adjacent notches never
    // overlap). A notch with no room left is dropped.
    const depth = (e: Edge, span: number) => clamp(notches[e]?.depth ?? 0, 0, span / 2);
    const dT = depth("top", h);
    const dB = depth("bottom", h);
    const dL = depth("left", w);
    const dR = depth("right", w);
    const fit = (e: Edge, span: number, d: number, ...keepOut: number[]): Segment | null => {
      const seg = notches[e];
      if (!seg || d <= 0) return null;
      const width = clamp(seg.width ?? 0, 0, span - 2 * Math.max(0, ...keepOut));
      return width > 0 ? { ...seg, width, depth: d } : null;
    };
    const fitted: Record<Edge, Segment | null> = {
      top: fit("top", w, dT, tl, tr, dL, dR),
      right: fit("right", h, dR, tr, br, dT, dB),
      bottom: fit("bottom", w, dB, bl, br, dL, dR),
      left: fit("left", h, dL, tl, bl, dT, dB),
    };

    const cmds: string[] = [];
    const push = (cmd: string, ...pts: number[]) => cmds.push(`${cmd}${pts.join(",")}`);

    // Top edge
    push("M", tl, 0);
    this.notch(cmds, fitted.top, "top", w, h);
    push("L", w - tr, 0);
    push("L", w, tr || 0);

    // Right edge
    this.notch(cmds, fitted.right, "right", w, h);
    push("L", w, h - br);
    push("L", br ? w - br : w, h);

    // Bottom edge
    this.notch(cmds, fitted.bottom, "bottom", w, h);
    push("L", bl, h);
    push("L", 0, bl ? h - bl : h);

    // Left edge
    this.notch(cmds, fitted.left, "left", w, h);
    push("L", 0, tl);
    if (tl) push("L", tl, 0);

    return cmds.join(" ") + " Z";
  }

  private notch(
    cmds: string[],
    seg: Segment | null,
    edge: Edge,
    w: number,
    h: number,
  ): void {
    if (!seg) return;
    const nw = seg.width ?? 0;
    const nd = seg.depth ?? 0;
    if (nw <= 0 || nd <= 0) return;
    const push = (cmd: string, ...pts: number[]) => cmds.push(`${cmd}${pts.join(",")}`);

    if (edge === "top") {
      const s = (w - nw) / 2;
      push("L", s, 0);
      push("L", s, nd);
      push("L", s + nw, nd);
      push("L", s + nw, 0);
    } else if (edge === "right") {
      const s = (h - nw) / 2;
      push("L", w, s);
      push("L", w - nd, s);
      push("L", w - nd, s + nw);
      push("L", w, s + nw);
    } else if (edge === "bottom") {
      const s = (w - nw) / 2;
      push("L", s + nw, h);
      push("L", s + nw, h - nd);
      push("L", s, h - nd);
      push("L", s, h);
    } else {
      const s = (h - nw) / 2;
      push("L", 0, s + nw);
      push("L", nd, s + nw);
      push("L", nd, s);
      push("L", 0, s);
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}
