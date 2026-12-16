/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-one-time-code"` registers
 * ONLY <talos-one-time-code> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosOneTimeCode } from "../talos-one-time-code";
import { define } from "../register";

define("talos-one-time-code", TalosOneTimeCode);
export { TalosOneTimeCode };
