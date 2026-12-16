/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-copy"` registers
 * ONLY <talos-copy> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCopy } from "../talos-copy";
import { define } from "../register";

define("talos-copy", TalosCopy);
export { TalosCopy };
