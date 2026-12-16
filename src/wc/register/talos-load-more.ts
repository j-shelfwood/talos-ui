/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-load-more"` registers
 * ONLY <talos-load-more> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosLoadMore } from "../talos-load-more";
import { define } from "../register";

define("talos-load-more", TalosLoadMore);
export { TalosLoadMore };
