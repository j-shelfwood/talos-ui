/**
 * Anchored placement for floating talos elements (popover, and the menu,
 * combobox and date-picker that follow it): put a fixed-position box next to
 * its trigger and report which side it landed on.
 *
 * Where the engine has CSS anchor positioning, the trigger gets an
 * `anchor-name` and the box a `position-area` plus `position-try-fallbacks`,
 * so the browser re-places on scroll and flips at the viewport edges itself.
 * Otherwise place.ts computes the position from the rects (the caller
 * re-places on scroll and resize). place.ts stays the pure geometry.
 */
import { computePlacement, sideOf, type Placement, type Side } from "./place";

/** CSS position-area per placement, and the fallbacks that flip it. */
const AREA: Record<Placement, [string, string]> = {
  "bottom-start": ["block-end span-inline-end", "flip-block, flip-inline, flip-block flip-inline"],
  "bottom-end": ["block-end span-inline-start", "flip-block, flip-inline, flip-block flip-inline"],
  "top-start": ["block-start span-inline-end", "flip-block, flip-inline, flip-block flip-inline"],
  "top-end": ["block-start span-inline-start", "flip-block, flip-inline, flip-block flip-inline"],
  start: ["inline-start span-block-end", "flip-inline, flip-block, flip-inline flip-block"],
  end: ["inline-end span-block-end", "flip-inline, flip-block, flip-inline flip-block"],
};
/** The margin that holds the gap, on the side facing the trigger. */
const GAP_MARGIN: Record<Placement, string> = {
  "bottom-start": "margin-block-start",
  "bottom-end": "margin-block-start",
  "top-start": "margin-block-end",
  "top-end": "margin-block-end",
  start: "margin-inline-end",
  end: "margin-inline-start",
};

/**
 * Every inline property placeAnchored writes, on the box and on the trigger. The
 * server never renders them, so a Livewire morph carries them over (livewire.ts).
 */
export const PLACED_BOX_PROPS: readonly string[] = ["position-anchor", "position-area", "position-try-fallbacks", ...new Set(Object.values(GAP_MARGIN)), "left", "top"];
export const PLACED_TRIGGER_PROPS: readonly string[] = ["anchor-name"];

/** Whether the engine has the Popover API (`showPopover`), so a floating box can open in the top layer. */
export const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

/** Whether the engine places with CSS anchor positioning. Read once per connect. */
export const supportsAnchor = (): boolean =>
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("anchor-name: --a") &&
  CSS.supports("position-area: block-end");

export interface AnchorOptions {
  placement: Placement;
  /** Distance between trigger and box. */
  gap: number;
  /** Minimum distance between box and viewport edge (place.ts path). */
  margin: number;
  /** Place with CSS anchor positioning (`supportsAnchor()` at connect). */
  css: boolean;
  /** The anchor-name to give the trigger when it has none, e.g. `--<id>`. */
  name: string;
}

/** Place `box` next to `trigger` and return the side it sits on. */
export function placeAnchored(box: HTMLElement, trigger: HTMLElement, o: AnchorOptions): Side {
  if (o.css) {
    // CSS places and flips; JS only reads back the side.
    if (!trigger.style.getPropertyValue("anchor-name")) trigger.style.setProperty("anchor-name", o.name);
    const name = trigger.style.getPropertyValue("anchor-name") || o.name;
    const [area, fallbacks] = AREA[o.placement];
    box.style.setProperty("position-anchor", name);
    box.style.setProperty("position-area", area);
    box.style.setProperty("position-try-fallbacks", fallbacks);
    for (const m of new Set(Object.values(GAP_MARGIN))) box.style.removeProperty(m);
    box.style.setProperty(GAP_MARGIN[o.placement], `${o.gap}px`);
    return sideOf(box.getBoundingClientRect(), trigger.getBoundingClientRect());
  }
  const rtl = typeof getComputedStyle === "function" && getComputedStyle(trigger).direction === "rtl";
  const r = box.getBoundingClientRect();
  const placed = computePlacement({
    anchor: trigger.getBoundingClientRect(),
    width: r.width,
    height: r.height,
    viewport: { width: document.documentElement.clientWidth || innerWidth, height: innerHeight },
    placement: o.placement,
    gap: o.gap,
    margin: o.margin,
    rtl,
  });
  box.style.left = `${Math.round(placed.left)}px`;
  box.style.top = `${Math.round(placed.top)}px`;
  return placed.side;
}

/** Remove the trigger's anchor-name, only while it is still `name` (another box may own it now). */
export function releaseAnchor(trigger: HTMLElement, name: string): void {
  if (name && trigger.style.getPropertyValue("anchor-name") === name) trigger.style.removeProperty("anchor-name");
}

/**
 * Place a fixed `box` at a viewport point (a context menu at the pointer, a
 * caption beside it), flipping to stay on screen, and return its side. Clears
 * any anchor placement the box carried. place.ts does the geometry.
 */
export function placeAtPoint(box: HTMLElement, x: number, y: number, o: { gap: number; margin: number; placement?: Placement }): Side {
  for (const p of PLACED_BOX_PROPS) if (p !== "left" && p !== "top") box.style.removeProperty(p);
  const r = box.getBoundingClientRect();
  const placed = computePlacement({
    anchor: { left: x, right: x, top: y, bottom: y },
    width: r.width,
    height: r.height,
    viewport: { width: document.documentElement.clientWidth || innerWidth, height: innerHeight },
    placement: o.placement ?? "bottom-start",
    gap: o.gap,
    margin: o.margin,
  });
  box.style.left = `${Math.round(placed.left)}px`;
  box.style.top = `${Math.round(placed.top)}px`;
  return placed.side;
}

/**
 * Call `onMove` at most once per frame while any scroller scrolls or the
 * window resizes, so an open floating box can re-place itself. Returns the
 * release, which also drops a pending frame.
 */
export function followViewport(onMove: () => void): () => void {
  let frame = 0;
  const schedule = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      onMove();
    });
  };
  document.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", schedule);
  return () => {
    document.removeEventListener("scroll", schedule, { capture: true });
    window.removeEventListener("resize", schedule);
    if (frame) cancelAnimationFrame(frame);
  };
}
