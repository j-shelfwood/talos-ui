/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-back-to-top"` registers
 * ONLY <talos-back-to-top> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosBackToTop } from "../talos-back-to-top";
import { define } from "../register";

define("talos-back-to-top", TalosBackToTop);
export { TalosBackToTop };
