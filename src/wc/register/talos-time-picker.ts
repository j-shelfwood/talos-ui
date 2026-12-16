/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-time-picker"` registers
 * ONLY <talos-time-picker> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosTimePicker } from "../talos-time-picker";
import { define } from "../register";

define("talos-time-picker", TalosTimePicker);
export { TalosTimePicker };
