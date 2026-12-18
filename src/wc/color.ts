/**
 * The colour model behind `<talos-color-picker>`: `#rrggbb` hex and HSV
 * (hue 0..360, saturation and value 0..1) and the conversions between them.
 * Pure functions, no DOM.
 */
import { hexToRgb } from "../theme";

export interface Hsv { h: number; s: number; v: number }

/** sRGB channels (0..1) as lowercase `#rrggbb`. */
function channelsToHex(channels: number[]): string {
  return "#" + channels.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

/** `#rgb` / `#rrggbb` (with or without `#`) as lowercase `#rrggbb`; null otherwise. */
export function normalizeHex(raw: string | null | undefined): string | null {
  try {
    return channelsToHex(hexToRgb(raw ?? ""));
  } catch {
    return null;
  }
}

/** HSV (h 0..360, s and v 0..1) as `#rrggbb`. */
export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return channelsToHex([f(5), f(3), f(1)]);
}

/** `#rrggbb` as HSV; `hue` is kept when the colour has none (a grey). */
export function hexToHsv(hex: string, hue = 0): Hsv {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = hue;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}
