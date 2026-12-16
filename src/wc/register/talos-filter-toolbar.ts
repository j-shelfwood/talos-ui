/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-filter-toolbar"` registers
 * ONLY <talos-filter-toolbar> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosFilterToolbar } from "../talos-filter-toolbar";
import { define } from "../register";

define("talos-filter-toolbar", TalosFilterToolbar);
export { TalosFilterToolbar };
