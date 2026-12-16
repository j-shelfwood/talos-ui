/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-motion-switch"` registers
 * ONLY <talos-motion-switch> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosMotionSwitch } from "../talos-motion-switch";
import { define } from "../register";

define("talos-motion-switch", TalosMotionSwitch);
export { TalosMotionSwitch };
