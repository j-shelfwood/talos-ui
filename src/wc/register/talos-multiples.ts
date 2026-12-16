/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-multiples"` registers
 * ONLY <talos-multiples> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosMultiples } from "../talos-multiples";
import { define } from "../register";

define("talos-multiples", TalosMultiples);
export { TalosMultiples };
