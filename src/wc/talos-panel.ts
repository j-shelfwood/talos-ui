import { renamedAttr } from "./attrs";
import { PanelShapeBuilder, type Segment } from "./PanelShapeBuilder";
import { num, motionOff } from "./bands";
import { FrameLoop } from "./loop";
import { elementBase } from "./base";

/** Decorators whose definition reshapes the outline once they upgrade. */
const DECORATOR_TAGS = ["talos-corner", "talos-notch"] as const;

/**
 * <talos-panel> — chamfered/notched panel rendered as an SVG outline, with
 * slotted content on top. Monochrome: hairline white-on-black border, dark
 * fill. No glow, no neon. Shape composes from child <talos-corner> /
 * <talos-notch> decorators.
 *
 * Attributes:
 *   panel-width / panel-height : viewBox dimensions (default 400 / 200) (range 40..1200 step 10)
 *   fill        : panel fill color   (default var(--talos-hud-fill))
 *   edge        : border color       (default var(--talos-hud-edge))
 *   stroke-width: border width px     (default 1) (range 0..6 step 0.5)
 *   animate     : if present, stroke-draws the outline once: on first render,
 *                 or when the attribute is added later
 *   duration    : stroke-draw ms (default 800); `animation-duration` is the
 *                 deprecated alias (warns once)
 *   static      : no stroke-draw (the outline is drawn at once)
 *
 * The default (no decorators) is a plain rectangle, matching .glass-panel
 * geometry intent. Add decorators to cut corners or notch edges.
 */
export class TalosPanel extends elementBase() {
  static get observedAttributes() {
    return ["panel-width", "panel-height", "fill", "edge", "stroke-width", "animate", "static", "duration", "animation-duration"];
  }

