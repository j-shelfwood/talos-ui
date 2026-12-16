/**
 * The frame-loop primitive for animated instruments.
 *
 * A loop runs only while its `step` asks for another frame (returns `true`), so
 * an instrument at rest schedules no requestAnimationFrame at all. A change
 * calls `start()` again; `start()` is idempotent while a frame is pending, so a
 * burst of attribute writes never stacks loops.
 *
 * Attributes (read by easeFactor):
 *   duration  tween time in ms; 0 snaps    (default 320) (range 0..2000 step 50)
 */
export class FrameLoop {
  private id: number | null = null;

  constructor(private readonly step: (now: number) => boolean) {}

  get running(): boolean {
    return this.id !== null;
  }

  start(): void {
    if (this.id === null) this.id = requestAnimationFrame(this.run);
  }

  stop(): void {
    if (this.id !== null) cancelAnimationFrame(this.id);
    this.id = null;
  }

  private run = (now: number): void => {
    this.id = null;
    if (this.step(now)) this.start();
  };
}

/** The per-frame approach factor the eased instruments default to (~320 ms to settle). */
export const DEFAULT_EASE = 0.18;

/**
 * The per-frame approach factor for an element's `duration` (ms): the gap
 * closes to 2% in `duration` at 60 fps. Absent → {@link DEFAULT_EASE};
 * 0 or less → 1 (snap).
 */
export function easeFactor(el: Element): number {
  const d = parseFloat(el.getAttribute("duration") ?? "");
  if (!Number.isFinite(d)) return DEFAULT_EASE;
  if (d <= 0) return 1;
  return Math.min(1, 1 - Math.pow(0.02, 16 / d));
}

/**
 * One exponential-approach step of an eased display value toward its target.
 * Returns the target exactly once the gap is within `snap`, which is how an
 * ease loop knows it has settled (`next === target`).
 */
export function approach(shown: number, target: number, snap = 0.5, k = DEFAULT_EASE): number {
  const diff = target - shown;
  return Math.abs(diff) > snap ? shown + diff * k : target;
}

/**
 * Track whether `el` intersects the viewport. Calls `onChange(visible)` on each
 * transition. Without IntersectionObserver (SSR, old engines) the element is
 * treated as always visible. Returns the disconnect function.
 */
export function watchVisibility(el: Element, onChange: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const io = new IntersectionObserver((entries) => {
    const last = entries[entries.length - 1];
    if (last) onChange(last.isIntersecting);
  });
  io.observe(el);
  return () => io.disconnect();
}
