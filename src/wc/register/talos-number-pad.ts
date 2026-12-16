/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-number-pad"` registers
 * ONLY <talos-number-pad> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosNumberPad } from "../talos-number-pad";
import { define } from "../register";

define("talos-number-pad", TalosNumberPad);
export { TalosNumberPad };
