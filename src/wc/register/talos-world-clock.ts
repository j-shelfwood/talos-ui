/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-world-clock"` registers
 * ONLY <talos-world-clock> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosWorldClock } from "../talos-world-clock";
import { define } from "../register";

define("talos-world-clock", TalosWorldClock);
export { TalosWorldClock };
