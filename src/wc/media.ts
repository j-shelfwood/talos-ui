/**
 * What the media elements share (picture, before-after, picture-viewer,
 * gallery, carousel, preview-rail, crop): the aspect-ratio parser, the
 * chamfered frame, the hatched placeholder and the HUD button of their chrome.
 * Each is a CSS string or a pure function; the components compose them.
 */

/**
 * An aspect ratio as width / height: "16/9", "16:9", "4 / 3" or a plain
 * number ("1.5"). Null for anything that is not a positive finite ratio.
 */
export function parseRatio(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const parts = raw.split(/[/:]/).map((p) => parseFloat(p.trim()));
  const r = parts.length === 2 ? parts[0] / parts[1] : parts.length === 1 ? parts[0] : NaN;
  return Number.isFinite(r) && r > 0 ? r : null;
}

/** `n` held inside [lo, hi]. */
export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/**
 * The chamfered frame: bottom-right corner cut by `--_cut` (the
 * `--talos-chamfer` token), a hairline along the cut. For a selector that
 * already has a 1px border in `--_edge`.
 */
export const CUT_CSS = /* css */ `
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);`;

/** The hatched "nothing here yet" fill, the loading hatch of state.ts. */
export const HATCH_CSS = /* css */ `
  background-color: var(--talos-surface-1, hsl(0 0% 7%));
  background-image: repeating-linear-gradient(135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06) 0 2px, transparent 2px 7px);`;

/** The media chrome button (prev/next, play, zoom, close): square, display type, focus ring. */
export const MEDIA_BUTTON_CSS = /* css */ `
  .btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2rem;
    height: 2rem;
    padding: 0 0.5rem;
    border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.16));
    border-radius: 0;
    background: hsl(var(--talos-background-hsl, 0 0% 4%) / 0.82);
    color: var(--talos-text-primary, #e7e9ec);
    font: inherit;
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.75rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
    line-height: 1;
    cursor: pointer;
  }
  .btn:hover { border-color: var(--talos-edge-strong, hsl(0 0% 100% / 0.32)); }
  .btn:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: 2px; }
  .btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .btn[aria-pressed="true"] { border-color: var(--talos-accent, hsl(0 0% 100%)); }
  @media (forced-colors: active) {
    .btn { border-color: ButtonText; background: ButtonFace; color: ButtonText; }
    .btn:disabled { color: GrayText; border-color: GrayText; }
  }`;

/**
 * Load an image URL; resolves with the decoded element, rejects on error.
 * `crossOrigin` is set first so a CORS-enabled image stays readable by a canvas.
 */
export function loadImage(src: string, crossOrigin: string | null = "anonymous"): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin !== null && !src.startsWith("data:")) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image failed to load: ${src.slice(0, 80)}`));
    img.src = src;
  });
}
