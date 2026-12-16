/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-rating"` registers
 * ONLY <talos-rating> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosRating } from "../talos-rating";
import { define } from "../register";

define("talos-rating", TalosRating);
export { TalosRating };
