/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-bars"` registers
 * ONLY <talos-bars> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosBars } from "../talos-bars";
import { define } from "../register";

define("talos-bars", TalosBars);
export { TalosBars };
