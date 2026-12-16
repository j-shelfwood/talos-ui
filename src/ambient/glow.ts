/**
 * Image glow: the page is lit in the dominant colour of a picture (a cover, a
 * hero, a camera frame). The image is sampled on a small canvas, its pixels are
 * binned by hue weighted by saturation, and the strongest bin's mean colour is
 * written as `--talos-glow-hsl`, which the `.ambient-glow` layer (talos.css)
 * paints as a soft wash from the top of the viewport.
 *
 *   <div class="ambient-glow" aria-hidden="true"></div>
 *   import { glowFromImage } from "@j_shelfwood/talos-ui/ambient";
 *   await glowFromImage(document.querySelector("img.cover"));
 *
 * A cross-origin image without CORS taints the canvas: the read fails, nothing
 * is written and the call resolves `null`. A grey image glows grey.
 */

export interface GlowOptions {
  /** Element whose `--talos-glow-hsl` is written. Default <html>. */
  target?: HTMLElement;
  /** Edge of the square the image is sampled at, in px. Default 24. */
  sample?: number;
}

type Hsl = [h: number, s: number, l: number];

const BINS = 12;
/** Pixels darker, lighter or more transparent than this carry no colour. */
const MIN_L = 0.08;
const MAX_L = 0.95;
const MIN_ALPHA = 0.5;

function toHsl(r: number, g: number, b: number): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/**
 * The dominant colour of RGBA pixel data as an `H S% L%` channel triple:
 * the mean of the heaviest hue bin, each pixel weighted by its saturation.
 * Near-black, near-white and transparent pixels are skipped; an image with no
 * saturated pixel returns its mean grey. `null` when no pixel counts.
 */
export function dominantColour(data: ArrayLike<number>): string | null {
  const weight = new Array<number>(BINS).fill(0);
  const sum = Array.from({ length: BINS }, () => [0, 0, 0]);
  let grey = 0;
  let greyN = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] / 255 < MIN_ALPHA) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const [h, s, l] = toHsl(r, g, b);
    if (l < MIN_L || l > MAX_L) continue;
    grey += l;
    greyN++;
    if (s < 0.15) continue;
    const bin = Math.floor(h / (360 / BINS)) % BINS;
    weight[bin] += s;
    sum[bin][0] += r * s;
    sum[bin][1] += g * s;
    sum[bin][2] += b * s;
  }
  const best = weight.indexOf(Math.max(...weight));
  const fmt = ([h, s, l]: Hsl) => `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
  if (weight[best] > 0) {
    const w = weight[best];
    return fmt(toHsl(sum[best][0] / w, sum[best][1] / w, sum[best][2] / w));
  }
  return greyN ? fmt([0, 0, grey / greyN]) : null;
}

/** Sample `img` and write its dominant colour as `--talos-glow-hsl`. Resolves the channels, or null. */
export async function glowFromImage(img: HTMLImageElement, opts: GlowOptions = {}): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const size = opts.sample ?? 24;
  try {
    if (!img.complete || !img.naturalWidth) await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const channels = dominantColour(ctx.getImageData(0, 0, size, size).data);
    if (channels) (opts.target ?? document.documentElement).style.setProperty("--talos-glow-hsl", channels);
    return channels;
  } catch {
    return null;
  }
}
