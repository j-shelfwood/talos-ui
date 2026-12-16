/**
 * @j_shelfwood/talos-ui/speed — the slow-device guard. A cheap probe (device
 * hints, then the median frame interval over a short sample) decides whether
 * the device keeps up; a slow one gets `data-talos-speed="low"` on <html>,
 * which the motion layers already read: `motionOff()` holds every element
 * still, tokens.css stills the shadow roots, talos.css stops light-DOM motion
 * and drops backdrop blur and the pointer crosshair, and the ambient cursor
 * parks.
 *
 *   import { initSpeedGuard } from "@j_shelfwood/talos-ui/speed";
 *   const speed = await initSpeedGuard();   // "low" | "normal"
 *
 * An attribute the page already set (server-side, or a user setting) wins and
 * is not probed. The verdict is kept in sessionStorage, so later pages of the
 * same visit do not probe again. A hidden tab renders no frames and is not
 * probed. Fires `talos:speed` { speed } on <html> once decided.
 */

export type Speed = "low" | "normal";

export interface SpeedOptions {
  /** Sample length in ms. Default 600. */
  sampleMs?: number;
  /** Below this frame rate the device is slow. Default 40. */
  minFps?: number;
}

/** sessionStorage key of the verdict. */
export const SPEED_KEY = "talos-speed";
const ATTR = "data-talos-speed";

interface DeviceHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** Whether the device says it is constrained: data saver, ≤ 2 cores or ≤ 2 GB memory. */
export function constrainedDevice(nav: DeviceHints = typeof navigator === "undefined" ? {} : (navigator as DeviceHints)): boolean {
  if (nav.connection?.saveData) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2) return true;
  return typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;
}

/** Frames per second from the median of rAF intervals (the first two are discarded: load work). */
export function fpsFromIntervals(intervals: number[]): number {
  const steady = intervals.slice(2).filter((d) => d > 0).sort((a, b) => a - b);
  if (!steady.length) return Infinity;
  return 1000 / steady[Math.floor(steady.length / 2)];
}

/** Sample rAF for `ms` and resolve the frame rate. */
export function measureFps(ms: number): Promise<number> {
  return new Promise((resolve) => {
    const intervals: number[] = [];
    let last = 0;
    let raf = 0;
    const frame = (t: number) => {
      if (last) intervals.push(t - last);
      last = t;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    setTimeout(() => {
      cancelAnimationFrame(raf);
      resolve(fpsFromIntervals(intervals));
    }, ms);
  });
}

/** Decide the device speed, set `data-talos-speed` on <html> and resolve it. SSR: "normal". */
export async function initSpeedGuard(opts: SpeedOptions = {}): Promise<Speed> {
  if (typeof document === "undefined") return "normal";
  const root = document.documentElement;
  const preset = root.getAttribute(ATTR);
  if (preset === "low" || preset === "normal") return preset;

  let speed: Speed | null = null;
  try {
    const kept = sessionStorage.getItem(SPEED_KEY);
    if (kept === "low" || kept === "normal") speed = kept;
  } catch {
    /* storage blocked: probe */
  }
  if (!speed && constrainedDevice()) speed = "low";
  if (!speed) {
    if (document.visibilityState === "hidden" || typeof requestAnimationFrame === "undefined") return "normal";
    speed = (await measureFps(opts.sampleMs ?? 600)) < (opts.minFps ?? 40) ? "low" : "normal";
  }
  try {
    sessionStorage.setItem(SPEED_KEY, speed);
  } catch {
    /* not kept: the next page probes again */
  }
  root.setAttribute(ATTR, speed);
  root.dispatchEvent(new CustomEvent("talos:speed", { bubbles: true, composed: true, detail: { speed } }));
  return speed;
}
