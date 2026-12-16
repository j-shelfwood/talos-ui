/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-signature-pad"` registers
 * ONLY <talos-signature-pad> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosSignaturePad } from "../talos-signature-pad";
import { define } from "../register";

define("talos-signature-pad", TalosSignaturePad);
export { TalosSignaturePad };
