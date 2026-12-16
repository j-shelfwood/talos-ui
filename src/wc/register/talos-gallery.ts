/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-gallery"` registers
 * <talos-gallery> and the <talos-picture-viewer> it opens (and re-exports both
 * classes). Idempotent with the barrel.
 */
import { TalosPictureViewer } from "../talos-picture-viewer";
import { TalosGallery } from "../talos-gallery";
import { define } from "../register";

define("talos-picture-viewer", TalosPictureViewer);
define("talos-gallery", TalosGallery);
export { TalosPictureViewer, TalosGallery };
