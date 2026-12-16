/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-cursor-caption"` registers
 * ONLY <talos-cursor-caption> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCursorCaption } from "../talos-cursor-caption";
import { define } from "../register";

define("talos-cursor-caption", TalosCursorCaption);
export { TalosCursorCaption };
