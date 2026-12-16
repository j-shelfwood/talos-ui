/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-file-upload"` registers
 * ONLY <talos-file-upload> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosFileUpload } from "../talos-file-upload";
import { define } from "../register";

define("talos-file-upload", TalosFileUpload);
export { TalosFileUpload };
