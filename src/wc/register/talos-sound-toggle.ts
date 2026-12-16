/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-sound-toggle"` registers
 * ONLY <talos-sound-toggle> (and re-exports its class), so a consumer using the sound switch
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosSoundToggle } from "../talos-sound-toggle";
import { define } from "../register";

define("talos-sound-toggle", TalosSoundToggle);
export { TalosSoundToggle };
