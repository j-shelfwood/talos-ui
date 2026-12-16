/**
 * @j_shelfwood/talos-ui/ambient — the runtime of the ambient layer. The CSS
 * (`.ambient-overlay`, `.ambient-glow`) ships the visual; these opt-in helpers
 * write the custom properties it reads.
 *
 *   import { initAmbientCursor, initDaylight, glowFromImage } from "@j_shelfwood/talos-ui/ambient";
 *
 * - `initAmbientCursor()`: the crosshair follows the pointer.
 * - `initDaylight()`: the grid takes the colour of the local hour.
 * - `glowFromImage(img)`: the page glows in the image's dominant colour.
 *
 * Every helper is SSR-safe (a no-op without a DOM) and returns its dispose.
 */
export { initAmbientCursor, type AmbientOptions } from "./ambient/cursor";
export { initDaylight, daylightChannels, type DaylightOptions } from "./ambient/daylight";
export { glowFromImage, dominantColour, type GlowOptions } from "./ambient/glow";
