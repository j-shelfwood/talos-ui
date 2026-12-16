/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-icon"` registers
 * ONLY <talos-icon> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosIcon } from "../talos-icon";
import { define } from "../register";

define("talos-icon", TalosIcon);
export { TalosIcon };
