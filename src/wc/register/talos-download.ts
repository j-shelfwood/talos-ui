/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-download"` registers
 * ONLY <talos-download> (and re-exports its class), so a consumer using one element
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosDownload } from "../talos-download";
import { define } from "../register";

define("talos-download", TalosDownload);
export { TalosDownload };
