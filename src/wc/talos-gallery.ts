/**
 * <talos-gallery> — browse a set of pictures: a grid of thumbnails, each
 * opening the set in <talos-picture-viewer> at that picture, with the arrow
 * keys moving between pictures in the grid and in the viewer.
 *
 *   <talos-gallery label="Array inspection">
 *     <a href="/a-full.jpg"><img src="/a-thumb.jpg" alt="Array A"></a>
 *     <img src="/b.jpg" data-full="/b-full.jpg" data-caption="Array B, 04:12" alt="Array B">
 *   </talos-gallery>
 *
 * Each child is one picture. The large picture, first that applies: the
 * child's `href` (a link), its img's `data-full`, its img's `src`. The caption:
 * `data-caption` on the child or its img, else the img's alt.
 *
 * Keys (grid): arrows move between thumbnails (Up/Down by a row), Home/End the
 * first / last, Enter or Space opens the viewer. In the viewer: its own keys,
 * and closing returns focus to the thumbnail of the picture last shown.
 *
 * Attributes:
 *   label      accessible name of the grid
 *   min        minimum thumbnail width, a CSS length           (default 9rem)
 *   ratio      thumbnail aspect ratio                          (default 1)
 *   max-zoom   zoom ceiling, passed to the viewer
 *              (default 4) (range 1..10 step 0.5)
 *
 * Methods:  open(index), close().
 * Property: .pictures (read-only) — the items handed to the viewer.
 * Events:   talos:open { index }, talos:close, talos:select { index },
 *           talos:zoom { zoom } from the viewer (bubbling, composed).
 * Parts:    grid, viewer (and the viewer's parts via exportparts).
 * Needs <talos-picture-viewer> registered (the barrel and this element's own
 * entry both register it).
 */
import { elementBase } from "./base";
import { parseRatio } from "./media";
import type { TalosPictureViewer, ViewerItem } from "./talos-picture-viewer";

const FILL: [string, string][] = [["display", "block"], ["width", "100%"], ["height", "100%"], ["object-fit", "cover"]];

export class TalosGallery extends elementBase() {
  static get observedAttributes() {
    return ["label", "min", "ratio", "max-zoom"];
  }

