import { STATE_ATTRS, syncState, releaseState, stateNote } from "./state";
import { formatNumber, FORMAT_ATTRS } from "./format";
import { upgradeProps } from "./bands";
import { elementBase } from "./base";
import { svgEl } from "./render";
import {
  CHART_HOST_CSS, KEY_CSS, MAX_ITEMS, MOTION_ATTRS, SERIES_CSS, finite, renderKey, sectorPath, seriesClass,
  seriesDefs, seriesFill, syncMotion, shareText } from "./chart";

/** Rings drawn below the focused node; deeper levels appear as you drill. */
export const MAX_RINGS_SHOWN = 4;
/** Deepest level read from the data. */
export const MAX_DEPTH = 8;

/** One node of the hierarchy as the element holds it. */
interface SunNode {
  label: string;
  /** Own value for a leaf, the sum of the children otherwise; NaN is no data. */
  size: number;
  children: SunNode[];
  parent: SunNode | null;
}

/** Detail of `talos:select`: the focused or activated node. */
export interface SunburstSelectDetail {
  /** Labels from the top level down to the node. */
  path: string[];
  value: number;
  /** Whether the node has children (a drill) or is a leaf. */
  leaf: boolean;
}

/**
 * <talos-sunburst> — a hierarchy as rings: each level is a ring, each node a
 * sector whose angle is its share of its parent. Focus a node to make it the
 * centre and see its descendants; the centre names the focus and its total.
 * The focused node's children are a keyboard listbox: arrows move between
 * them, Enter or Space drills into one (or selects a leaf), Escape or
 * Backspace goes up a level. Each top child carries a series fill that its
 * descendants inherit, so a branch reads as one pattern without hue, and the
 * key lists the children with value and share.
 *
 *   - NODES   `.items` (imperative) — `[{ label, value?, children? }]`; a
 *             parent's size is the sum of its children. A node with no value
 *             (and no children with one) is no data: no sector, `—` in the key.
 *   - EVENTS  `talos:select` {path, value, leaf} on every drill, climb and
 *             leaf activation, composed and bubbling.
 *
 * Attributes:
 *   label     name of the top level, centre and caption  (default "All")
 *   unit      appended to each value                     (optional)
 *   static    no ring transition on drill                (flag)
 *   duration  transition in ms                           (default --talos-dur-mid)
 */
