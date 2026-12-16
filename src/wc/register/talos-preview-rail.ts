/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-preview-rail"` registers
 * ONLY <talos-preview-rail> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosPreviewRail } from "../talos-preview-rail";
import { define } from "../register";

define("talos-preview-rail", TalosPreviewRail);
export { TalosPreviewRail };
