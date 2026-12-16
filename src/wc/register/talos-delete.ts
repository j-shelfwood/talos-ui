/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-delete"` registers
 * ONLY <talos-delete> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosDelete } from "../talos-delete";
import { define } from "../register";

define("talos-delete", TalosDelete);
export { TalosDelete };
