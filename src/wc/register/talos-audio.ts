/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-audio"` registers
 * ONLY <talos-audio> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosAudio } from "../talos-audio";
import { define } from "../register";

define("talos-audio", TalosAudio);
export { TalosAudio };
