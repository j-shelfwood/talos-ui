/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-stat-chart"` registers
 * <talos-stat-chart> and the <talos-chart> it opens into (and re-exports both
 * classes), so a consumer doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosStatChart } from "../talos-stat-chart";
import { TalosChart } from "../talos-chart";
import { define } from "../register";

define("talos-chart", TalosChart);
define("talos-stat-chart", TalosStatChart);
export { TalosStatChart, TalosChart };
