/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-seat-map"` registers
 * ONLY <talos-seat-map> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosSeatMap } from "../talos-seat-map";
import { define } from "../register";

define("talos-seat-map", TalosSeatMap);
export { TalosSeatMap };
