/**
 * <talos-preview-rail> — jump along a rail with previews: a row of ticks (or
 * thumbnails), one per item of a target view, that shows a preview of the
 * item under the pointer or the keyboard focus and jumps the view to it on a
 * press. Pairs with <talos-carousel> (and follows it), or drives any scroll
 * container whose children are the items.
 *
 *   <talos-carousel id="stations">…</talos-carousel>
 *   <talos-preview-rail for="stations" label="Jump to station"></talos-preview-rail>
 *
 *   rail.items = [{ label: "00:00 Launch", src: "/f0.jpg" }, …];   // without `for`
 *
 * Items, first that applies: `.items`; the children of the `for` element (the
 * label from `data-label`, `aria-label` unless it is a generated "n of N", the
 * first heading, else the text; the preview picture from `data-preview` or
 * the first img).
 *
 * Keys (one tab stop): Left/Right move between ticks and preview each,
 * Home/End the ends, Enter or Space jumps, Escape hides the preview.
 *
 * Attributes:
 *   for        id of the target view
 *   current    the item the view shows, 0-based (reflects; follows the
 *              target's talos:change)
 *   label      accessible name of the rail                  (default "Preview rail")
 *   thumbs     draw thumbnails instead of ticks (items with a picture)
 *   static     the jump scrolls instantly (also under reduced motion)
 *
 * Methods:  jump(index).
 * Property: .items — [{ label, src? }].
 * Events:   talos:select { index } on a jump; talos:hover { index | null } as
 *           the preview moves (bubbling, composed).
 * Parts:    rail, tick, preview, preview-image, preview-label.
 */
import { motionOff, num, upgradeProps } from "./bands";
import { elementBase } from "./base";
import { coord } from "./format";
import { clamp } from "../util";

export interface RailItem {
  label: string;
  src?: string;
}

/** Most items drawn as ticks; a longer list is cut to this many. */
export const MAX_ITEMS = 500;

const GENERATED_LABEL = /^\d+ of \d+$/;

/** The label and preview picture of one child of the target view. */
function itemOf(el: Element, i: number): RailItem {
  const h = el as HTMLElement;
  const aria = h.getAttribute("aria-label");
  const label =
    h.dataset.label ||
    (aria && !GENERATED_LABEL.test(aria) ? aria : "") ||
    h.querySelector("h1, h2, h3, h4, h5, h6, figcaption")?.textContent?.trim() ||
    h.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) ||
    `Item ${i + 1}`;
  const src = h.dataset.preview || (h instanceof HTMLImageElement ? h.src : h.querySelector("img")?.getAttribute("src")) || undefined;
  return src ? { label, src } : { label };
}

export class TalosPreviewRail extends elementBase() {
  static get observedAttributes() {
    return ["for", "current", "label", "thumbs"];
  }

