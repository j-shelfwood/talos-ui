/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-journey"` registers
 * ONLY <talos-journey> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosJourney } from "../talos-journey";
import { define } from "../register";

define("talos-journey", TalosJourney);
export { TalosJourney };
