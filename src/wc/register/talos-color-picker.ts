/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-color-picker"` registers
 * ONLY <talos-color-picker> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosColorPicker } from "../talos-color-picker";
import { define } from "../register";

define("talos-color-picker", TalosColorPicker);
export { TalosColorPicker };
