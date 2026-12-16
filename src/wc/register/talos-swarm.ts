/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-swarm"` registers
 * ONLY <talos-swarm> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosSwarm } from "../talos-swarm";
import { define } from "../register";

define("talos-swarm", TalosSwarm);
export { TalosSwarm };
