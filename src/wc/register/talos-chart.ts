/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-chart"` registers
 * ONLY <talos-chart> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosChart } from "../talos-chart";
import { define } from "../register";

define("talos-chart", TalosChart);
export { TalosChart };
