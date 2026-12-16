/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-before-after"` registers
 * ONLY <talos-before-after> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosBeforeAfter } from "../talos-before-after";
import { define } from "../register";

define("talos-before-after", TalosBeforeAfter);
export { TalosBeforeAfter };
