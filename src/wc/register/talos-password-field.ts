/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-password-field"` registers
 * ONLY <talos-password-field> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosPasswordField } from "../talos-password-field";
import { define } from "../register";

define("talos-password-field", TalosPasswordField);
export { TalosPasswordField };
