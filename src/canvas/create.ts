// createCanvas: the Canvas (canvas.ts) behind a small handle. A click on a node selects it (lighting its edges and
// neighbours) and calls `onSelect`; a click on the empty plane clears the selection. `viewport` is the starting view;
// without one the scene is fitted once the pane has a size.
import { Canvas, type CanvasNode, type CanvasOptions, type CanvasScene, type Viewport } from "./canvas";

export type CreateCanvasOptions<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode, L extends string = string> = CanvasOptions<N, C, L> & {
  scene: CanvasScene<N, C>;
  viewport?: Viewport;
  onSelect?: (id: string | null) => void;
  onViewportChange?: (v: Viewport, level: L) => void;
  onLane?: (key: string) => void;
  onHover?: (id: string | null, e: PointerEvent) => void;
};
export type CanvasHandle<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode, L extends string = string> = {
  update(scene: CanvasScene<N, C>): void;
  setViewport(v: Viewport, duration?: number): void;
  /* fit everything, or the given node ids */
  fit(ids?: string[]): void;
  select(id: string | null): void;
  viewport(): Viewport;
  destroy(): void;
  /* the underlying instance, for fitNodes, centreX and on() */
  canvas: Canvas<N, C, L>;
};

export function createCanvas<N extends CanvasNode = CanvasNode, C extends CanvasNode = CanvasNode, L extends string = string>(
  el: HTMLElement, options: CreateCanvasOptions<N, C, L>,
): CanvasHandle<N, C, L> {
  const { scene, viewport, onSelect, onViewportChange, onLane, onHover, ...rest } = options;
  const c = new Canvas<N, C, L>(el, rest);
  c.on("select", (id) => { c.select(id); onSelect?.(id); });
  if (onViewportChange) c.on("viewport", onViewportChange);
  if (onLane) c.on("lane", onLane);
  if (onHover) c.on("hover", onHover);
  c.setScene(scene);
  // without a starting viewport, fit once the pane has a size (now, or on its first layout)
  let pending: ResizeObserver | null = null;
  const fitWhenSized = () => { if (!c.size().width || !c.size().height) return false; c.fit(null, 0); return true; };
  if (viewport) c.setViewport(viewport);
  else if (!fitWhenSized() && typeof ResizeObserver !== "undefined") {
    pending = new ResizeObserver(() => { if (fitWhenSized()) { pending?.disconnect(); pending = null; } });
    pending.observe(el);
  }
  let alive = true;
  return {
    update: (s) => c.setScene(s),
    setViewport: (v, duration = 0) => c.setViewport(v, duration),
    fit: (ids) => (ids?.length ? c.fitNodes(ids) : c.fit()),
    select: (id) => c.select(id),
    viewport: () => c.viewport(),
    destroy: () => { if (alive) { alive = false; pending?.disconnect(); pending = null; c.destroy(); } },
    canvas: c,
  };
}
