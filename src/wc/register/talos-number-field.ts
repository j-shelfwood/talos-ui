/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-number-field"` registers
 * ONLY <talos-number-field> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosNumberField } from "../talos-number-field";
import { define } from "../register";

define("talos-number-field", TalosNumberField);
export { TalosNumberField };
