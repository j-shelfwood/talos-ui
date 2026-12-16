/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-private"` registers
 * ONLY <talos-private> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosPrivate } from "../talos-private";
import { define } from "../register";

define("talos-private", TalosPrivate);
export { TalosPrivate };
