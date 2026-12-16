/**
 * <talos-cursor-caption> — a caption that follows the pointer and says what a
 * press will do here ("Open run", "Drag to pan"). The text comes from the
 * nearest [data-caption] under the pointer, else the element's `caption`; with
 * neither the caption hides. Keyboard focus that lands visibly (:focus-visible)
 * on a [data-caption] element shows the same caption at that element.
 *
 *   <talos-cursor-caption caption="Drag to pan">
 *     <div class="talos-graph__stage">
 *       <a href="/runs/42" data-caption="Open run 42">…</a>
 *       <button data-caption="Retry the failed step">…</button>
 *     </div>
 *   </talos-cursor-caption>
 *
 * The caption repeats what the target already says: it is aria-hidden, so the
 * target's own label must carry the meaning for assistive tech. Touch input
 * shows nothing (there is no hover to follow). The box is a fixed
 * `.talos-cursor-caption__box` (a top-layer popover where supported) placed by
 * anchor.ts beside the point, flipping at the viewport edges.
 *
 * Attributes:
 *   caption   the text for the whole region when no [data-caption] is nearer
 *   offset    px between the pointer and the caption (default 14) (range 0..48 step 2)
 *
 * Host: data-showing while the caption is visible.
 */
import { num } from "./bands";
import { placeAtPoint } from "./anchor";
import { elementBase } from "./base";

const DEFAULT_OFFSET = 14;
const MARGIN = 8;
const BOX = "talos-cursor-caption__box";

const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

export class TalosCursorCaption extends elementBase() {
  static get observedAttributes() {
    return ["caption", "offset"];
  }

  private box: HTMLElement | null = null;
  private frame = 0;
  private point = { x: 0, y: 0 };

  connectedCallback(): void {
    this.addEventListener("pointermove", this.onMove);
    this.addEventListener("pointerleave", this.onLeave);
    this.addEventListener("focusin", this.onFocusIn);
    this.addEventListener("focusout", this.onLeave);
  }

  disconnectedCallback(): void {
    this.removeEventListener("pointermove", this.onMove);
    this.removeEventListener("pointerleave", this.onLeave);
    this.removeEventListener("focusin", this.onFocusIn);
    this.removeEventListener("focusout", this.onLeave);
    this.hide();
  }

  /** A changed caption or offset applies from the next pointer move. */
  attributeChangedCallback(): void {
    this.hide();
  }

  /** The caption for a node: its nearest [data-caption] inside this element, else `caption`. */
  captionFor(node: EventTarget | null): string {
    const el = node instanceof Element ? node.closest("[data-caption]") : null;
    const own = el && this.contains(el) ? el.getAttribute("data-caption") : null;
    return (own ?? this.getAttribute("caption") ?? "").trim();
  }

  private onMove = (e: PointerEvent): void => {
    if (e.pointerType === "touch") return this.hide();
    const text = this.captionFor(e.target);
    if (!text) return this.hide();
    this.point = { x: e.clientX, y: e.clientY };
    this.show(text);
  };

  private onLeave = (): void => this.hide();

  private onFocusIn = (e: FocusEvent): void => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || !el.matches(":focus-visible") || !el.closest("[data-caption]")) return;
    const r = el.getBoundingClientRect();
    this.point = { x: r.left, y: r.bottom };
    this.show(this.captionFor(el));
  };

  private ensureBox(): HTMLElement {
    if (!this.box || this.box.parentNode !== this) {
      this.box = document.createElement("span");
      this.box.className = BOX;
      this.box.setAttribute("aria-hidden", "true");
      if (supportsPopover()) this.box.setAttribute("popover", "manual");
      this.append(this.box);
    }
    return this.box;
  }

  private show(text: string): void {
    const box = this.ensureBox();
    if (box.textContent !== text) box.textContent = text;
    if (!this.hasAttribute("data-showing")) {
      this.setAttribute("data-showing", "");
      if (box.hasAttribute("popover")) {
        try {
          box.showPopover();
        } catch {
          /* not in a document that can show it: data-showing still shows it */
        }
      }
      this.place();
      return;
    }
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.place();
      });
    }
  }

  private place(): void {
    if (!this.box || !this.hasAttribute("data-showing")) return;
    const offset = Math.max(0, num(this, "offset", DEFAULT_OFFSET));
    this.box.setAttribute("data-side", placeAtPoint(this.box, this.point.x, this.point.y, { gap: offset, margin: MARGIN }));
  }

  private hide(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.hasAttribute("data-showing")) return;
    this.removeAttribute("data-showing");
    const box = this.box;
    if (box?.hasAttribute("popover")) {
      try {
        box.hidePopover();
      } catch {
        /* already hidden */
      }
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-cursor-caption": TalosCursorCaption;
  }
}
