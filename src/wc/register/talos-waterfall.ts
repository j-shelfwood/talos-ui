/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-waterfall"` registers
 * ONLY <talos-waterfall> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosWaterfall } from "../talos-waterfall";
import { define } from "../register";

define("talos-waterfall", TalosWaterfall);
export { TalosWaterfall };