  private root: ShadowRoot;
  private rail: HTMLElement;
  private preview: HTMLElement;
  private previewImg: HTMLImageElement;
  private previewLabel: HTMLElement;
  private _items: RailItem[] | null = null;
  private focusIndex = 0;
  private shown: number | null = null;
  private target: Element | null = null;
  private targetObserver: MutationObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: block; position: relative; font-family: var(--talos-font-display, system-ui); }
        :host([hidden]) { display: none; }
        .rail {
          position: relative;
          display: flex;
          align-items: flex-end;
          gap: 2px;
          height: 1.75rem;
          border-bottom: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.36));
        }
        :host([thumbs]) .rail { height: 3rem; gap: 4px; border-bottom: 0; }
        .tick {
          flex: 1;
          min-width: 3px;
          height: 100%;
          padding: 0;
          border: 0;
          background: none;
          cursor: pointer;
          display: flex;
          align-items: flex-end;
          justify-content: center;
        }
        .tick::before {
          content: "";
          display: block;
          width: 1px;
          height: 45%;
          background: var(--talos-edge-strong, hsl(0 0% 100% / 0.55));
        }
        .tick:hover::before, .tick[data-shown]::before { height: 80%; background: var(--talos-text-primary, #e7e9ec); }
        .tick[aria-current="true"]::before { width: 3px; height: 100%; background: var(--talos-foreground, #fff); }
        :host([thumbs]) .tick { background: center / cover no-repeat var(--_thumb, none) var(--talos-surface-1, hsl(0 0% 7%)); border: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12)); opacity: 0.6; }
        :host([thumbs]) .tick::before { display: none; }
        :host([thumbs]) .tick:hover, :host([thumbs]) .tick[data-shown] { opacity: 1; }
        :host([thumbs]) .tick[aria-current="true"] { opacity: 1; border-color: var(--talos-foreground, #fff); }
        .tick:focus { outline: none; }
        .tick:focus-visible::before { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, #fff); outline-offset: 3px; }
        :host([thumbs]) .tick:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, #fff); outline-offset: 1px; }
        .preview {
          --_cut: var(--talos-chamfer-flag, 8px);
          position: absolute;
          bottom: calc(100% + 0.5rem);
          left: 0;
          z-index: 2;
          width: 10rem;
          box-sizing: border-box;
          border: 1px solid var(--talos-hud-edge-hot, hsl(0 0% 100% / 0.7));
          background: var(--talos-surface-2, hsl(0 0% 10%));
          clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
          pointer-events: none;
          transform: translateX(-50%);
        }
        .preview[hidden] { display: none; }
        .preview img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
        .preview img[hidden] { display: none; }
        .preview-label {
          padding: 0.3rem 0.45rem;
          font-size: calc(0.65rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-transform: uppercase;
          color: var(--talos-text-primary, #e7e9ec);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        @media (forced-colors: active) {
          .tick::before { background: ButtonText; }
          .tick[aria-current="true"]::before, .tick[data-shown]::before { background: Highlight; }
          .preview { border-color: CanvasText; background: Canvas; }
          .preview-label { color: CanvasText; }
        }
      </style>
      <div class="rail" part="rail" role="toolbar"></div>
      <div class="preview" part="preview" hidden aria-hidden="true">
        <img part="preview-image" alt="" hidden>
        <div class="preview-label" part="preview-label"></div>
      </div>`;
    this.rail = this.root.querySelector(".rail")!;
    this.preview = this.root.querySelector(".preview")!;
    this.previewImg = this.root.querySelector(".preview img")!;
    this.previewLabel = this.root.querySelector(".preview-label")!;
    this.rail.addEventListener("click", this.onClick);
    this.rail.addEventListener("keydown", this.onKeydown);
    this.rail.addEventListener("pointermove", this.onPointerMove);
    this.rail.addEventListener("pointerleave", () => {
      if (!this.rail.contains(this.root.activeElement)) this.show(null);
      else this.show(this.focusIndex);
    });
    this.rail.addEventListener("focusin", (e) => {
      const i = this.tickIndex(e.target);
      if (i !== null) this.show(i);
    });
    this.rail.addEventListener("focusout", (e) => {
      if (!this.rail.contains(e.relatedTarget as Node)) this.show(null);
    });
  }

  connectedCallback(): void {
    upgradeProps(this, ["items"]);
    this.bindTarget();
    this.render();
  }

  disconnectedCallback(): void {
    this.target?.removeEventListener("talos:change", this.onTargetChange);
    this.targetObserver?.disconnect();
    this.target = null;
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return;
    if (name === "for") this.bindTarget();
    this.render();
  }

  get items(): RailItem[] {
    const list = this._items ?? (this.target ? [...this.target.children].filter((c) => !c.hasAttribute("slot")).map(itemOf) : []);
    return list.slice(0, MAX_ITEMS);
  }
  set items(v: RailItem[] | null) {
    this._items = Array.isArray(v) ? v.filter((i) => i && typeof i.label === "string") : null;
    if (this.isConnected) this.render();
  }

  get current(): number {
    const n = this.items.length;
    return n ? clamp(Math.trunc(num(this, "current", 0)), 0, n - 1) : 0;
  }
  set current(v: number) {
    this.setAttribute("current", String(v));
  }

  /** Jump the target view to item `index` and make it current. */
  jump(index: number): void {
    const n = this.items.length;
    if (!n) return;
    const i = clamp(Math.trunc(index), 0, n - 1);
    this.current = i;
    const t = this.target as (Element & { goTo?: (i: number) => void }) | null;
    if (t && typeof t.goTo === "function") t.goTo(i);
    else t?.children[i]?.scrollIntoView?.({ behavior: motionOff(this) ? "instant" : "smooth", block: "nearest", inline: "start" });
    this.dispatchEvent(new CustomEvent("talos:select", { detail: { index: i }, bubbles: true, composed: true }));
  }

  private bindTarget(): void {
    this.target?.removeEventListener("talos:change", this.onTargetChange);
    const id = this.getAttribute("for");
    this.target = id ? (this.getRootNode() as Document | ShadowRoot).getElementById?.(id) ?? null : null;
    this.target?.addEventListener("talos:change", this.onTargetChange);
    this.targetObserver?.disconnect();
    this.targetObserver = null;
    if (this.target && typeof MutationObserver !== "undefined") {
      // Items are the target's children: re-render when they come and go.
      this.targetObserver = new MutationObserver(() => this.render());
      this.targetObserver.observe(this.target, { childList: true });
    }
  }

  private onTargetChange = (e: Event): void => {
    const i = (e as CustomEvent<{ index?: number }>).detail?.index;
    if (typeof i === "number" && e.target === this.target) this.current = i;
  };

  private ticks(): HTMLButtonElement[] {
    return [...this.rail.querySelectorAll<HTMLButtonElement>(".tick")];
  }

  private tickIndex(target: EventTarget | null): number | null {
    const t = (target as Element | null)?.closest?.(".tick");
    if (!t) return null;
    const i = this.ticks().indexOf(t as HTMLButtonElement);
    return i < 0 ? null : i;
  }

  private onClick = (e: MouseEvent): void => {
    const i = this.tickIndex(e.target);
    if (i !== null) this.jump(i);
  };

  /** The pointer scrubs the rail: the tick under it previews, wherever on the rail it is. */
  private onPointerMove = (e: PointerEvent): void => {
    const ticks = this.ticks();
    const r = this.rail.getBoundingClientRect();
    if (!ticks.length || !r.width) return;
    const i = clamp(Math.floor(((e.clientX - r.left) / r.width) * ticks.length), 0, ticks.length - 1);
    this.show(i);
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const n = this.ticks().length;
    const i = this.tickIndex(e.target) ?? this.focusIndex;
    let next: number | null = null;
    switch (e.key) {
      case "ArrowRight": next = Math.min(n - 1, i + 1); break;
      case "ArrowLeft": next = Math.max(0, i - 1); break;
      case "Home": next = 0; break;
      case "End": next = n - 1; break;
      case "Escape":
        if (this.shown === null) return;
        this.show(null);
        e.preventDefault();
        return;
      default: return;
    }
    e.preventDefault();
    this.focusIndex = next;
    this.syncTabStops();
    this.ticks()[next]?.focus();
    this.show(next);
  };

  private syncTabStops(): void {
    this.ticks().forEach((t, k) => (t.tabIndex = k === this.focusIndex ? 0 : -1));
  }

  /** Show the preview of item `i` above its tick; null hides it. */
  private show(i: number | null): void {
    const item = i === null ? null : this.items[i];
    const next = item ? i : null;
    this.ticks().forEach((t, k) => t.toggleAttribute("data-shown", k === next));
    this.preview.hidden = !item;
    if (item) {
      this.previewLabel.textContent = item.label;
      this.previewImg.hidden = !item.src;
      if (item.src && this.previewImg.getAttribute("src") !== item.src) this.previewImg.src = item.src;
      const tick = this.ticks()[i!];
      const half = this.preview.offsetWidth / 2;
      const x = tick.offsetLeft + tick.offsetWidth / 2;
      const max = this.rail.offsetWidth;
      this.preview.style.left = `${coord(max > 0 ? clamp(x, Math.min(half, max / 2), Math.max(max - half, max / 2)) : x)}px`;
    }
    if (next !== this.shown) {
      this.shown = next;
      this.dispatchEvent(new CustomEvent("talos:hover", { detail: { index: next }, bubbles: true, composed: true }));
    }
  }

  private render(): void {
    const items = this.items;
    const n = items.length;
    const cur = this.current;
    if (this.ticks().length !== n) {
      this.rail.replaceChildren(
        ...items.map(() => Object.assign(document.createElement("button"), { type: "button", className: "tick" })),
      );
      this.focusIndex = cur;
    }
    if (this.focusIndex >= n) this.focusIndex = Math.max(0, n - 1);
    const thumbs = this.hasAttribute("thumbs");
    this.ticks().forEach((t, k) => {
      t.setAttribute("part", "tick");
      t.setAttribute("aria-label", `${items[k].label}, ${k + 1} of ${n}`);
      t.setAttribute("aria-current", String(k === cur));
      if (thumbs && items[k].src) t.style.setProperty("--_thumb", `url("${items[k].src!.replace(/"/g, "%22")}")`);
      else t.style.removeProperty("--_thumb");
    });
    this.syncTabStops();
    this.rail.setAttribute("aria-label", this.getAttribute("label") ?? "Preview rail");
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-preview-rail": TalosPreviewRail;
  }
}
