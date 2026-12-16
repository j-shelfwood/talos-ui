/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-cover"` registers
 * ONLY <talos-cover> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCover } from "../talos-cover";
import { define } from "../register";

define("talos-cover", TalosCover);
export { TalosCover };
