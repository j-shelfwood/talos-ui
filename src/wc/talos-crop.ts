/**
 * <talos-crop> — crop a picture: a box over the image, dragged to move,
 * resized by its eight handles, optionally locked to an aspect ratio, nudged
 * from the keyboard; its value is the crop rectangle in the image's own pixels.
 *
 *   <form>
 *     <talos-crop name="crop" aspect="16/9" label="Thumbnail crop">
 *       <img src="/frame.jpg" alt="Frame 0412">
 *     </talos-crop>
 *   </form>
 *
 * The rectangle is in source pixels: the slotted img's natural size, or the
 * `width`/`height` attributes when given (the size of the original the crop
 * will be applied to). Until a size is known there is no rectangle (value null).
 * Press outside the box and drag to draw a new one.
 *
 * Keys (focus on the box): arrows move it 1 % of the image (Shift: 10 %);
 * Alt+arrows resize from the bottom-right corner (Right/Down grow, Left/Up
 * shrink; Shift: 10 %); the aspect lock holds throughout.
 *
 * Attributes:
 *   value         "x y width height" in source pixels (reflects); absent = the
 *                 centred default box (80 % of the image, at `aspect`)
 *   aspect        lock the box's ratio ("1", "16/9", "4:3")
 *   min-size      smallest box side in source pixels
 *                 (default 16) (range 4..256 step 4)
 *   width, height source size; absent: the image's natural size
 *                 (range 16..4000 step 1)
 *   label         accessible name                                 (default "Crop")
 *   name          form field name; submits the box
 *   disabled      no interaction; out of the tab order (flag)
 *   required      an absent box is invalid (valueMissing) (flag)
 *
 * Property: .rect — { x, y, width, height } | null (read-only); .value — the string.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { x, y, width, height } — on a user change.
 * Parts:    frame, box, handle (each also handle-n, handle-ne, …), grid, readout.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { coord, formatPlain } from "./format";
import { HATCH_CSS, parseRatio } from "./media";
import { clamp } from "../util";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Edge = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
const EDGES: Edge[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * A rectangle held inside [0, W] × [0, H], at least `min` on each side and,
 * with `aspect`, at that width / height ratio. `anchor` names the edges that
 * stay put while the size is fixed up (the ones opposite the dragged handle).
 */
export function fitRect(r: CropRect, W: number, H: number, min: number, aspect: number | null, anchor: { right?: boolean; bottom?: boolean } = {}): CropRect {
  let { x, y, width: w, height: h } = r;
  const right = x + w;
  const bottom = y + h;
  const lo = Math.min(min, W, H);
  w = clamp(w, lo, W);
  h = clamp(h, lo, H);
  if (aspect) {
    // Fit the locked ratio inside the requested box, then inside the image.
    if (w / h > aspect) w = h * aspect;
    else h = w / aspect;
    const k = Math.min(1, W / w, H / h);
    w *= k;
    h *= k;
    if (w < lo || h < lo) {
      const g = Math.max(lo / w, lo / h);
      w = Math.min(W, w * g);
      h = Math.min(H, h * g);
    }
  }
  if (anchor.right) x = right - w;
  if (anchor.bottom) y = bottom - h;
  x = clamp(x, 0, W - w);
  y = clamp(y, 0, H - h);
  return { x, y, width: w, height: h };
}

const round = (r: CropRect): CropRect => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });

