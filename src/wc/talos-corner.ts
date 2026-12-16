import type { Segment } from "./PanelShapeBuilder";
import { num } from "./bands";
import { elementBase } from "./base";

/**
 * <talos-corner edge="top-left" radius="16">
 * Declarative chamfer decorator. Pure data carrier — renders nothing itself;
 * its parent <talos-panel> reads toSegment() to build the outline.
 *
 * Attributes:
 *   edge    {"top-left" | "top-right" | "bottom-right" | "bottom-left"} the corner
 *           cut; any other value draws no corner
 *   radius  chamfer size in px; 0 or less draws none
 *           (default 16) (range 0..64 step 2)
 */
export class TalosCorner extends elementBase() {
  static get observedAttributes() {
    return ["edge", "radius"];
  }

  attributeChangedCallback(): void {
    this.closest("talos-panel")?.dispatchEvent(
      new CustomEvent("talos:decorator-changed", { bubbles: true, composed: true }),
    );
  }

  toSegment(): Segment | null {
    const edge = this.getAttribute("edge") ?? "";
    const valid = ["top-left", "top-right", "bottom-right", "bottom-left"];
    if (!valid.includes(edge)) return null;
    const radius = num(this, "radius", 16);
    if (radius <= 0) return null;
    return { type: "corner", edge, radius };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-corner": TalosCorner;
  }
}
