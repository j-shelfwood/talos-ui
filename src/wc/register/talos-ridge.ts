/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-ridge"` registers
 * ONLY <talos-ridge> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosRidge } from "../talos-ridge";
import { define } from "../register";

define("talos-ridge", TalosRidge);
export { TalosRidge };
