/**
 * @j_shelfwood/talos-ui/gestures — swipe, pinch and long-press on any element,
 * from Pointer Events only (mouse, pen and touch alike; no touch events). Each
 * recognised gesture is a composed, bubbling CustomEvent on the element:
 *
 *   talos:swipe      { direction: "left"|"right"|"up"|"down", dx, dy, velocity }  (px, px/ms)
 *   talos:pinch      { scale, phase: "start"|"move"|"end", x, y }                  (two pointers; scale vs the start spread, x,y = midpoint)
 *   talos:longpress  { x, y }                                                       (held still for `longPressMs`)
 *
 *   import { gestures } from "@j_shelfwood/talos-ui/gestures";
 *   const dispose = gestures(carousel, { touchAction: "pan-y" });
 *   carousel.addEventListener("talos:swipe", (e) => e.detail.direction === "left" && next());
 *
 * The element's `touch-action` is set (default "none") so the browser does not
 * claim the touch for scrolling or zoom; pass "pan-y" to keep vertical page
 * scroll on a horizontal swiper. A long-press suppresses the swipe and the
 * click that would follow it.
 */

export type SwipeDirection = "left" | "right" | "up" | "down";

export interface GestureOptions {
  /** Minimum travel for a swipe, px. Default 40. */
  swipeDistance?: number;
  /** Maximum duration of a swipe, ms. Default 600. */
  swipeMs?: number;
  /** Hold time of a long-press, ms. Default 500. */
  longPressMs?: number;
  /** Movement that cancels a long-press, px. Default 10. */
  slop?: number;
  /** The `touch-action` written on the element. Default "none". */
  touchAction?: string;
}

interface Track {
  x0: number;
  y0: number;
  x: number;
  y: number;
  t0: number;
}

const fire = (el: Element, type: string, detail: unknown) =>
  el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));

/** Recognise gestures on `el`. Returns the dispose (restores `touch-action`). SSR no-op. */
export function gestures(el: HTMLElement, opts: GestureOptions = {}): () => void {
  if (typeof window === "undefined") return () => {};
  const swipeDistance = opts.swipeDistance ?? 40;
  const swipeMs = opts.swipeMs ?? 600;
  const longPressMs = opts.longPressMs ?? 500;
  const slop = opts.slop ?? 10;

  const pointers = new Map<number, Track>();
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  let pressed = false;
  let pinchStart = 0;
  let pinching = false;
  /** Set while a gesture had two pointers down, until the last one lifts: no swipe then. */
  let multi = false;
  let mid = { x: 0, y: 0 };
  let scale = 1;

  const spread = () => {
    const [a, b] = [...pointers.values()];
    mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return { d: Math.hypot(b.x - a.x, b.y - a.y), ...mid };
  };
  /**
   * Capture a pointer only once it is a gesture (a drag past the slop, or a
   * pinch): capturing on pointerdown would retarget the click, so a button
   * inside the element would never receive it.
   */
  const capture = (id: number) => {
    try {
      if (!el.hasPointerCapture?.(id)) el.setPointerCapture?.(id);
    } catch {
      /* synthetic or already released pointer */
    }
  };
  const cancelPress = () => {
    clearTimeout(pressTimer);
    pressTimer = undefined;
  };
  const endPinch = () => {
    if (!pinching) return;
    pinching = false;
    fire(el, "talos:pinch", { scale, phase: "end", ...mid });
  };

  const down = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: e.timeStamp });
    if (pointers.size === 1) {
      pressed = false;
      pressTimer = setTimeout(() => {
        pressTimer = undefined;
        pressed = true;
        fire(el, "talos:longpress", { x: e.clientX, y: e.clientY });
      }, longPressMs);
    } else {
      cancelPress();
      multi = true;
      if (pointers.size === 2) {
        for (const id of pointers.keys()) capture(id);
        const s = spread();
        pinchStart = s.d || 1;
        pinching = true;
        scale = 1;
        fire(el, "talos:pinch", { scale: 1, phase: "start", x: s.x, y: s.y });
      }
    }
  };

  const move = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > slop) {
      cancelPress();
      capture(e.pointerId);
    }
    if (pinching && pointers.size === 2) {
      const s = spread();
      scale = s.d / pinchStart;
      fire(el, "talos:pinch", { scale, phase: "move", x: s.x, y: s.y });
    }
  };

  const up = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (e.type === "pointerup") {
      p.x = e.clientX;
      p.y = e.clientY;
    }
    pointers.delete(e.pointerId);
    cancelPress();
    if (multi) {
      if (pointers.size < 2) endPinch();
      if (pointers.size === 0) multi = false;
      return;
    }
    if (pressed || e.type === "pointercancel") return;
    const dx = p.x - p.x0;
    const dy = p.y - p.y0;
    const dt = Math.max(1, e.timeStamp - p.t0);
    const dist = Math.hypot(dx, dy);
    if (dist < swipeDistance || dt > swipeMs) return;
    const direction: SwipeDirection = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
    fire(el, "talos:swipe", { direction, dx, dy, velocity: dist / dt });
  };

  const click = (e: MouseEvent) => {
    if (!pressed) return;
    pressed = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const prevTouchAction = el.style.touchAction;
  el.style.touchAction = opts.touchAction ?? "none";
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("click", click, true);

  return () => {
    cancelPress();
    el.style.touchAction = prevTouchAction;
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("click", click, true);
  };
}
