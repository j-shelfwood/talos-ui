/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-crop"` registers
 * ONLY <talos-crop> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosCrop } from "../talos-crop";
import { define } from "../register";

define("talos-crop", TalosCrop);
export { TalosCrop };
