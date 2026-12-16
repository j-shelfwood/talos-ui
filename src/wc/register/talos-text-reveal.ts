/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-text-reveal"` registers
 * ONLY <talos-text-reveal> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosTextReveal } from "../talos-text-reveal";
import { define } from "../register";

define("talos-text-reveal", TalosTextReveal);
export { TalosTextReveal };
