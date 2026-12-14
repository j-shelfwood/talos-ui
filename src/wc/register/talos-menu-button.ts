/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-menu-button"` registers
 * ONLY <talos-menu-button> (and re-exports its class), so a consumer using one component
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosMenuButton } from "../talos-menu-button";
import { define } from "../register";

define("talos-menu-button", TalosMenuButton);
export { TalosMenuButton };
