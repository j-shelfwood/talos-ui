/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-highlight"` registers
 * ONLY <talos-highlight> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosHighlight } from "../talos-highlight";
import { define } from "../register";

define("talos-highlight", TalosHighlight);
export { TalosHighlight };
