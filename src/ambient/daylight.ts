/**
 * Daylight: the ambient grid takes the colour of the local hour. Night reads
 * cool blue, dawn and dusk warm, noon the neutral default, so a dashboard left
 * open shows the time of day in its periphery. Writes `--talos-ambient-hsl`
 * (the channel `.ambient-overlay` draws its grid and crosshair from) on the
 * root, then wakes once at the next quarter hour to write the next colour: one
 * deferred timer for one subject, never a sweep.
 *
 *   import { initDaylight } from "@j_shelfwood/talos-ui/ambient";
 *   const dispose = initDaylight();
 *
 * Under the light scheme (`data-talos-scheme="light"` on the root) the
 * lightness is mirrored, so noon lands on the light scheme's black ambient and
 * night on a deep blue that reads on white.
 */

export interface DaylightOptions {
  /** Element whose `--talos-ambient-hsl` is written. Default <html>. */
  target?: HTMLElement;
  /** The clock. Default `() => new Date()`. */
  now?: () => Date;
}

/** Hour of day → hue, saturation %, lightness % (dark scheme). Interpolated between stops. */
const STOPS: ReadonlyArray<readonly [hour: number, h: number, s: number, l: number]> = [
  [0, 225, 45, 62],
  [5, 245, 35, 66],
  [7, 28, 70, 64],
  [10, 45, 25, 86],
  [13, 0, 0, 100],
  [16, 40, 30, 86],
  [19, 15, 70, 62],
  [21, 235, 40, 62],
  [24, 225, 45, 62],
];

const QUARTER_MS = 15 * 60 * 1000;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hue interpolation along the shorter arc; a grey end (s = 0) takes the other end's hue. */
const mixHue = (a: number, sa: number, b: number, sb: number, t: number) => {
  if (sa === 0) return b;
  if (sb === 0) return a;
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
};

/**
 * The `H S% L%` ambient channel for a time of day (fractional hours, 0..24).
 * `scheme: "light"` mirrors the lightness for a light ground.
 */
export function daylightChannels(hours: number, scheme: "dark" | "light" = "dark"): string {
  const t24 = ((hours % 24) + 24) % 24;
  const i = STOPS.findIndex(([h], k) => k < STOPS.length - 1 && t24 >= h && t24 < STOPS[k + 1][0]);
  const [h0, hue0, s0, l0] = STOPS[i];
  const [h1, hue1, s1, l1] = STOPS[i + 1];
  const t = (t24 - h0) / (h1 - h0);
  const hue = mixHue(hue0, s0, hue1, s1, t);
  const sat = mix(s0, s1, t);
  const light = mix(l0, l1, t);
  const r = (n: number) => Math.round(n);
  return `${r(sat) === 0 ? 0 : r(hue) % 360} ${r(sat)}% ${r(scheme === "light" ? 100 - light : light)}%`;
}

/** Start writing the daylight ambient colour. Returns the dispose. SSR no-op. */
export function initDaylight(opts: DaylightOptions = {}): () => void {
  if (typeof document === "undefined") return () => {};
  const root = document.documentElement;
  const target = opts.target ?? root;
  const now = opts.now ?? (() => new Date());
  let timer: ReturnType<typeof setTimeout> | undefined;

  const write = () => {
    const d = now();
    const hours = d.getHours() + d.getMinutes() / 60;
    const scheme = root.getAttribute("data-talos-scheme") === "light" ? "light" : "dark";
    target.style.setProperty("--talos-ambient-hsl", daylightChannels(hours, scheme));
  };
  const schedule = () => {
    const ms = QUARTER_MS - (now().getTime() % QUARTER_MS);
    timer = setTimeout(() => {
      write();
      schedule();
    }, ms);
  };

  const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(write);
  mo?.observe(root, { attributes: true, attributeFilter: ["data-talos-scheme"] });
  write();
  schedule();

  return () => {
    clearTimeout(timer);
    mo?.disconnect();
    target.style.removeProperty("--talos-ambient-hsl");
  };
}
