/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-ribbon"` registers
 * ONLY <talos-ribbon> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosRibbon } from "../talos-ribbon";
import { define } from "../register";

define("talos-ribbon", TalosRibbon);
export { TalosRibbon };
