/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-tag-input"` registers
 * ONLY <talos-tag-input> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosTagInput } from "../talos-tag-input";
import { define } from "../register";

define("talos-tag-input", TalosTagInput);
export { TalosTagInput };
