/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-reorder-list"` registers
 * ONLY <talos-reorder-list> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosReorderList } from "../talos-reorder-list";
import { define } from "../register";

define("talos-reorder-list", TalosReorderList);
export { TalosReorderList };
