/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-context-menu"` registers
 * ONLY <talos-context-menu> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosContextMenu } from "../talos-context-menu";
import { define } from "../register";

define("talos-context-menu", TalosContextMenu);
export { TalosContextMenu };
