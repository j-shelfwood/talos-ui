/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-pin"` registers
 * ONLY <talos-pin> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosPin } from "../talos-pin";
import { define } from "../register";

define("talos-pin", TalosPin);
export { TalosPin };
