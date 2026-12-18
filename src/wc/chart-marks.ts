/**
 * The chart vocabulary that tells series apart without colour: point mark
 * shapes, stroke dashes and fill patterns (the timeline's
 * solid/outline/hatched/dotted set plus crosshatch), assigned in order, and the
 * SVG geometry that draws them. Status colour stays the only chroma.
 */
import { coord } from "./format";

export type MarkShape = "circle" | "square" | "triangle" | "diamond" | "cross" | "plus";
export type ChartPattern = "solid" | "hatched" | "dotted" | "crosshatch" | "outline";

/** Point marks in assignment order: series i gets MARK_SHAPES[i % n]. */
export const MARK_SHAPES: readonly MarkShape[] = ["circle", "square", "triangle", "diamond", "cross", "plus"];
/** Fill patterns in assignment order; the first four are the timeline's bar vocabulary. */
export const CHART_PATTERNS: readonly ChartPattern[] = ["solid", "hatched", "dotted", "outline", "crosshatch"];
/** Stroke dash arrays in assignment order (the empty string is a solid line). */
export const DASHES: readonly string[] = ["", "6 3", "2 3", "8 3 2 3", "1 3", "12 4"];
/** Shapes drawn as strokes only (no fill). */
const STROKED: ReadonlySet<MarkShape> = new Set(["cross", "plus"]);

/** A point mark of radius `r` at (cx, cy). Cross and plus are strokes only ({@link markFilled}). */
export function markPath(shape: MarkShape, cx: number, cy: number, r: number): string {
  const c = (n: number) => coord(n, 2);
  switch (shape) {
    case "square": {
      const h = r * 0.9;
      return `M${c(cx - h)} ${c(cy - h)}H${c(cx + h)}V${c(cy + h)}H${c(cx - h)}Z`;
    }
    case "triangle":
      return `M${c(cx)} ${c(cy - r * 1.15)}L${c(cx + r * 1.05)} ${c(cy + r * 0.85)}L${c(cx - r * 1.05)} ${c(cy + r * 0.85)}Z`;
    case "diamond":
      return `M${c(cx)} ${c(cy - r * 1.3)}L${c(cx + r)} ${c(cy)}L${c(cx)} ${c(cy + r * 1.3)}L${c(cx - r)} ${c(cy)}Z`;
    case "cross":
      return `M${c(cx - r)} ${c(cy - r)}L${c(cx + r)} ${c(cy + r)}M${c(cx + r)} ${c(cy - r)}L${c(cx - r)} ${c(cy + r)}`;
    case "plus":
      return `M${c(cx - r * 1.2)} ${c(cy)}H${c(cx + r * 1.2)}M${c(cx)} ${c(cy - r * 1.2)}V${c(cy + r * 1.2)}`;
    default:
      return `M${c(cx - r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 0 ${c(cx + r)} ${c(cy)}A${c(r)} ${c(r)} 0 1 0 ${c(cx - r)} ${c(cy)}Z`;
  }
}

/** Whether a mark shape is filled (else stroked only). */
export const markFilled = (shape: MarkShape): boolean => !STROKED.has(shape);

/**
 * `<pattern>` definitions for every {@link ChartPattern}, ids `${prefix}-<name>`.
 * The marks paint `var(--_pattern-ink)`, monochrome, so a fill reads without colour.
 */
export function patternDefs(prefix: string): string {
  const ink = `style="fill: var(--_pattern-ink); stroke: var(--_pattern-ink)"`;
  return `
    <pattern id="${prefix}-hatched" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(-45)">
      <rect width="1.6" height="5" ${ink} stroke-width="0"></rect></pattern>
    <pattern id="${prefix}-dotted" patternUnits="userSpaceOnUse" width="4" height="4">
      <circle cx="2" cy="2" r="0.9" ${ink} stroke-width="0"></circle></pattern>
    <pattern id="${prefix}-crosshatch" patternUnits="userSpaceOnUse" width="6" height="6">
      <path d="M0 0L6 6M6 0L0 6" ${ink} stroke-width="0.8" fill="none"></path></pattern>`;
}

/** The `fill` for a pattern: a pattern url, `currentColor` (solid) or `none` (outline). */
export function patternFill(prefix: string, pattern: ChartPattern): string {
  if (pattern === "solid") return "currentColor";
  if (pattern === "outline") return "none";
  return `url(#${prefix}-${pattern})`;
}
