/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-calendar"` registers
 * ONLY <talos-calendar> (and re-exports its class), so a consumer using one component
 * doesn't pull the whole barrel. Idempotent with the barrel.
 */
import { TalosCalendar } from "../talos-calendar";
import { define } from "../register";

define("talos-calendar", TalosCalendar);
export { TalosCalendar };
