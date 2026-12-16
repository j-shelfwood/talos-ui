/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-scatter"` registers
 * ONLY <talos-scatter> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosScatter } from "../talos-scatter";
import { define } from "../register";

define("talos-scatter", TalosScatter);
export { TalosScatter };
