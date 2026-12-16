/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-horizon"` registers
 * ONLY <talos-horizon> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosHorizon } from "../talos-horizon";
import { define } from "../register";

define("talos-horizon", TalosHorizon);
export { TalosHorizon };
