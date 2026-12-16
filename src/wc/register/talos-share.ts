/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-share"` registers
 * ONLY <talos-share> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosShare } from "../talos-share";
import { define } from "../register";

define("talos-share", TalosShare);
export { TalosShare };
