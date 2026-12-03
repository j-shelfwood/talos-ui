/**
 * Single-component entry: `import "@j_shelfwood/talos-ui/wc/talos-panel"` registers
 * <talos-panel> together with its decorators <talos-corner> and <talos-notch>
 * (and re-exports the three classes), so a panel's chamfers and notches render
 * without the barrel. Idempotent with the barrel and the decorators' own entries.
 */
import { TalosPanel } from "../talos-panel";
import { TalosCorner } from "../talos-corner";
import { TalosNotch } from "../talos-notch";
import { define } from "../register";

define("talos-corner", TalosCorner);
define("talos-notch", TalosNotch);
define("talos-panel", TalosPanel);
export { TalosPanel, TalosCorner, TalosNotch };