export class TalosSunburst extends elementBase() {
  static get observedAttributes(): string[] {
    return ["label", "unit", ...FORMAT_ATTRS, ...STATE_ATTRS, ...MOTION_ATTRS];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private gRings: SVGGElement;
  private centre: SVGTextElement;
  private centreValue: SVGTextElement;
  private key: HTMLElement;
  private _items: ArrayLike<unknown> = [];
  private tree: SunNode = { label: "", size: NaN, children: [], parent: null };
  private current: SunNode = this.tree;
  private active = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${CHART_HOST_CSS}
          display: inline-flex;
          flex-direction: column;
          gap: 0.6rem;
          width: var(--talos-sunburst-size, 12rem);
        }
        svg { display: block; width: 100%; height: auto; color: var(--_ink); outline: none; }
        svg:focus-visible { outline: 1px solid var(--_ink); outline-offset: 2px; }
        .node { stroke: var(--_bg); stroke-width: 0.5; cursor: pointer; }
        .node.active { stroke: var(--_ink); stroke-width: 1.2; }
        .hole { fill: transparent; cursor: pointer; }
        .centre { font-size: 5px; letter-spacing: 0.08em; fill: var(--_muted); text-anchor: middle; text-transform: uppercase; }
        .centre-value { font-size: 7px; fill: var(--_ink); text-anchor: middle; font-variant-numeric: tabular-nums; }
        .animate .rings { animation: var(--talos-still, talos-sunburst-in var(--_dur, var(--talos-dur-mid, 320ms)) var(--talos-ease-out, ease)); }
        @keyframes talos-sunburst-in { from { opacity: 0; transform: scale(0.92); } }
        .rings { transform-origin: 50px 50px; }
        @media (prefers-reduced-motion: reduce) { .rings { animation: none !important; } }
        ${SERIES_CSS}
        ${KEY_CSS}
      </style>
      <svg viewBox="0 0 100 100" part="svg">${seriesDefs()}<g class="rings"></g>
        <circle class="hole" cx="50" cy="50" r="17"></circle>
        <text class="centre" part="centre" x="50" y="48"></text>
        <text class="centre-value" part="readout" x="50" y="56"></text>
      </svg>
      <ul part="key"></ul>`;
    this.svg = this.root.querySelector("svg")!;
    this.gRings = this.root.querySelector(".rings")!;
    this.centre = this.root.querySelector(".centre")!;
    this.centreValue = this.root.querySelector(".centre-value")!;
    this.key = this.root.querySelector('[part~="key"]')!;
    this.svg.addEventListener("click", this.onClick);
    this.root.querySelector(".hole")!.addEventListener("click", () => this.up());
  }

  /** The top-level nodes: `[{ label, value?, children? }]`. */
  set items(v: ArrayLike<unknown>) {
    this._items = v;
    const path = this.pathOf(this.current);
    this.tree = this.build(v);
    this.current = this.follow(path);
    this.active = Math.min(this.active, Math.max(0, this.current.children.length - 1));
    this.render();
  }
  get items(): ArrayLike<unknown> {
    return this._items;
  }

  /** Labels from the top level down to the focused node. */
  get path(): string[] {
    return this.pathOf(this.current);
  }

  connectedCallback(): void {
    upgradeProps(this, ["items"]);
    this.svg.setAttribute("role", "listbox");
    this.svg.setAttribute("tabindex", "0");
    this.addEventListener("keydown", this.onKeydown);
    this.render();
  }
  disconnectedCallback(): void {
    this.removeEventListener("keydown", this.onKeydown);
    releaseState(this);
  }
  attributeChangedCallback(): void {
    this.render();
  }

  /** Normalise the data into a tree, at most MAX_ITEMS nodes and MAX_DEPTH levels. */
  private build(raw: ArrayLike<unknown>): SunNode {
    let budget = MAX_ITEMS;
    const top: SunNode = { label: "", size: NaN, children: [], parent: null };
    const walk = (list: unknown, parent: SunNode, depth: number): void => {
      if (!list || typeof (list as ArrayLike<unknown>).length !== "number" || depth > MAX_DEPTH) return;
      for (const x of Array.from(list as ArrayLike<unknown>)) {
        if (budget-- <= 0) return;
        const src = (x && typeof x === "object" ? x : { value: x }) as Record<string, unknown>;
        const node: SunNode = { label: src.label == null ? String(parent.children.length + 1) : String(src.label), size: NaN, children: [], parent };
        parent.children.push(node);
        walk(src.children, node, depth + 1);
        node.size = node.children.length ? sizeOf(node.children) : finite(src.value);
        if (!Number.isFinite(node.size)) node.size = NaN;
      }
    };
    walk(raw, top, 1);
    top.size = sizeOf(top.children);
    return top;
  }

  private pathOf(node: SunNode): string[] {
    const out: string[] = [];
    for (let n: SunNode | null = node; n && n.parent; n = n.parent) out.unshift(n.label);
    return out;
  }

  /** The node at `path` by label, or the deepest prefix that still exists and has children. */
  private follow(path: string[]): SunNode {
    let n = this.tree;
    for (const label of path) {
      const next = n.children.find((c) => c.label === label);
      if (!next || !next.children.length) break;
      n = next;
    }
    return n;
  }

  private select(node: SunNode): void {
    this.dispatchEvent(new CustomEvent<SunburstSelectDetail>("talos:select", {
      detail: { path: this.pathOf(node), value: node.size, leaf: node.children.length === 0 },
      bubbles: true,
      composed: true,
    }));
  }

  /** Drill into a node with children (it becomes the centre), or select a leaf. */
  private drill(node: SunNode): void {
    if (node.children.length) {
      this.current = node;
      this.active = 0;
      this.render(true);
    }
    this.select(node);
  }

  /** Go up one level; the node we came from becomes the active option. */
  up(): void {
    const from = this.current;
    if (!from.parent) return;
    this.current = from.parent;
    this.active = Math.max(0, this.current.children.indexOf(from));
    this.render(true);
    this.select(this.current);
  }

  private onKeydown = (e: KeyboardEvent): void => {
    const n = this.current.children.length;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        if (n) this.active = (this.active + 1) % n;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        if (n) this.active = (this.active - 1 + n) % n;
        break;
      case "Home":
        this.active = 0;
        break;
      case "End":
        this.active = Math.max(0, n - 1);
        break;
      case "Enter":
      case " ":
        if (n) this.drill(this.current.children[this.active]);
        e.preventDefault();
        return;
      case "Escape":
      case "Backspace":
        if (!this.current.parent) return;
        this.up();
        e.preventDefault();
        return;
      default:
        return;
    }
    e.preventDefault();
    this.render();
  };

  private onClick = (e: Event): void => {
    const path = (e.target as Element | null)?.closest?.<SVGPathElement>("path.node");
    if (!path) return;
    let node: SunNode = this.current;
    for (const i of (path.dataset.trail ?? "").split(".").filter(Boolean).map(Number)) node = node.children[i];
    if (node === this.current) return;
    // A click on a deeper sector focuses its branch at the first ring before drilling to it.
    this.active = this.current.children.indexOf(ancestorAt(node, this.current));
    this.drill(node);
  };

  private valueText(v: number): string {
    const text = formatNumber(this, v);
    const unit = this.getAttribute("unit");
    return Number.isFinite(v) && unit ? `${text} ${unit}` : text;
  }

  private render(drilled = false): void {
    const focus = this.current;
    syncState(this, this.root, { hasData: Number.isFinite(this.tree.size), rerender: () => this.render() });
    syncMotion(this, this.svg);
    this.tree.label = this.getAttribute("label") || "All";

    // Rings below the focus, one sector per node with a size; the trail is the child-index path from the focus.
    // Every child of the focus is an option, so one with no data gets an empty sector the listbox can still name.
    const depth = Math.min(MAX_RINGS_SHOWN, Math.max(1, height(focus)));
    const w = (48 - 18) / depth;
    const sectors: Array<{ node: SunNode; trail: number[]; t0: number; t1: number; d: number; branch: number }> = [];
    const lay = (node: SunNode, trail: number[], t0: number, span: number, d: number, branch: number) => {
      if (d > depth || (d > 1 && !(node.size > 0))) return;
      let t = t0;
      node.children.forEach((c, i) => {
        if (!(c.size > 0) || !(node.size > 0)) {
          if (d === 1) sectors.push({ node: c, trail: [i], t0: t, t1: t, d, branch: i });
          return;
        }
        const s = (c.size / node.size) * span;
        const b = d === 1 ? i : branch;
        sectors.push({ node: c, trail: [...trail, i], t0: t, t1: t + s, d, branch: b });
        lay(c, [...trail, i], t, s, d + 1, b);
        t += s;
      });
    };
    lay(focus, [], 0, 1, 1, 0);

    const g = drilled ? (this.gRings.cloneNode(false) as SVGGElement) : this.gRings;
    if (drilled) {
      this.gRings.replaceWith(g);
      this.gRings = g;
    }
    g.replaceChildren(
      ...sectors.map((s) => {
        const r0 = 18 + (s.d - 1) * w;
        const p = svgEl("path", {
          class: "node",
          part: "node",
          d: sectorPath(50, 50, r0, r0 + w - 0.6, s.t0, s.t1),
          fill: seriesFill(s.branch),
          "fill-opacity": String(1 - (s.d - 1) * 0.2),
          "data-trail": s.trail.join("."),
        });
        if (s.d === 1) {
          const i = s.trail[0];
          p.id = `n-${i}`;
          p.setAttribute("role", "option");
          p.setAttribute("aria-selected", String(i === this.active));
          p.setAttribute("aria-label", `${s.node.label} ${this.optionText(s.node, focus)}${s.node.children.length ? ", has children" : ""}`);
          p.classList.toggle("active", i === this.active);
        } else {
          p.setAttribute("aria-hidden", "true");
        }
        return p;
      }),
    );

    if (focus.children[this.active]) this.svg.setAttribute("aria-activedescendant", `n-${this.active}`);
    else this.svg.removeAttribute("aria-activedescendant");

    this.centre.textContent = focus.parent ? focus.label : this.tree.label;
    this.centreValue.textContent = this.valueText(focus.size);
    renderKey(
      this.key,
      focus.children.map((c, i) => ({ swatch: seriesClass(i), label: `${i === this.active ? "› " : ""}${c.label}`, text: this.optionText(c, focus) })),
    );
    const where = [this.tree.label, ...this.pathOf(focus)].join(" › ");
    this.svg.setAttribute(
      "aria-label",
      `${where}: ${this.valueText(focus.size)}, ${focus.children.length} parts${focus.parent ? ", Escape goes up" : ""}${stateNote(this)}`,
    );
  }

  /** "30 (30%)" against the parent, or "—" for no data. */
  private optionText(node: SunNode, parent: SunNode): string {
    const v = this.valueText(node.size);
    return Number.isFinite(node.size) && parent.size > 0 ? `${v} (${shareText(this, node.size / parent.size)})` : v;
  }
}

/** Sum of the children's sizes; NaN when none has a size. */
function sizeOf(children: SunNode[]): number {
  const known = children.filter((c) => Number.isFinite(c.size));
  return known.length ? known.reduce((a, c) => a + Math.max(0, c.size), 0) : NaN;
}

/** Levels below a node. */
function height(n: SunNode): number {
  return n.children.length ? 1 + Math.max(...n.children.map(height)) : 0;
}

/** The ancestor of `node` that is a direct child of `focus` (or `node` itself). */
function ancestorAt(node: SunNode, focus: SunNode): SunNode {
  let n = node;
  while (n.parent && n.parent !== focus) n = n.parent;
  return n;
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-sunburst": TalosSunburst;
  }
}
