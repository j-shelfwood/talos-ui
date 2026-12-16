/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-expanding-picker"` registers
 * ONLY <talos-expanding-picker> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosExpandingPicker } from "../talos-expanding-picker";
import { define } from "../register";

define("talos-expanding-picker", TalosExpandingPicker);
export { TalosExpandingPicker };
