/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-bulk-actions"` registers
 * ONLY <talos-bulk-actions> (and re-exports its class). Idempotent with the barrel.
 */
import { TalosBulkActions } from "../talos-bulk-actions";
import { define } from "../register";

define("talos-bulk-actions", TalosBulkActions);
export { TalosBulkActions };
