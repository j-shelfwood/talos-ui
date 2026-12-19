/**
 * <talos-picture> — keep a picture's shape before it loads: a frame at the
 * picture's aspect ratio holding a hatched placeholder, with the image fading
 * in over it once it has loaded, so nothing on the page moves.
 *
 *   <talos-picture ratio="16/9"><img src="/deck.jpg" alt="Flight deck"></talos-picture>
 *   <talos-picture><img src="/a.jpg" width="1200" height="800" alt="Array"></talos-picture>
 *
 * The ratio, first that applies: `ratio` ("16/9", "4:3", "1.5"); the slotted
 * img's `width`/`height` attributes; square. The frame takes it before any
 * byte of the image arrives, which is what removes the layout shift.
 *
 * Attributes:
 *   ratio     aspect ratio of the frame
 *   fit       {"cover" | "contain"} how the image fills the frame (default cover)
 *   static    no fade: the image appears at once (also under reduced motion) (flag)
 *
 * Host state: `data-loaded` once the image has loaded; `data-failed` when it
 * errors, the placeholder stays and `part="fallback"` names the picture (its
 * alt text, else "No image"). No `src` is no data: the placeholder stays.
 * Events:   talos:load, talos:error (composed, bubbling).
 * Parts:    frame, fallback.
 * Slot:     the <img> (or <picture>).
 */
import { cutOverlayCss, cutShapeCss } from "./chamfer";
import { HATCH_CSS, parseRatio } from "./media";
import { elementBase } from "./base";

export class TalosPicture extends elementBase() {
  static get observedAttributes() {
    return ["ratio", "fit"];
  }

  private root: ShadowRoot;
  private frame: HTMLElement;
  private fallback: HTMLElement;
  private img: HTMLImageElement | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_cut: var(--talos-chamfer-btn, 10px);
          --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          --_fade: 320ms;
          display: block;
          position: relative;
        }
        :host([hidden]) { display: none; }
        .frame {
          position: relative;
          overflow: hidden;
          aspect-ratio: var(--_ratio, 1);
          border: 1px solid var(--_edge);
          ${HATCH_CSS}
          ${cutShapeCss("br")}
        }
        .frame::after {${cutOverlayCss}
        }
        ::slotted(img), ::slotted(picture) {
          position: absolute;
          inset: 0;
          display: block;
          width: 100%;
          height: 100%;
          object-fit: var(--_fit, cover);
          opacity: 0;
          transition: var(--talos-still, opacity var(--_fade) var(--talos-ease-out, ease-out));
        }
        :host([data-loaded]) ::slotted(img), :host([data-loaded]) ::slotted(picture) { opacity: 1; }
        :host([data-loaded]) .frame { background-image: none; }
        :host([static]) ::slotted(img), :host([static]) ::slotted(picture) { transition: none; }
        @media (prefers-reduced-motion: reduce) {
          ::slotted(img), ::slotted(picture) { transition: none; }
        }
        .fallback {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          padding: 0.5rem;
          text-align: center;
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-transform: uppercase;
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
        }
        .fallback[hidden] { display: none; }
        @media (forced-colors: active) {
          .frame { border-color: CanvasText; background-image: none; }
          .fallback { color: GrayText; }
        }
      </style>
      <div class="frame" part="frame"><slot></slot><div class="fallback" part="fallback" hidden></div></div>`;
    this.frame = this.root.querySelector(".frame")!;
    this.fallback = this.root.querySelector(".fallback")!;
    this.root.querySelector("slot")!.addEventListener("slotchange", () => this.bind());
  }

  connectedCallback(): void {
    this.bind();
  }

  disconnectedCallback(): void {
    this.unbind();
  }

  attributeChangedCallback(): void {
    this.render();
  }

  /** Whether the image has loaded. */
  get loaded(): boolean {
    return this.hasAttribute("data-loaded");
  }

  private bind(): void {
    const img = this.querySelector("img");
    if (img === this.img) return this.render();
    this.unbind();
    this.img = img;
    img?.addEventListener("load", this.onLoad);
    img?.addEventListener("error", this.onError);
    this.toggleAttribute("data-loaded", false);
    this.toggleAttribute("data-failed", false);
    // The image may have settled before this element upgraded: a decoded
    // image has loaded, a complete one with a source and no pixels failed.
    if (img?.complete && img.naturalWidth > 0) this.onLoad();
    else if (img?.complete && img.getAttribute("src")) this.onError();
    this.render();
  }

  private unbind(): void {
    this.img?.removeEventListener("load", this.onLoad);
    this.img?.removeEventListener("error", this.onError);
    this.img = null;
  }

  private onLoad = (): void => {
    this.toggleAttribute("data-failed", false);
    this.toggleAttribute("data-loaded", true);
    this.render();
    this.dispatchEvent(new CustomEvent("talos:load", { bubbles: true, composed: true }));
  };

  private onError = (): void => {
    this.toggleAttribute("data-loaded", false);
    this.toggleAttribute("data-failed", true);
    this.render();
    this.dispatchEvent(new CustomEvent("talos:error", { bubbles: true, composed: true }));
  };

  /** The frame's ratio: the attribute, else the img's own width/height, else square. */
  ratio(): number {
    const own = parseRatio(this.getAttribute("ratio"));
    if (own) return own;
    const w = parseFloat(this.img?.getAttribute("width") ?? "");
    const h = parseFloat(this.img?.getAttribute("height") ?? "");
    return w > 0 && h > 0 ? w / h : 1;
  }

  private render(): void {
    this.frame.style.setProperty("--_ratio", String(this.ratio()));
    this.frame.style.setProperty("--_fit", this.getAttribute("fit") === "contain" ? "contain" : "cover");
    const failed = this.hasAttribute("data-failed");
    this.fallback.hidden = !failed;
    this.fallback.textContent = failed ? this.img?.alt || "No image" : "";
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-picture": TalosPicture;
  }
}
