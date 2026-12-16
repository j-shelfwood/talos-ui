/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-treemap"` registers
 * ONLY <talos-treemap> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosTreemap } from "../talos-treemap";
import { define } from "../register";

define("talos-treemap", TalosTreemap);
export { TalosTreemap };
