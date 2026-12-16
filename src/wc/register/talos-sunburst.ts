/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-sunburst"` registers
 * ONLY <talos-sunburst> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosSunburst } from "../talos-sunburst";
import { define } from "../register";

define("talos-sunburst", TalosSunburst);
export { TalosSunburst };
