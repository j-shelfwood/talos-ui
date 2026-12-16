/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-edit-in-place"` registers
 * ONLY <talos-edit-in-place> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosEditInPlace } from "../talos-edit-in-place";
import { define } from "../register";

define("talos-edit-in-place", TalosEditInPlace);
export { TalosEditInPlace };
