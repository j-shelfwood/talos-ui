/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-date-picker"` registers
 * <talos-date-picker> and the <talos-calendar> it opens (and re-exports both classes).
 * Idempotent with the barrel.
 */
import { TalosCalendar } from "../talos-calendar";
import { TalosDatePicker } from "../talos-date-picker";
import { define } from "../register";

define("talos-calendar", TalosCalendar);
define("talos-date-picker", TalosDatePicker);
export { TalosCalendar, TalosDatePicker };
