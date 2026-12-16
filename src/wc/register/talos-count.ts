/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-count"` registers
 * ONLY <talos-count> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCount } from "../talos-count";
import { define } from "../register";

define("talos-count", TalosCount);
export { TalosCount };
