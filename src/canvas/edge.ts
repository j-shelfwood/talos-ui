// Edge: the path between two boxes on the canvas and the look of each edge kind, UML-like: a solid arrow for a cause,
// a dashed open arrow for a reply, a diamond for a part (composition), a dotted line for a mention. Pure strings, no
// DOM; the canvas puts them in one SVG layer. Paths come from @xyflow/system (getBezierPath, getSmoothStepPath) so
// routing matches xyflow's. A view names its own kinds by passing `edgeStyles` to the canvas; an unknown kind reads as
// `linked`.
import { getBezierPath, getSmoothStepPath, Position } from "@xyflow/system";

export type Box = { x: number; y: number; w: number; h: number };
export type EdgeTone = "strong" | "normal" | "faint";
export type EdgeEnd = "arrow" | "open" | "diamond" | "none";
export type EdgeStyle = { label: string; dash: string | null; end: EdgeEnd; tone: EdgeTone };

/* The default vocabulary: one kind per UML relation the canvas draws. */
export const EDGE_STYLES: Record<string, EdgeStyle> = {
  causes: { label: "causes", dash: null, end: "arrow", tone: "strong" },
  replies: { label: "replies", dash: "6 4", end: "open", tone: "normal" },
  part_of: { label: "part of", dash: null, end: "diamond", tone: "normal" },
  about: { label: "about", dash: "2 4", end: "open", tone: "normal" },
  waits_on: { label: "waits on", dash: "8 3 2 3", end: "open", tone: "normal" },
  mentions: { label: "mentions", dash: "1 5", end: "none", tone: "faint" },
  linked: { label: "linked", dash: "4 5", end: "none", tone: "faint" },
};
export const edgeStyle = (kind: string, styles: Record<string, EdgeStyle> = EDGE_STYLES): EdgeStyle =>
  styles[kind] ?? styles.linked ?? EDGE_STYLES.linked;

/* Along the time axis: from the right side of `a` to the left side of `b` when time runs across, from the bottom of `a`
   to the top of `b` when it runs down; a smooth step when `b` starts before `a` ends (they overlap in time), so the line
   does not run back through the card. With a `channel` (vertical only: a world x left of both boxes, the caller's lane
   for this edge), a bracket instead: out of `a`'s left side, down the channel, into `b`'s left side, so edges between
   boxes stacked in one column each keep their own line. Returns the path and its midpoint (for a badge). */
export function edgePath(a: Box, b: Box, o: "horizontal" | "vertical" = "horizontal", channel?: number): { d: string; mx: number; my: number } {
  const v = o === "vertical";
  if (v && channel !== undefined) {
    const sy = a.y + Math.min(a.h / 2, 14), ty = b.y + Math.min(b.h / 2, 14), r = Math.min(6, Math.abs(ty - sy) / 2), dn = ty >= sy ? 1 : -1;
    return { d: `M${a.x} ${sy}H${channel + r}Q${channel} ${sy} ${channel} ${sy + r * dn}V${ty - r * dn}Q${channel} ${ty} ${channel + r} ${ty}H${b.x}`, mx: channel, my: (sy + ty) / 2 };
  }
  const sx = v ? a.x + a.w / 2 : a.x + a.w, sy = v ? a.y + a.h : a.y + a.h / 2, tx = v ? b.x + b.w / 2 : b.x, ty = v ? b.y : b.y + b.h / 2;
  const sp = v ? Position.Bottom : Position.Right, tp = v ? Position.Top : Position.Left;
  const ahead = v ? ty > sy + 24 : tx > sx + 24;
  const [d, mx, my] = ahead
    ? getBezierPath({ sourceX: sx, sourceY: sy, sourcePosition: sp, targetX: tx, targetY: ty, targetPosition: tp, curvature: 0.3 })
    : getSmoothStepPath({ sourceX: sx, sourceY: sy, sourcePosition: sp, targetX: tx, targetY: ty, targetPosition: tp, borderRadius: 10, offset: 18 });
  return { d, mx, my };
}

/* The arrowheads, once per SVG layer, one set per tone (marker `context-stroke` is not in every WebKit): arrow (filled),
   open (chevron), diamond (UML composition). `ns` keeps the marker ids unique when a page holds several canvases. */
const TONE_COLOR: Record<EdgeTone, string> = { strong: "hsl(var(--talos-foreground-hsl) / .85)", normal: "hsl(var(--talos-foreground-hsl) / .55)", faint: "hsl(var(--talos-foreground-hsl) / .3)" };
export const edgeMarkers = (ns: string) => `<defs>${Object.entries(TONE_COLOR).map(([t, c]) => `
  <marker id="${ns}-arrow-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>
  <marker id="${ns}-open-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="${c}" stroke-width="1.6"/></marker>
  <marker id="${ns}-diamond-${t}" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M1 6L6 1L11 6L6 11z" fill="var(--talos-surface-0)" stroke="${c}" stroke-width="1.4"/></marker>`).join("")}
</defs>`;

export type EdgeSvgOptions = { badge?: string; lit?: boolean; title?: string; orientation?: "horizontal" | "vertical"; channel?: number; styles?: Record<string, EdgeStyle>; ns?: string };

/* One edge as SVG: its path with the kind's dash and head, and (when given) a badge at its midpoint. `id`, `kind` and
   `title` are escaped by the caller. */
export function edgeSvg(id: string, kind: string, a: Box, b: Box, o: EdgeSvgOptions = {}): string {
  const s = edgeStyle(kind, o.styles), p = edgePath(a, b, o.orientation, o.channel);
  const head = s.end === "none" ? "" : ` marker-end="url(#${o.ns ?? "talos-graph"}-${s.end}-${s.tone})"`;
  return `<g class="talos-graph__edge talos-graph__edge--${s.tone}${o.lit ? " is-lit" : ""}" data-edge="${id}" data-kind="${kind}"><title>${o.title ?? s.label}</title><path d="${p.d}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}${head}/>${o.badge ? `<g class="talos-graph__edge-badge" transform="translate(${p.mx} ${p.my})">${o.badge}</g>` : ""}</g>`;
}
