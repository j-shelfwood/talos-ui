/**
 * <talos-picture-viewer> — view a picture large: a lightbox on a native modal
 * <dialog> (top layer, focus trap, Escape closes) with zoom and pan, and
 * previous / next through a set of pictures.
 *
 *   <talos-picture-viewer id="viewer" src="/deck-full.jpg" alt="Flight deck"></talos-picture-viewer>
 *   <button onclick="viewer.show()">View</button>
 *
 *   viewer.items = [{ src: "/a.jpg", alt: "Array A", caption: "Array A, 04:10 UTC" }, …];
 *   viewer.show(2);
 *
 * Keys (in the viewer): + / = zoom in, - zoom out, 0 fit; arrows pan while
 * zoomed, otherwise Left/Right go to the previous / next picture; Home/End
 * first / last; Escape closes. Pointer: the wheel zooms about the pointer, a
 * drag pans a zoomed picture, a double click toggles 2×.
 *
 * Attributes:
 *   src, alt, caption   a single picture (when `.items` is not set)
 *   index               the picture shown, 0-based (reflects)
 *   max-zoom            the zoom ceiling   (default 4) (range 1..10 step 0.5)
 *   label               the dialog's accessible name             (default: the picture's alt)
 *   static              zoom and pan jump instead of easing (also under reduced motion)
 *
 * Methods:  show(index?), close(), zoomTo(level), next(), prev().
 * Property: .items — [{ src, alt?, caption? }]; .open, .zoom (read-only).
 * Events:   talos:open { index }, talos:close, talos:select { index } on a
 *           picture change, talos:zoom { zoom }. All bubble and are composed.
 * Parts:    dialog, bar, caption, counter, stage, image, prev, next, zoom-in,
 *           zoom-out, zoom-reset, close, live.
 */
import { num, upgradeProps } from "./bands";
import { elementBase } from "./base";
import { coord, formatPlain } from "./format";
import { MEDIA_BUTTON_CSS } from "./media";
import { clamp } from "../util";

export interface ViewerItem {
  src: string;
  alt?: string;
  caption?: string;
}

const ZOOM_STEP = 1.5;

export class TalosPictureViewer extends elementBase() {
  static get observedAttributes() {
    return ["src", "alt", "caption", "index", "max-zoom", "label"];
  }

