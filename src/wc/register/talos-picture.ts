/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-picture"` registers
 * ONLY <talos-picture> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosPicture } from "../talos-picture";
import { define } from "../register";

define("talos-picture", TalosPicture);
export { TalosPicture };
