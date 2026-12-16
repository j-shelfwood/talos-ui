/**
 * <talos-theme-toggle> — the dark/light switch. On means the light scheme. It
 * drives `@j_shelfwood/talos-ui/scheme`: a press stores the choice and sets
 * `data-talos-scheme` on <html>; any change to that attribute, from this
 * toggle, another one or the system preference, is shown at once.
 *
 *   <script>SCHEME_BOOT</script>   (in <head>, no flash; see the scheme module)
 *   <talos-theme-toggle></talos-theme-toggle>
 *
 * Attributes:
 *   label   visible label and accessible name (default "Light")
 *
 * Events: talos:scheme { scheme, preference } on <html> (from setScheme).
 */
import { PageSwitch } from "./page-switch";
import { getScheme, setScheme } from "../scheme";

export class TalosThemeToggle extends PageSwitch {
  protected readonly defaultLabel = "Light";

  protected isOn(): boolean {
    return getScheme() === "light";
  }

  protected turn(on: boolean): void {
    setScheme(on ? "light" : "dark");
  }

  protected watch(onChange: () => void): () => void {
    const mo = new MutationObserver(onChange);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-talos-scheme"] });
    return () => mo.disconnect();
  }

  protected icons() {
    return { on: "sun", off: "moon" } as const;
  }
}
