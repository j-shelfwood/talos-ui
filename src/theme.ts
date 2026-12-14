/**
 * Brand theming helpers for `[data-talos-brand]` (tokens.css). An app or a
 * server-side plugin turns its brand hex into the two values the CSS needs:
 * the `--talos-brand-hsl` channel triple and the `data-talos-brand-ink`
 * attribute. CSS cannot compute a contrast ratio, so the ink is chosen here.
 * Pure functions, no DOM: safe in SSR and build scripts.
 */

export type BrandInk = "dark" | "light";
type Rgb = [number, number, number];

/** The ink colours tokens.css paints on a brand fill, as sRGB 0..1. Dark ink is
 *  `--talos-brand-ink-hsl: 0 0% 2%`; light ink is white. */
export const BRAND_INK: Record<BrandInk, Rgb> = {
  dark: [0.02, 0.02, 0.02],
  light: [1, 1, 1],
};

/** `#rgb` or `#rrggbb` as sRGB 0..1; throws on anything else. */
export function hexToRgb(hex: string): Rgb {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) throw new Error(`not a hex colour: ${hex}`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** WCAG 2 relative luminance of an sRGB colour. */
export const luminance = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** WCAG 2 contrast ratio between two sRGB colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The ink for text on a brand fill: whichever of dark (2% grey) and light
 * (white) ink has the higher WCAG contrast against the brand, dark on a tie.
 * The winner clears 4.5:1 on every possible brand colour: the worst case, a
 * brand of luminance 0.183, reads 4.51:1 with either ink. A dark ink above
 * 2.3% lightness would break that floor.
 */
export function brandInk(hex: string): BrandInk {
  const rgb = hexToRgb(hex);
  return contrast(BRAND_INK.light, rgb) > contrast(BRAND_INK.dark, rgb) ? "light" : "dark";
}

/** A hex colour as the `H S% L%` triple `--talos-brand-hsl` takes (one decimal). */
export function brandChannels(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const one = (n: number) => +n.toFixed(1);
  return `${one(h * 60)} ${one(s * 100)}% ${one(l * 100)}%`;
}
