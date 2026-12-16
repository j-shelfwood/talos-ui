/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-range-slider"` registers
 * ONLY <talos-range-slider> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosRangeSlider } from "../talos-range-slider";
import { define } from "../register";

define("talos-range-slider", TalosRangeSlider);
export { TalosRangeSlider };
