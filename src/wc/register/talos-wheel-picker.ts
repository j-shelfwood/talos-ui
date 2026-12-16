/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-wheel-picker"` registers
 * ONLY <talos-wheel-picker> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosWheelPicker } from "../talos-wheel-picker";
import { define } from "../register";

define("talos-wheel-picker", TalosWheelPicker);
export { TalosWheelPicker };
