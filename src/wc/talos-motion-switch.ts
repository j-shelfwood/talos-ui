/**
 * <talos-motion-switch> — the page-wide motion switch. Off sets
 * `data-talos-motion="off"` on <html> through `@j_shelfwood/talos-ui/motion`,
 * which stills every talos element, the light-DOM CSS motion and the ambient
 * cursor; the choice persists. While the system asks for reduced motion, or
 * the speed guard holds a slow device still, the switch shows Off and is
 * disabled, with the reason as its title.
 *
 *   <talos-motion-switch></talos-motion-switch>
 *
 * Attributes:
 *   label   visible label and accessible name (default "Motion")
 *
 * Events: talos:motion { motion } on <html> (from setMotion).
 */
import { PageSwitch } from "./page-switch";
import { pageMotionOff, prefersReducedMotion, watchPageMotion } from "./bands";
import { setMotion } from "../motion";

export class TalosMotionSwitch extends PageSwitch {
  protected readonly defaultLabel = "Motion";

  protected isOn(): boolean {
    return !pageMotionOff();
  }

  protected turn(on: boolean): void {
    setMotion(on ? "on" : "off");
  }

  protected watch(onChange: () => void): () => void {
    return watchPageMotion(onChange);
  }

  protected heldBy(): string | null {
    if (prefersReducedMotion()) return "Reduced motion is set in the system settings";
    if (document.documentElement.getAttribute("data-talos-speed") === "low") return "Held still on a slow device";
    return null;
  }
}
