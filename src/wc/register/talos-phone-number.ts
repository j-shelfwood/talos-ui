/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-phone-number"` registers
 * ONLY <talos-phone-number> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosPhoneNumber } from "../talos-phone-number";
import { define } from "../register";

define("talos-phone-number", TalosPhoneNumber);
export { TalosPhoneNumber };
