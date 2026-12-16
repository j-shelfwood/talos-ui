/**
 * Dominant colours of an image: median cut over RGBA pixel data. Pure, so it
 * runs on any ImageData (a canvas sample in the browser, a synthetic buffer in
 * a test). <talos-palette> is its element.
 */

export interface PaletteColor {
  hex: string;
  rgb: [number, number, number];
  /** Fraction of the sampled pixels this colour stands for, 0..1. */
  share: number;
}

/** Most colours a palette returns. */
export const MAX_COLORS = 16;
/** Pixels at or below this alpha are skipped (transparent areas carry no colour). */
const MIN_ALPHA = 128;

type Px = [number, number, number];

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");
export const toHex = ([r, g, b]: Px): string => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** Relative luminance (WCAG) of an sRGB colour, 0..1. */
export function luminance([r, g, b]: Px): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** The channel (0 r, 1 g, 2 b) with the widest spread in a box, and that spread. */
function widest(box: Px[]): [number, number] {
  let best = 0;
  let range = -1;
  for (let c = 0; c < 3; c++) {
    let lo = 255;
    let hi = 0;
    for (const p of box) {
      if (p[c] < lo) lo = p[c];
      if (p[c] > hi) hi = p[c];
    }
    if (hi - lo > range) {
      range = hi - lo;
      best = c;
    }
  }
  return [best, range];
}

/**
 * Split a box sorted on channel `c` where a change of value scores highest:
 * the jump in value times the smaller side. Near the median for a smooth
 * gradient, at the gap between two clusters when there is one, and never
 * through a run of one value (a flat area stays one colour). The box has a
 * spread on `c`, so such a change exists.
 */
function splitAtValue(box: Px[], c: number): [Px[], Px[]] {
  let at = 1;
  let best = -1;
  for (let k = 1; k < box.length; k++) {
    const jump = box[k][c] - box[k - 1][c];
    if (jump === 0) continue;
    const score = jump * Math.min(k, box.length - k);
    if (score > best) {
      best = score;
      at = k;
    }
  }
  return [box.slice(0, at), box.slice(at)];
}

/**
 * Up to `count` dominant colours of RGBA `data`, largest share first. Boxes of
 * pixels are split on their widest channel (splitAtValue) until there are
 * `count` boxes or none can split; each box's mean is one colour. Fully
 * transparent data returns [].
 */
export function extractPalette(data: ArrayLike<number>, count = 5): PaletteColor[] {
  const want = Math.max(1, Math.min(MAX_COLORS, Math.trunc(count)));
  const px: Px[] = [];
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] > MIN_ALPHA) px.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!px.length) return [];
  const boxes: Px[][] = [px];
  while (boxes.length < want) {
    // Split the box with the most pixels × spread: big, varied areas first.
    let pick = -1;
    let score = 0;
    boxes.forEach((b, i) => {
      const [, range] = widest(b);
      const s = range * b.length;
      if (b.length > 1 && range > 0 && s > score) {
        score = s;
        pick = i;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const [c] = widest(box);
    box.sort((a, b) => a[c] - b[c]);
    boxes.splice(pick, 1, ...splitAtValue(box, c));
  }
  const total = px.length;
  const colors = boxes.map((b): PaletteColor => {
    const sum = b.reduce<Px>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]);
    const rgb: Px = [Math.round(sum[0] / b.length), Math.round(sum[1] / b.length), Math.round(sum[2] / b.length)];
    return { hex: toHex(rgb), rgb, share: b.length / total };
  });
  // Boxes that average to the same colour are one colour.
  const merged = new Map<string, PaletteColor>();
  for (const c of colors) {
    const prev = merged.get(c.hex);
    if (prev) prev.share += c.share;
    else merged.set(c.hex, { ...c });
  }
  return [...merged.values()].sort((a, b) => b.share - a.share);
}
