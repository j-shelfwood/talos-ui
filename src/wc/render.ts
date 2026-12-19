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
