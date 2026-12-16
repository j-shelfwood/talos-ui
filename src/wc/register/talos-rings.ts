/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-rings"` registers
 * ONLY <talos-rings> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosRings } from "../talos-rings";
import { define } from "../register";

define("talos-rings", TalosRings);
export { TalosRings };
