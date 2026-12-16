/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-action"` registers
 * ONLY <talos-action> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosAction } from "../talos-action";
import { define } from "../register";

define("talos-action", TalosAction);
export { TalosAction };
