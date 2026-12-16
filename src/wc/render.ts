const SVG_NS = "http://www.w3.org/2000/svg";

export function replaceTextWithUnit(
  container: HTMLElement,
  value: string,
  unit: string,
): void {
  container.replaceChildren(document.createTextNode(value));
  if (!unit) return;
  const unitEl = document.createElement("span");
  unitEl.className = "unit";
  unitEl.textContent = unit;
  container.appendChild(unitEl);
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

const captions = new WeakMap<ShadowRoot, HTMLElement>();

/**
 * The `label` caption of an instrument whose label was only announced (led,
 * delta, dots, spark, flow, histogram, matrix, groundtrack, spacecraft): a
 * `part="caption"` node carrying the text, hidden by default so 0.13 layouts
 * do not change. Show it with `talos-led::part(caption) { display: inline }`.
 * aria-hidden: the host's aria-label already carries the label.
 */
export function syncHiddenCaption(root: ShadowRoot, text: string | null): void {
  let node = captions.get(root);
  if (!node) {
    node = document.createElement("span");
    node.setAttribute("part", "caption");
    node.setAttribute("aria-hidden", "true");
    node.hidden = true;
    root.appendChild(node);
    captions.set(root, node);
  }
  node.textContent = text ?? "";
}

/**
 * The shadow-root chamfer: top-right and bottom-left corners cut by `--_cut`,
 * with a 1px diagonal in `--_edge` along each cut so the border runs on round
 * the corner (a bare clip-path leaves a chopped corner). Declarations for a
 * box that has `border: 1px solid var(--_edge)` and sets its own
 * `background-color`. Shadow roots cannot reach talos.css's chamfer engine,
 * so every shadow surface with a cut uses this one block.
 */
export const CHAMFER_DECLS = `
          background-image:
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));`;