  private root: ShadowRoot;
  private dialog: HTMLDialogElement;
  private stage: HTMLElement;
  private image: HTMLImageElement;
  private caption: HTMLElement;
  private counter: HTMLElement;
  private live: HTMLElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private zoomOutBtn: HTMLButtonElement;
  private zoomInBtn: HTMLButtonElement;
  private _items: ViewerItem[] | null = null;
  private _zoom = 1;
  private panX = 0;
  private panY = 0;
  private drag: { x: number; y: number; px: number; py: number; id: number } | null = null;
  private returnFocus: HTMLElement | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: contents; }
        dialog {
          --_cut: var(--talos-chamfer, 14px);
          box-sizing: border-box;
          width: min(96vw, 1400px);
          height: min(92dvh, 1000px);
          max-width: none;
          max-height: none;
          margin: auto;
          padding: 0;
          border: 1px solid var(--talos-hud-edge-hot, hsl(0 0% 100% / 0.7));
          background: var(--talos-surface-1, hsl(0 0% 7%));
          color: var(--talos-text-primary, #e7e9ec);
          font-family: var(--talos-font-display, system-ui);
          clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
          overflow: hidden;
        }
        dialog[open] { display: grid; grid-template-rows: auto 1fr; }
        dialog::backdrop { background: var(--talos-overlay-scrim, hsl(0 0% 0% / 0.8)); }
        dialog:focus-visible { outline: none; }
        .bar {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 0.75rem;
          border-bottom: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
        }
        .caption {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: calc(0.75rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-transform: uppercase;
        }
        .counter, .zoom-level {
          font-variant-numeric: tabular-nums;
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          color: var(--talos-text-secondary, hsl(0 0% 62%));
        }
        .counter:empty { display: none; }
        .stage {
          position: relative;
          overflow: hidden;
          min-height: 0;
          cursor: zoom-in;
          touch-action: none;
          background-image: repeating-linear-gradient(135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.03) 0 2px, transparent 2px 7px);
        }
        .stage:focus { outline: none; }
        .stage:focus-visible { box-shadow: inset 0 0 0 1px var(--talos-focus-ring, #fff); }
        .stage[data-zoomed] { cursor: grab; }
        .stage[data-dragging] { cursor: grabbing; }
        .image {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          transform-origin: 50% 50%;
          transform: translate(var(--_px, 0px), var(--_py, 0px)) scale(var(--_z, 1));
          transition: var(--talos-still, transform 160ms var(--talos-ease-out, ease-out));
          user-select: none;
          -webkit-user-drag: none;
        }
        .stage[data-dragging] .image, :host([static]) .image { transition: none; }
        @media (prefers-reduced-motion: reduce) { .image { transition: none; } }
        .nav {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          height: 3rem;
          font-size: 1.1rem;
        }
        .nav[hidden] { display: none; }
        .prev { left: 0.5rem; }
        .next { right: 0.5rem; }
        .live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        ${MEDIA_BUTTON_CSS}
        @media (forced-colors: active) {
          dialog { border-color: CanvasText; }
          .stage:focus-visible { outline: 2px solid Highlight; }
        }
      </style>
      <dialog part="dialog">
        <div class="bar" part="bar">
          <span class="caption" part="caption"></span>
          <span class="counter" part="counter"></span>
          <button class="btn" part="zoom-out" type="button" aria-label="Zoom out">&minus;</button>
          <span class="zoom-level" aria-hidden="true"></span>
          <button class="btn" part="zoom-in" type="button" aria-label="Zoom in">+</button>
          <button class="btn" part="zoom-reset" type="button">Fit</button>
          <button class="btn" part="close" type="button" aria-label="Close">&#x2715;</button>
        </div>
        <div class="stage" part="stage" tabindex="0">
          <img class="image" part="image" alt="" draggable="false">
          <button class="btn nav prev" part="prev" type="button" aria-label="Previous picture">&#x25C2;</button>
          <button class="btn nav next" part="next" type="button" aria-label="Next picture">&#x25B8;</button>
        </div>
        <div class="live" part="live" aria-live="polite"></div>
      </dialog>`;
    const $ = <T extends Element>(s: string) => this.root.querySelector<T>(s)!;
    this.dialog = $("dialog");
    this.stage = $(".stage");
    this.image = $(".image");
    this.caption = $(".caption");
    this.counter = $(".counter");
    this.live = $(".live");
    this.prevBtn = $(".prev");
    this.nextBtn = $(".next");
    this.zoomOutBtn = $('[part="zoom-out"]');
    this.zoomInBtn = $('[part="zoom-in"]');
    this.prevBtn.addEventListener("click", () => this.prev());
    this.nextBtn.addEventListener("click", () => this.next());
    this.zoomOutBtn.addEventListener("click", () => this.zoomTo(this._zoom / ZOOM_STEP));
    this.zoomInBtn.addEventListener("click", () => this.zoomTo(this._zoom * ZOOM_STEP));
    $('[part="zoom-reset"]').addEventListener("click", () => this.zoomTo(1));
    $('[part="close"]').addEventListener("click", () => this.close());
    this.dialog.addEventListener("keydown", this.onKeydown);
    this.dialog.addEventListener("close", this.onClose);
    this.stage.addEventListener("wheel", this.onWheel, { passive: false });
    this.stage.addEventListener("dblclick", this.onDblClick);
    this.stage.addEventListener("pointerdown", this.onPointerDown);
    this.stage.addEventListener("pointermove", this.onPointerMove);
    this.stage.addEventListener("pointerup", this.onPointerUp);
    this.stage.addEventListener("pointercancel", this.onPointerUp);
  }

  connectedCallback(): void {
    upgradeProps(this, ["items"]);
    this.render();
  }

  attributeChangedCallback(name: string): void {
    if (name === "index" || name === "src") this.resetView();
    this.render();
  }

  /** The pictures to step through; null falls back to `src`/`alt`/`caption`. */
  get items(): ViewerItem[] {
    if (this._items) return this._items;
    const src = this.getAttribute("src");
    return src ? [{ src, alt: this.getAttribute("alt") ?? "", caption: this.getAttribute("caption") ?? undefined }] : [];
  }
  set items(v: ViewerItem[] | null) {
    this._items = Array.isArray(v) ? v.filter((i) => i && typeof i.src === "string" && i.src) : null;
    this.resetView();
    this.render();
  }

  get index(): number {
    const n = this.items.length;
    return n ? clamp(Math.trunc(num(this, "index", 0)), 0, n - 1) : 0;
  }
  set index(v: number) {
    this.setAttribute("index", String(v));
  }

  get open(): boolean {
    return this.dialog.open;
  }

  get zoom(): number {
    return this._zoom;
  }

  /** Open the viewer, on picture `index` when given. Nothing to show: stays closed. */
  show(index?: number): void {
    if (!this.items.length) return;
    if (index !== undefined) this.index = clamp(Math.trunc(index), 0, this.items.length - 1);
    if (this.dialog.open) return;
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.resetView();
    this.render();
    this.dialog.showModal();
    this.stage.focus();
    this.announce();
    this.dispatchEvent(new CustomEvent("talos:open", { detail: { index: this.index }, bubbles: true, composed: true }));
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  next(): void {
    this.go(this.index + 1);
  }

  prev(): void {
    this.go(this.index - 1);
  }

  /** Zoom to `level` (1 = fit, up to `max-zoom`), about the stage centre or the point (cx, cy) in stage px from its centre. */
  zoomTo(level: number, cx = 0, cy = 0): void {
    const z = clamp(level, 1, Math.max(1, num(this, "max-zoom", 4)));
    if (z === this._zoom) return;
    // Keep the point under (cx, cy) fixed while the scale changes.
    const k = z / this._zoom;
    this.panX = cx - (cx - this.panX) * k;
    this.panY = cy - (cy - this.panY) * k;
    this._zoom = z;
    this.clampPan();
    this.render();
    this.live.textContent = `Zoom ${this.zoomText()}`;
    this.dispatchEvent(new CustomEvent("talos:zoom", { detail: { zoom: z }, bubbles: true, composed: true }));
  }

  private go(i: number): void {
    const n = this.items.length;
    if (!n || i < 0 || i >= n || i === this.index) return;
    this.index = i;
    this.announce();
    this.dispatchEvent(new CustomEvent("talos:select", { detail: { index: i }, bubbles: true, composed: true }));
  }

  private zoomText(): string {
    return formatPlain(this, this._zoom, { style: "percent", maximumFractionDigits: 0 });
  }

  private announce(): void {
    const n = this.items.length;
    const item = this.items[this.index];
    const name = item?.caption || item?.alt || "";
    this.live.textContent = n > 1 ? `Picture ${this.index + 1} of ${n}${name ? `: ${name}` : ""}` : name;
  }

  private resetView(): void {
    this._zoom = 1;
    this.panX = 0;
    this.panY = 0;
  }

  /** Pan limits: the scaled picture never leaves a gap at the stage edge it covers. */
  private clampPan(): void {
    const r = this.stage.getBoundingClientRect();
    const mx = ((this._zoom - 1) * r.width) / 2;
    const my = ((this._zoom - 1) * r.height) / 2;
    this.panX = clamp(this.panX, -mx, mx);
    this.panY = clamp(this.panY, -my, my);
  }

  private pan(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.clampPan();
    this.render();
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const zoomed = this._zoom > 1;
    const stepPx = 40;
    switch (e.key) {
      case "+":
      case "=":
        this.zoomTo(this._zoom * ZOOM_STEP);
        break;
      case "-":
      case "_":
        this.zoomTo(this._zoom / ZOOM_STEP);
        break;
      case "0":
        this.zoomTo(1);
        break;
      case "ArrowLeft":
        if (zoomed) this.pan(stepPx, 0);
        else this.prev();
        break;
      case "ArrowRight":
        if (zoomed) this.pan(-stepPx, 0);
        else this.next();
        break;
      case "ArrowUp":
        if (!zoomed) return;
        this.pan(0, stepPx);
        break;
      case "ArrowDown":
        if (!zoomed) return;
        this.pan(0, -stepPx);
        break;
      case "Home":
        this.go(0);
        break;
      case "End":
        this.go(this.items.length - 1);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  private onClose = (): void => {
    this.resetView();
    this.render();
    this.returnFocus?.focus?.();
    this.returnFocus = null;
    this.dispatchEvent(new CustomEvent("talos:close", { bubbles: true, composed: true }));
  };

  private stageOffset(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.stage.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2);
    const y = e.clientY - (r.top + r.height / 2);
    return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0];
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const [cx, cy] = this.stageOffset(e);
    this.zoomTo(e.deltaY < 0 ? this._zoom * 1.2 : this._zoom / 1.2, cx, cy);
  };

  private onDblClick = (e: MouseEvent): void => {
    const [cx, cy] = this.stageOffset(e);
    this.zoomTo(this._zoom > 1 ? 1 : 2, cx, cy);
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this._zoom <= 1 || e.button > 0 || (e.target as Element).closest?.("button")) return;
    e.preventDefault();
    this.drag = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, id: e.pointerId };
    this.stage.setPointerCapture?.(e.pointerId);
    this.render();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    this.panX = this.drag.px + (e.clientX - this.drag.x);
    this.panY = this.drag.py + (e.clientY - this.drag.y);
    this.clampPan();
    this.render();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.drag) return;
    this.stage.releasePointerCapture?.(e.pointerId);
    this.drag = null;
    this.render();
  };

  private render(): void {
    const items = this.items;
    const n = items.length;
    const i = this.index;
    const item = items[i];
    if (item) {
      if (this.image.getAttribute("src") !== item.src) this.image.src = item.src;
      this.image.alt = item.alt ?? "";
    } else {
      this.image.removeAttribute("src");
      this.image.alt = "";
    }
    this.caption.textContent = item?.caption || item?.alt || "";
    this.counter.textContent = n > 1 ? `${i + 1} / ${n}` : "";
    this.prevBtn.hidden = n < 2;
    this.nextBtn.hidden = n < 2;
    this.prevBtn.disabled = i <= 0;
    this.nextBtn.disabled = i >= n - 1;
    const max = Math.max(1, num(this, "max-zoom", 4));
    this.zoomOutBtn.disabled = this._zoom <= 1;
    this.zoomInBtn.disabled = this._zoom >= max;
    this.root.querySelector(".zoom-level")!.textContent = this.zoomText();
    this.image.style.setProperty("--_z", coord(this._zoom, 3));
    this.image.style.setProperty("--_px", `${coord(this.panX)}px`);
    this.image.style.setProperty("--_py", `${coord(this.panY)}px`);
    this.stage.toggleAttribute("data-zoomed", this._zoom > 1);
    this.stage.toggleAttribute("data-dragging", this.drag !== null);
    this.stage.setAttribute("role", "group");
    this.stage.setAttribute("aria-label", `${item?.alt || item?.caption || "Picture"}${this._zoom > 1 ? `, zoom ${this.zoomText()}` : ""}`);
    this.stage.setAttribute("aria-roledescription", "zoomable picture");
    this.dialog.setAttribute("aria-label", this.getAttribute("label") ?? (item?.caption || item?.alt || "Picture viewer"));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-picture-viewer": TalosPictureViewer;
  }
}
