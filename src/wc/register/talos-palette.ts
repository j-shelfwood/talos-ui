/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-palette"` registers
 * ONLY <talos-palette> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosPalette } from "../talos-palette";
import { define } from "../register";

define("talos-palette", TalosPalette);
export { TalosPalette };