  private root: ShadowRoot;
  private grid: HTMLElement;
  private viewer: TalosPictureViewer;
  private active = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(var(--_min, 9rem), 100%), 1fr));
          gap: var(--talos-space-2, 0.5rem);
        }
        ::slotted(*) {
          --_cut: var(--talos-chamfer-btn, 10px);
          position: relative;
          display: block;
          box-sizing: border-box;
          width: 100%;
          min-width: 0;
          height: auto;
          object-fit: cover;
          aspect-ratio: var(--_ratio, 1);
          overflow: hidden;
          border: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          background: var(--talos-surface-1, hsl(0 0% 7%));
          clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
          cursor: zoom-in;
          outline: none;
        }
        ::slotted(:hover) { border-color: var(--talos-edge-strong, hsl(0 0% 100% / 0.55)); }
        ::slotted(:focus-visible) {
          border-color: var(--talos-focus-ring, #fff);
          box-shadow: inset 0 0 0 1px var(--talos-focus-ring, #fff);
        }
        @media (forced-colors: active) {
          ::slotted(*) { border-color: CanvasText; }
          ::slotted(:focus-visible) { border-color: Highlight; box-shadow: none; outline: 2px solid Highlight; }
        }
      </style>
      <div class="grid" part="grid" role="group"><slot></slot></div>
      <talos-picture-viewer part="viewer" exportparts="dialog, bar, caption, counter, stage, image, prev, next, zoom-in, zoom-out, zoom-reset, close"></talos-picture-viewer>`;
    this.grid = this.root.querySelector(".grid")!;
    this.viewer = this.root.querySelector("talos-picture-viewer")! as TalosPictureViewer;
    this.root.querySelector("slot")!.addEventListener("slotchange", () => this.render());
    this.addEventListener("click", this.onClick);
    this.addEventListener("keydown", this.onKeydown);
    this.viewer.addEventListener("talos:close", this.onViewerClose);
  }

  connectedCallback(): void {
    this.render();
  }

  attributeChangedCallback(): void {
    this.render();
  }

  /** The thumbnails: every element child. */
  private tiles(): HTMLElement[] {
    return [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.hasAttribute("slot"));
  }

  /** What the viewer shows, one entry per thumbnail. */
  get pictures(): ViewerItem[] {
    return this.tiles().map((tile) => {
      const img = tile instanceof HTMLImageElement ? tile : tile.querySelector("img");
      const href = tile.getAttribute("href");
      const src = href || img?.dataset.full || img?.getAttribute("src") || "";
      const alt = img?.alt ?? "";
      const caption = tile.dataset.caption || img?.dataset.caption || alt;
      return { src, alt, caption };
    });
  }

  open(index: number): void {
    const items = this.pictures;
    if (!items[index]?.src) return;
    this.active = index;
    this.syncTabStops();
    this.viewer.items = items;
    this.viewer.show(index);
  }

  close(): void {
    this.viewer.close();
  }

  private onClick = (e: MouseEvent): void => {
    if (e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const tiles = this.tiles();
    const i = tiles.findIndex((t) => t.contains(e.target as Node));
    if (i < 0) return;
    e.preventDefault();
    this.open(i);
  };

  /** Columns in the rendered grid: tiles sharing the first tile's row. */
  private columns(tiles: HTMLElement[]): number {
    const top = tiles[0]?.offsetTop ?? 0;
    const n = tiles.filter((t) => t.offsetTop === top).length;
    if (n > 0 && n < tiles.length) return n;
    const cols = getComputedStyle(this.grid).gridTemplateColumns.split(" ").filter(Boolean).length;
    return Math.max(1, Math.min(tiles.length, cols || tiles.length));
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tiles = this.tiles();
    const i = tiles.findIndex((t) => t.contains(e.target as Node));
    if (i < 0) return;
    const cols = this.columns(tiles);
    let next: number | null = null;
    switch (e.key) {
      case "ArrowRight": next = Math.min(tiles.length - 1, i + 1); break;
      case "ArrowLeft": next = Math.max(0, i - 1); break;
      case "ArrowDown": next = i + cols < tiles.length ? i + cols : i; break;
      case "ArrowUp": next = i - cols >= 0 ? i - cols : i; break;
      case "Home": next = 0; break;
      case "End": next = tiles.length - 1; break;
      case "Enter":
      case " ":
        e.preventDefault();
        this.open(i);
        return;
      default: return;
    }
    e.preventDefault();
    this.focusTile(next);
  };

  private onViewerClose = (): void => {
    this.focusTile(this.viewer.index);
  };

  private focusTile(i: number): void {
    this.active = i;
    this.syncTabStops();
    this.tiles()[i]?.focus();
  }

  /** Roving tab stop: one thumbnail in the tab order, the active one. */
  private syncTabStops(): void {
    const tiles = this.tiles();
    if (this.active >= tiles.length) this.active = Math.max(0, tiles.length - 1);
    tiles.forEach((t, i) => {
      t.tabIndex = i === this.active ? 0 : -1;
    });
  }

  private render(): void {
    const tiles = this.tiles();
    const n = tiles.length;
    tiles.forEach((t, i) => {
      if (!(t instanceof HTMLAnchorElement || t instanceof HTMLButtonElement)) t.setAttribute("role", "button");
      t.setAttribute("aria-haspopup", "dialog");
      const img = t instanceof HTMLImageElement ? t : t.querySelector("img");
      // A slotted tile is styled from here; an img inside a link tile is not, so it fills its tile inline.
      if (img && img !== t) for (const [k, v] of FILL) img.style.setProperty(k, v);
      t.setAttribute("aria-label", `${img?.alt || `Picture ${i + 1}`}, ${i + 1} of ${n}`);
    });
    this.syncTabStops();
    const label = this.getAttribute("label");
    if (label) this.grid.setAttribute("aria-label", label);
    else this.grid.removeAttribute("aria-label");
    const min = this.getAttribute("min");
    if (min) this.grid.style.setProperty("--_min", min);
    else this.grid.style.removeProperty("--_min");
    this.style.setProperty("--_ratio", String(parseRatio(this.getAttribute("ratio")) ?? 1));
    const zoom = this.getAttribute("max-zoom");
    if (zoom) this.viewer.setAttribute("max-zoom", zoom);
    else this.viewer.removeAttribute("max-zoom");
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-gallery": TalosGallery;
  }
}
