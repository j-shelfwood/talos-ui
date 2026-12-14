/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-combobox"` registers
 * ONLY <talos-combobox> (and re-exports its class), so a consumer using one instrument
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCombobox } from "../talos-combobox";
import { define } from "../register";

define("talos-combobox", TalosCombobox);
export { TalosCombobox };
