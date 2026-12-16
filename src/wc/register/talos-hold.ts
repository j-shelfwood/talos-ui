/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-hold"` registers
 * ONLY <talos-hold> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosHold } from "../talos-hold";
import { define } from "../register";

define("talos-hold", TalosHold);
export { TalosHold };
