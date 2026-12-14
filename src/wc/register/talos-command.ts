/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-command"` registers
 * ONLY <talos-command> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCommand } from "../talos-command";
import { define } from "../register";

define("talos-command", TalosCommand);
export { TalosCommand };
