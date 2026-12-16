/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-picture-viewer"` registers
 * ONLY <talos-picture-viewer> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosPictureViewer } from "../talos-picture-viewer";
import { define } from "../register";

define("talos-picture-viewer", TalosPictureViewer);
export { TalosPictureViewer };