export class TalosCrop extends FormControl {
  static get observedAttributes() {
    return ["value", "aspect", "min-size", "width", "height", "label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private frame: HTMLElement;
  private box: HTMLElement;
  private readout: HTMLElement;
  private img: HTMLImageElement | null = null;
  private drag: { mode: "move" | "draw" | Edge; x: number; y: number; start: CropRect; id: number } | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: block; position: relative; font-family: var(--talos-font-display, system-ui); }
        :host([hidden]) { display: none; }
        .frame {
          position: relative;
          overflow: hidden;
          aspect-ratio: var(--_ratio, 1.5);
          border: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          cursor: crosshair;
          touch-action: none;
          user-select: none;
          ${HATCH_CSS}
        }
        ::slotted(img) { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: fill; pointer-events: none; }
        .box {
          position: absolute;
          box-sizing: border-box;
          border: 1px solid var(--talos-foreground, #fff);
          box-shadow: 0 0 0 100vmax hsl(var(--talos-background-hsl, 0 0% 0%) / 0.6);
          cursor: move;
          outline: none;
        }
        .box[hidden] { display: none; }
        .box:focus-visible { border-color: var(--talos-focus-ring, #fff); outline: 1px solid var(--talos-focus-ring, #fff); outline-offset: 2px; }
        .grid { position: absolute; inset: 0; pointer-events: none; opacity: 0.45;
          background:
            linear-gradient(to right, transparent calc(33.333% - 0.5px), var(--talos-foreground, #fff) calc(33.333% - 0.5px) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px) calc(66.666% - 0.5px), var(--talos-foreground, #fff) calc(66.666% - 0.5px) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px)),
            linear-gradient(to bottom, transparent calc(33.333% - 0.5px), var(--talos-foreground, #fff) calc(33.333% - 0.5px) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px) calc(66.666% - 0.5px), var(--talos-foreground, #fff) calc(66.666% - 0.5px) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px));
        }
        .handle { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; box-sizing: border-box; border: 1px solid var(--talos-background, #000); background: var(--talos-foreground, #fff); }
        .handle[data-edge="nw"] { left: 0; top: 0; cursor: nwse-resize; }
        .handle[data-edge="n"] { left: 50%; top: 0; cursor: ns-resize; }
        .handle[data-edge="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
        .handle[data-edge="e"] { left: 100%; top: 50%; cursor: ew-resize; }
        .handle[data-edge="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
        .handle[data-edge="s"] { left: 50%; top: 100%; cursor: ns-resize; }
        .handle[data-edge="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
        .handle[data-edge="w"] { left: 0; top: 50%; cursor: ew-resize; }
        :host([aspect]) .handle:is([data-edge="n"], [data-edge="e"], [data-edge="s"], [data-edge="w"]) { display: none; }
        .readout {
          position: absolute;
          left: 0;
          bottom: calc(100% + 4px);
          padding: 0.1rem 0.35rem;
          white-space: nowrap;
          font-size: calc(0.6rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.04em;
          color: var(--talos-background, #000);
          background: var(--talos-foreground, #fff);
          pointer-events: none;
        }
        .box[data-top] .readout { bottom: auto; top: calc(100% + 4px); }
        :host([disabled]) .frame, :host([data-form-disabled]) .frame { opacity: 0.5; pointer-events: none; }
        @media (forced-colors: active) {
          .box { border-color: Highlight; box-shadow: none; }
          .handle { background: Highlight; border-color: Canvas; forced-color-adjust: none; }
          .readout { color: Canvas; background: CanvasText; forced-color-adjust: none; }
        }
      </style>
      <div class="frame" part="frame">
        <slot></slot>
        <div class="box" part="box" tabindex="0" hidden>
          <div class="grid" part="grid"></div>
          ${EDGES.map((e) => `<span class="handle" part="handle handle-${e}" data-edge="${e}" aria-hidden="true"></span>`).join("")}
          <span class="readout" part="readout" aria-hidden="true"></span>
        </div>
      </div>`;
    this.frame = this.root.querySelector(".frame")!;
    this.box = this.root.querySelector(".box")!;
    this.readout = this.root.querySelector(".readout")!;
    this.root.querySelector("slot")!.addEventListener("slotchange", () => this.bind());
    this.box.addEventListener("keydown", this.onKeydown);
    this.frame.addEventListener("pointerdown", this.onPointerDown);
    this.frame.addEventListener("pointermove", this.onPointerMove);
    this.frame.addEventListener("pointerup", this.onPointerUp);
    this.frame.addEventListener("pointercancel", this.onPointerUp);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.bind();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  private bind(): void {
    const img = this.querySelector("img");
    if (img !== this.img) {
      this.img?.removeEventListener("load", this.onImgLoad);
      this.img = img;
      img?.addEventListener("load", this.onImgLoad);
    }
    this.render();
  }

  private onImgLoad = (): void => this.render();

  /** The source size in pixels; null until known. */
  private source(): { W: number; H: number } | null {
    const W = num(this, "width", this.img?.naturalWidth || 0);
    const H = num(this, "height", this.img?.naturalHeight || 0);
    return W > 0 && H > 0 ? { W, H } : null;
  }

  private aspect(): number | null {
    return parseRatio(this.getAttribute("aspect"));
  }

  private min(): number {
    return Math.max(1, num(this, "min-size", 16));
  }

  /** The crop rectangle in source pixels; null until the source size is known. */
  get rect(): CropRect | null {
    const src = this.source();
    if (!src) return null;
    const { W, H } = src;
    const parts = (this.getAttribute("value") ?? "").trim().split(/[\s,]+/).map(Number);
    const given = parts.length === 4 && parts.every(Number.isFinite) ? { x: parts[0], y: parts[1], width: parts[2], height: parts[3] } : null;
    const aspect = this.aspect();
    const start = given ?? (() => {
      const w = W * 0.8;
      const h = H * 0.8;
      const fit = fitRect({ x: 0, y: 0, width: w, height: h }, W, H, this.min(), aspect);
      return { ...fit, x: (W - fit.width) / 2, y: (H - fit.height) / 2 };
    })();
    return round(fitRect(start, W, H, this.min(), aspect));
  }

  get value(): string | null {
    const r = this.rect;
    return r ? `${r.x} ${r.y} ${r.width} ${r.height}` : this.getAttribute("value");
  }
  set value(v: string | string[] | number | null) {
    if (v === null || v === undefined || v === "") this.removeAttribute("value");
    else this.setAttribute("value", Array.isArray(v) ? v.join(" ") : String(v));
  }

  focus(options?: FocusOptions): void {
    this.box.focus(options);
  }

  private commit(r: CropRect, anchor: { right?: boolean; bottom?: boolean } = {}): void {
    const src = this.source();
    if (!src) return;
    const next = round(fitRect(r, src.W, src.H, this.min(), this.aspect(), anchor));
    const prev = this.rect;
    if (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height) return;
    this.setAttribute("value", `${next.x} ${next.y} ${next.width} ${next.height}`);
    fireValueChange<CropRect>(this, next);
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.ctrlKey || e.metaKey) return;
    const src = this.source();
    const r = this.rect;
    if (!src || !r) return;
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const k = e.shiftKey ? 0.1 : 0.01;
    const dx = d[0] * Math.max(1, Math.round(src.W * k));
    const dy = d[1] * Math.max(1, Math.round(src.H * k));
    if (e.altKey) {
      const aspect = this.aspect();
      // Resize from the bottom-right: with a lock, a vertical key resizes by height.
      let width = r.width + dx;
      let height = r.height + dy;
      if (aspect && dy !== 0) width = height * aspect;
      else if (aspect) height = width / aspect;
      this.commit({ x: r.x, y: r.y, width, height });
    } else {
      this.commit({ ...r, x: r.x + dx, y: r.y + dy });
    }
  };

  /** Pointer position in source pixels. */
  private at(e: PointerEvent): [number, number] | null {
    const src = this.source();
    const b = this.frame.getBoundingClientRect();
    if (!src || !b.width || !b.height) return null;
    return [((e.clientX - b.left) / b.width) * src.W, ((e.clientY - b.top) / b.height) * src.H];
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isDisabled() || e.button > 0) return;
    const p = this.at(e);
    const r = this.rect;
    if (!p || !r) return;
    e.preventDefault();
    const handle = (e.target as Element).closest?.<HTMLElement>(".handle");
    const inBox = (e.target as Element).closest?.(".box");
    const mode = handle ? (handle.dataset.edge as Edge) : inBox ? "move" : "draw";
    this.drag = { mode, x: p[0], y: p[1], start: mode === "draw" ? { x: p[0], y: p[1], width: 0, height: 0 } : r, id: e.pointerId };
    this.frame.setPointerCapture?.(e.pointerId);
    this.box.focus({ preventScroll: true });
  };

  private onPointerMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    const p = this.at(e);
    if (!p) return;
    const dx = p[0] - d.x;
    const dy = p[1] - d.y;
    const s = d.start;
    if (d.mode === "move") return this.commit({ ...s, x: s.x + dx, y: s.y + dy });
    if (d.mode === "draw") {
      const x = Math.min(d.x, p[0]);
      const y = Math.min(d.y, p[1]);
      return this.commit({ x, y, width: Math.abs(dx), height: Math.abs(dy) }, { right: p[0] < d.x, bottom: p[1] < d.y });
    }
    const edge = d.mode;
    let { x, y, width, height } = s;
    if (edge.includes("e")) width = s.width + dx;
    if (edge.includes("s")) height = s.height + dy;
    if (edge.includes("w")) {
      width = s.width - dx;
      x = s.x + dx;
    }
    if (edge.includes("n")) {
      height = s.height - dy;
      y = s.y + dy;
    }
    const aspect = this.aspect();
    if (aspect) {
      // Corner handles: the larger move wins, the other side follows the ratio.
      if (Math.abs(width - s.width) / aspect >= Math.abs(height - s.height)) height = width / aspect;
      else width = height * aspect;
    }
    this.commit({ x, y, width, height }, { right: edge.includes("w"), bottom: edge.includes("n") });
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.drag) return;
    this.frame.releasePointerCapture?.(e.pointerId);
    this.drag = null;
  };

  protected render(): void {
    const src = this.source();
    const r = this.rect;
    this.frame.style.setProperty("--_ratio", src ? String(src.W / src.H) : "1.5");
    this.box.hidden = !r || !src;
    const disabled = this.isDisabled();
    this.toggleAttribute("data-form-disabled", this.formDisabled);
    this.box.tabIndex = disabled ? -1 : 0;
    const label = this.getAttribute("label") ?? "Crop";
    this.box.setAttribute("role", "group");
    this.box.setAttribute("aria-roledescription", "crop area");
    if (src && r) {
      const pct = (n: number, of: number) => `${coord((n / of) * 100, 3)}%`;
      this.box.style.left = pct(r.x, src.W);
      this.box.style.top = pct(r.y, src.H);
      this.box.style.width = pct(r.width, src.W);
      this.box.style.height = pct(r.height, src.H);
      this.box.toggleAttribute("data-top", r.y < src.H * 0.08);
      const n = (v: number) => formatPlain(this, v, { maximumFractionDigits: 0 });
      this.readout.textContent = `${n(r.width)} × ${n(r.height)}`;
      this.box.setAttribute("aria-label", `${label}: ${n(r.width)} by ${n(r.height)} pixels at ${n(r.x)}, ${n(r.y)}`);
      this.box.setAttribute("aria-description", "Arrow keys move the crop, Alt with arrow keys resizes it, Shift moves further.");
    } else {
      this.box.setAttribute("aria-label", `${label}: no image`);
    }
    if (disabled) this.box.setAttribute("aria-disabled", "true");
    else this.box.removeAttribute("aria-disabled");
    const value = r ? `${r.x} ${r.y} ${r.width} ${r.height}` : null;
    this.setFormValue(value);
    const missing = this.hasAttribute("required") && !r;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please choose a crop." : "", this.box);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-crop": TalosCrop;
  }
}
