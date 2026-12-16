/**
 * The cursor tracking the `.ambient-overlay` grid
 * reads. The CSS ships the visual (and reads `--talos-cursor-x/y`), but writing
 * those properties is a runtime concern, so it lives here as an opt-in export
 * rather than being inlined by every consumer.
 *
 *   import { initAmbientCursor } from "@j_shelfwood/talos-ui/ambient";
 *   const dispose = initAmbientCursor();
 *
 * Smooth-lerped (the pointer is followed, not snapped), idempotent (safe to call
 * after every Astro view-transition swap: a second call returns the first
 * call's dispose), and honest about capability: on no-hover/touch devices,
 * under prefers-reduced-motion and under the page switch (motion off, slow
 * device) the crosshair is parked at center with no rAF loop running. A frame
 * is scheduled only while the crosshair is still catching up with the pointer;
 * a settled crosshair costs nothing.
 */
import { mediaMatches, pageMotionOff, watchPageMotion } from "../wc/bands";

export interface AmbientOptions {
  /** Lerp factor per frame, 0..1. Higher = snappier. Default 0.08. */
  lerp?: number;
  /** Element whose custom properties are written. Default <html>. */
  target?: HTMLElement;
}

/** Distance (px) under which the crosshair snaps to the pointer and the loop stops. */
const SETTLE_PX = 0.1;

type AmbientWindow = { __talosAmbientDispose?: () => void };

export function initAmbientCursor(opts: AmbientOptions = {}): () => void {
  if (typeof window === "undefined") return () => {}; // SSR no-op
  const w = window as unknown as AmbientWindow;
  if (w.__talosAmbientDispose) return w.__talosAmbientDispose; // idempotent

  const root = opts.target ?? document.documentElement;
  const lerp = opts.lerp ?? 0.08;

  let targetX = window.innerWidth / 2;
  let targetY = window.innerHeight / 2;
  let smoothX = targetX;
  let smoothY = targetY;
  let raf = 0;

  const write = (x: number, y: number) => {
    root.style.setProperty("--talos-cursor-x", `${x.toFixed(1)}px`);
    root.style.setProperty("--talos-cursor-y", `${y.toFixed(1)}px`);
  };
  const park = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    smoothX = targetX = window.innerWidth / 2;
    smoothY = targetY = window.innerHeight / 2;
    write(smoothX, smoothY);
  };

  const frame = () => {
    raf = 0;
    smoothX += (targetX - smoothX) * lerp;
    smoothY += (targetY - smoothY) * lerp;
    const settled = Math.abs(targetX - smoothX) < SETTLE_PX && Math.abs(targetY - smoothY) < SETTLE_PX;
    if (settled) {
      smoothX = targetX;
      smoothY = targetY;
    }
    write(smoothX, smoothY);
    if (!settled) raf = requestAnimationFrame(frame);
  };

  // Capability-honest: no hover means no pointer to follow; reduced motion or
  // the page switch (motion off, slow device) means no lerp. Read on every move
  // so a change applies at once.
  const still = () => mediaMatches("(hover: none)") || pageMotionOff();

  const onMove = (e: PointerEvent) => {
    if (still()) return;
    targetX = e.clientX;
    targetY = e.clientY;
    if (!raf) raf = requestAnimationFrame(frame);
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  const unwatch = watchPageMotion((off) => {
    if (off) park();
  });
  park();

  const dispose = () => {
    window.removeEventListener("pointermove", onMove);
    unwatch();
    cancelAnimationFrame(raf);
    raf = 0;
    if (w.__talosAmbientDispose === dispose) delete w.__talosAmbientDispose;
  };
  w.__talosAmbientDispose = dispose;
  return dispose;
}