  private root: ShadowRoot;
  private svg!: SVGSVGElement;
  private path!: SVGPathElement;
  private content!: HTMLDivElement;
  private observer?: MutationObserver;
  private frame = 0;
  private animatedOnce = false;
  /** Bumped on every connect and disconnect; async work from an older one is dropped. */
  private generation = 0;
  private drawStart: number | null = null;
  private drawLength = 0;
  private readonly drawLoop = new FrameLoop((t) => this.drawStep(t));
  private readonly onDecoratorChanged = (): void => this.scheduleRender();

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: inline-block;
          position: relative;
          box-sizing: border-box;
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_edge: var(--talos-hud-edge, hsl(0 0% 100% / 0.28));
          --_stroke: 1;
        }
        svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          overflow: visible;
          pointer-events: none;
        }
        .outline {
          fill: var(--_fill);
          stroke: var(--_edge);
          stroke-width: var(--_stroke);
          stroke-linejoin: miter;
          vector-effect: non-scaling-stroke;
        }
        ::slotted(*) { position: relative; }
        .content {
          position: relative;
          z-index: 1;
          /* Base padding; each side is grown by the rendered depth of a notch
             cut into that edge so slotted content never collides with the
             border (set per-edge in render()). Consumers can raise the floor
             via --talos-panel-pad. */
          --_pad: var(--talos-panel-pad, 1rem);
          padding: var(--_pad);
        }
      </style>
      <svg part="svg" preserveAspectRatio="none">
        <path class="outline" part="outline" d=""></path>
      </svg>
      <div class="content"><slot></slot></div>
    `;
    this.svg = this.root.querySelector("svg")!;
    this.path = this.root.querySelector(".outline")!;
    this.content = this.root.querySelector(".content")!;
  }

  connectedCallback(): void {
    const generation = ++this.generation;
    this.observer = new MutationObserver(() => this.scheduleRender());
    this.observer.observe(this, { childList: true, subtree: true });
    this.addEventListener("talos:decorator-changed", this.onDecoratorChanged);
    this.render();
    // Decorators defined later (the per-component entries, or a lazy import)
    // upgrade in place and gain toSegment(); redraw when that happens.
    for (const tag of DECORATOR_TAGS) {
      if (customElements.get(tag)) continue;
      customElements.whenDefined(tag).then(() => {
        if (generation === this.generation) this.scheduleRender();
      });
    }
  }

  disconnectedCallback(): void {
    this.generation++;
    this.observer?.disconnect();
    this.observer = undefined;
    this.removeEventListener("talos:decorator-changed", this.onDecoratorChanged);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.drawLoop.running) {
      // An interrupted entrance draw would leave the outline half-drawn.
      this.drawLoop.stop();
      this.path.style.strokeDashoffset = "0";
    }
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.scheduleRender();
  }

  /** Coalesce bursts of mutations into one render per frame. */
  private scheduleRender(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private render(): void {
    const width = num(this, "panel-width", 400);
    const height = num(this, "panel-height", 200);
    const strokeWidth = num(this, "stroke-width", 1);

    const fill = this.getAttribute("fill");
    const edge = this.getAttribute("edge");
    if (fill) this.style.setProperty("--_fill", fill);
    if (edge) this.style.setProperty("--_edge", edge);
    this.style.setProperty("--_stroke", String(strokeWidth));

    // The SVG outline is absolutely positioned, so it contributes no intrinsic
    // height. Reserve space from the panel's aspect ratio (and a min-height
    // floor) so a bare panel renders its chrome even when slotted content is
    // short — consumers can still override width/height via CSS.
    this.style.setProperty("aspect-ratio", `${width} / ${height}`);
    if (!this.style.minHeight) {
      this.style.minHeight = `${Math.min(height, 160)}px`;
    }

    const segments: Segment[] = [];
    for (const el of Array.from(this.children)) {
      const seg = (el as { toSegment?: () => Segment | null }).toSegment?.();
      if (seg) segments.push(seg);
    }

    const d = new PanelShapeBuilder({ width, height }).buildPath(segments);
    this.path.setAttribute("d", d);
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    this.reserveNotchPadding(segments, width, height);

    // The stroke-draw is an entrance flourish; the outline is the same shape
    // either way, so under prefers-reduced-motion we mark it done and skip the
    // animation entirely (no offset trickery to unwind) — honesty clause.
    if (this.hasAttribute("animate") && !this.animatedOnce && !motionOff(this)) {
      this.animatedOnce = true;
      this.draw();
    }
  }

  /**
   * Grow content padding on any edge that carries a notch, so slotted content
   * clears the cut instead of colliding with the plunged border.
   *
   * The notch `depth` is in viewBox units; the SVG fills the host with
   * `preserveAspectRatio="none"`, so depth scales per-axis to rendered px:
   * top/bottom notches live on the height axis, left/right on the width axis.
   * Each side resets to the base `--_pad` first, then takes max(base, depth)
   * so removing a notch restores the base and a shallow notch never shrinks it.
   */
  private reserveNotchPadding(
    segments: Segment[],
    vbWidth: number,
    vbHeight: number,
  ): void {
    const rect = this.getBoundingClientRect();
    const sx = vbWidth > 0 ? rect.width / vbWidth : 1;
    const sy = vbHeight > 0 ? rect.height / vbHeight : 1;

    const sides = ["Top", "Right", "Bottom", "Left"] as const;
    for (const side of sides) this.content.style[`padding${side}`] = "";

    for (const seg of segments) {
      if (seg.type !== "notch") continue;
      const depth = seg.depth ?? 0;
      if (depth <= 0) continue;
      const horizontal = seg.edge === "left" || seg.edge === "right";
      const px = depth * (horizontal ? sx : sy);
      const side =
        seg.edge === "top"
          ? "Top"
          : seg.edge === "right"
            ? "Right"
            : seg.edge === "bottom"
              ? "Bottom"
              : "Left";
      // base + cut so content always sits a full base-pad clear of the notch
      // floor, not merely tangent to it.
      this.content.style[`padding${side}`] = `calc(var(--_pad) + ${px}px)`;
    }
  }


  private draw(): void {
    this.drawLength = this.path.getTotalLength();
    this.path.style.strokeDasharray = String(this.drawLength);
    this.path.style.strokeDashoffset = String(this.drawLength);
    this.drawStart = null;
    this.drawLoop.start();
  }

  /** One stroke-draw frame, timed from the first frame's timestamp. */
  private drawStep(t: number): boolean {
    this.drawStart ??= t;
    const raw = parseFloat(renamedAttr(this, "duration", "animation-duration") ?? "");
    const duration = Number.isFinite(raw) ? raw : 800;
    const p = duration > 0 ? Math.min((t - this.drawStart) / duration, 1) : 1;
    if (p < 1) {
      this.path.style.strokeDashoffset = String(this.drawLength * (1 - p));
      return true;
    }
    this.path.style.strokeDashoffset = "0";
    return false;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-panel": TalosPanel;
  }
}
