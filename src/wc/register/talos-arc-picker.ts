/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-arc-picker"` registers
 * ONLY <talos-arc-picker> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosArcPicker } from "../talos-arc-picker";
import { define } from "../register";

define("talos-arc-picker", TalosArcPicker);
export { TalosArcPicker };
