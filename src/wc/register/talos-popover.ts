/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-popover"` registers
 * ONLY <talos-popover> (and re-exports its class), so a consumer using one component
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosPopover } from "../talos-popover";
import { define } from "../register";

define("talos-popover", TalosPopover);
export { TalosPopover };
