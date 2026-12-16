/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-money-input"` registers
 * ONLY <talos-money-input> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosMoneyInput } from "../talos-money-input";
import { define } from "../register";

define("talos-money-input", TalosMoneyInput);
export { TalosMoneyInput };
