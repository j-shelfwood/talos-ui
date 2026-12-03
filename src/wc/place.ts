/**
 * Anchored placement for floating surfaces (<talos-popover>): where a box of a
 * given size goes next to an anchor rect inside the viewport. Pure, so the flip
 * and clamp rules are unit-tested without layout.
 *
 * `placement` names the preferred side and the edge the box aligns to, in
 * logical terms: `bottom-start` sits under the anchor with the start edges
 * lined up; `start` / `end` sit beside it, top edges lined up. The side flips
 * to the opposite one when the box does not fit and the opposite side has more
 * room; the cross axis tries the other alignment, then clamps into the
 * viewport `margin`.
 */
export type Placement = "bottom-start" | "bottom-end" | "top-start" | "top-end" | "start" | "end";
export type Side = "top" | "bottom" | "left" | "right";

export const PLACEMENTS: readonly Placement[] = ["bottom-start", "bottom-end", "top-start", "top-end", "start", "end"];

export function parsePlacement(v: string | null): Placement {
  return PLACEMENTS.includes(v as Placement) ? (v as Placement) : "bottom-start";
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlaceInput {
  anchor: Rect;
  width: number;
  height: number;
  viewport: { width: number; height: number };
  placement: Placement;
  /** Distance between anchor and box. */
  gap: number;
  /** Minimum distance between box and viewport edge. */
  margin: number;
  rtl?: boolean;
}

export interface PlaceResult {
  left: number;
  top: number;
  side: Side;
}

const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

export function computePlacement(p: PlaceInput): PlaceResult {
  const { anchor: a, width: w, height: h, viewport: vp, gap, margin } = p;
  const [main, align = "start"] = p.placement.split("-") as [string, string?];
  const inlineStart: Side = p.rtl ? "right" : "left";
  const preferred: Side =
    main === "top" ? "top" : main === "bottom" ? "bottom" : main === "start" ? inlineStart : OPPOSITE[inlineStart];

  // Room on each side, after the gap and the viewport margin.
  const room: Record<Side, number> = {
    top: a.top - gap - margin,
    bottom: vp.height - a.bottom - gap - margin,
    left: a.left - gap - margin,
    right: vp.width - a.right - gap - margin,
  };
  const need = preferred === "top" || preferred === "bottom" ? h : w;
  const flipped = OPPOSITE[preferred];
  const side = room[preferred] < need && room[flipped] > room[preferred] ? flipped : preferred;

  if (side === "top" || side === "bottom") {
    const top = side === "bottom" ? a.bottom + gap : a.top - gap - h;
    // "start" lines up the inline-start edges, "end" the inline-end edges.
    const startEdge = p.rtl ? a.right - w : a.left;
    const endEdge = p.rtl ? a.left : a.right - w;
    const fits = (x: number) => x >= margin && x + w <= vp.width - margin;
    let left = align === "end" ? endEdge : startEdge;
    if (!fits(left)) {
      const other = align === "end" ? startEdge : endEdge;
      if (fits(other)) left = other;
    }
    return { left: clamp(left, margin, vp.width - w - margin), top: clamp(top, margin, vp.height - h - margin), side };
  }
  const left = side === "right" ? a.right + gap : a.left - gap - w;
  return { left: clamp(left, margin, vp.width - w - margin), top: clamp(a.top, margin, vp.height - h - margin), side };
}

/** The side a laid-out box actually sits on relative to its anchor (CSS anchor positioning flips without telling JS). */
export function sideOf(box: Rect, anchor: Rect): Side {
  const eps = 1;
  if (box.top >= anchor.bottom - eps) return "bottom";
  if (box.bottom <= anchor.top + eps) return "top";
  if (box.left >= anchor.right - eps) return "right";
  return "left";
}
