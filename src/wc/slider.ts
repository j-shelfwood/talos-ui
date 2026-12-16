/**
 * The WAI-ARIA APG slider model, shared by every element that sets a number
 * with keys or a pointer (<talos-range-slider>, <talos-rating>,
 * <talos-arc-picker>, the hue and area of <talos-color-picker>): step
 * snapping, the key table and the aria attributes of a `role="slider"` part.
 */

export interface SliderDomain {
  min: number;
  max: number;
  /** Positive step; values snap to `min + k * step`. */
  step: number;
  /** PageUp/PageDown jump; default ten steps (at least a tenth of the domain). */
  page?: number;
}

/** Decimal places of a step, so `0.1 + 0.2` snaps to `0.3`, not `0.30000000000000004`. */
function decimals(n: number): number {
  const s = String(n);
  const e = s.indexOf("e-");
  if (e !== -1) return Number(s.slice(e + 2));
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : s.length - dot - 1;
}

/** `v` clamped to [min, max] and snapped to the nearest step from `min`. */
export function snap(v: number, d: SliderDomain): number {
  const step = d.step > 0 ? d.step : 1;
  const clamped = Math.min(d.max, Math.max(d.min, v));
  const k = Math.round((clamped - d.min) / step);
  const p = Math.max(decimals(step), decimals(d.min));
  const snapped = Number((d.min + k * step).toFixed(p));
  return snapped > d.max ? Number((snapped - step).toFixed(p)) : snapped;
}

/**
 * The value a key moves `v` to (APG slider): Right/Up one step, Left/Down one
 * back, PageUp/PageDown a page, Home/End the ends. `rtl` mirrors Left/Right.
 * Null for any other key.
 */
export function sliderKey(key: string, v: number, d: SliderDomain, rtl = false): number | null {
  const step = d.step > 0 ? d.step : 1;
  const page = d.page ?? Math.max(step * 10, step * Math.ceil((d.max - d.min) / 10 / step));
  const dir = rtl ? -1 : 1;
  switch (key) {
    case "ArrowRight": return snap(v + step * dir, d);
    case "ArrowLeft": return snap(v - step * dir, d);
    case "ArrowUp": return snap(v + step, d);
    case "ArrowDown": return snap(v - step, d);
    case "PageUp": return snap(v + page, d);
    case "PageDown": return snap(v - page, d);
    case "Home": return d.min;
    case "End": return snap(d.max, d);
    default: return null;
  }
}

/** Whether `el` lays out right-to-left (computed `direction`). */
export function isRtl(el: Element): boolean {
  return typeof getComputedStyle === "function" && getComputedStyle(el).direction === "rtl";
}

/** The aria attributes of a `role="slider"` part; `text` is the announced value. */
export function setSliderA11y(
  part: Element,
  a: { min: number; max: number; now: number; text: string; label?: string | null; disabled?: boolean; orientation?: "horizontal" | "vertical" },
): void {
  part.setAttribute("role", "slider");
  part.setAttribute("aria-valuemin", String(a.min));
  part.setAttribute("aria-valuemax", String(a.max));
  part.setAttribute("aria-valuenow", String(a.now));
  part.setAttribute("aria-valuetext", a.text);
  if (a.label) part.setAttribute("aria-label", a.label);
  else part.removeAttribute("aria-label");
  if (a.orientation) part.setAttribute("aria-orientation", a.orientation);
  if (a.disabled) part.setAttribute("aria-disabled", "true");
  else part.removeAttribute("aria-disabled");
}
