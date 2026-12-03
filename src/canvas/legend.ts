// Legend: what the canvas's marks mean, as a compact, collapsible key in a corner. Entries are (icon HTML, label) pairs
// the view supplies, grouped; the icon HTML is the caller's, the labels are escaped here. `edgeLegend` builds the icon
// entries for a set of edge styles. Pure strings.
import { EDGE_STYLES, type EdgeStyle } from "./edge";

export type LegendGroup = { title: string; entries: [icon: string, label: string][] };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function legendHtml(groups: LegendGroup[], o: { open?: boolean; summary?: string } = {}): string {
  return `<details class="talos-graph__legend nopan nowheel"${o.open ? " open" : ""}><summary>${esc(o.summary ?? "Key")}</summary>${groups.map((g) =>
    `<div class="talos-graph__legend-group"><b>${esc(g.title)}</b>${g.entries.map(([icon, label]) => `<span class="talos-graph__legend-entry">${icon}<span>${esc(label)}</span></span>`).join("")}</div>`).join("")}</details>`;
}

/* One legend entry per edge style: a short line in its tone and dash, with its head. */
export function edgeLegend(styles: Record<string, EdgeStyle> = EDGE_STYLES): [icon: string, label: string][] {
  return Object.values(styles).map((s) => {
    const head = s.end === "arrow" ? `<path d="M26 1L33 5L26 9z" class="talos-graph__legend-head"/>`
      : s.end === "open" ? `<path d="M27 1L33 5L27 9" class="talos-graph__legend-open"/>`
      : s.end === "diamond" ? `<path d="M25 5L29 1L33 5L29 9z" class="talos-graph__legend-open"/>` : "";
    return [`<svg width="34" height="10" aria-hidden="true"><line x1="1" y1="5" x2="${s.end === "none" ? 33 : 27}" y2="5" class="talos-graph__legend-line talos-graph__legend-line--${s.tone}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}/>${head}</svg>`, s.label];
  });
}
