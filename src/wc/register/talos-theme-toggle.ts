/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-theme-toggle"` registers
 * ONLY <talos-theme-toggle> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosThemeToggle } from "../talos-theme-toggle";
import { define } from "../register";

define("talos-theme-toggle", TalosThemeToggle);
export { TalosThemeToggle };
