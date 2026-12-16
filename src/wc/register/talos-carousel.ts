/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-carousel"` registers
 * ONLY <talos-carousel> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosCarousel } from "../talos-carousel";
import { define } from "../register";

define("talos-carousel", TalosCarousel);
export { TalosCarousel };
