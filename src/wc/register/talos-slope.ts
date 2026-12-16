/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-slope"` registers
 * ONLY <talos-slope> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosSlope } from "../talos-slope";
import { define } from "../register";

define("talos-slope", TalosSlope);
export { TalosSlope };
