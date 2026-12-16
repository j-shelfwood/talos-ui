/**
 * @j_shelfwood/talos-ui/motion — the page-wide motion switch. `setMotion("off")`
 * puts `data-talos-motion="off"` on <html>, which every talos motion already
 * honours: `motionOff()` (each tween, scramble and orbit), the shadow-root
 * `--talos-still` fallback (tokens.css) and the light-DOM rule in talos.css.
 * The choice persists in localStorage; `MOTION_BOOT` re-applies it before the
 * first paint, so a page that was stilled never starts moving.
 *
 *   import { setMotion, initMotion } from "@j_shelfwood/talos-ui/motion";
 *   initMotion();          // re-apply the stored choice
 *   setMotion("off");      // fires talos:motion on <html>
 *
 * The user's reduced-motion preference is not overridden: "on" only lifts the
 * page switch. `<talos-motion-switch>` is the ready-made control.
 */
export type Motion = "on" | "off";

/** localStorage key of the stored choice. */
export const MOTION_KEY = "talos-motion";
const ATTR = "data-talos-motion";

/**
 * Inline `<head>` script (before any stylesheet paints) that re-applies the
 * stored choice. Inline it as text; it is not a module.
 */
export const MOTION_BOOT = `try{if(localStorage.getItem("${MOTION_KEY}")==="off")document.documentElement.setAttribute("${ATTR}","off")}catch(e){}`;

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** The page switch: "off" when <html> carries `data-talos-motion="off"`. SSR: "on". */
export function getMotion(): Motion {
  if (typeof document === "undefined") return "on";
  return document.documentElement.getAttribute(ATTR) === "off" ? "off" : "on";
}

/**
 * Set the page switch, store it (unless `persist: false`) and fire
 * `talos:motion` { motion } on <html> (bubbling, composed). SSR no-op.
 */
export function setMotion(motion: Motion, opts: { persist?: boolean } = {}): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (motion === "off") root.setAttribute(ATTR, "off");
  else root.removeAttribute(ATTR);
  if (opts.persist !== false) {
    const s = storage();
    try {
      if (motion === "off") s?.setItem(MOTION_KEY, "off");
      else s?.removeItem(MOTION_KEY);
    } catch {
      /* storage full or blocked: the switch still applies for this page */
    }
  }
  root.dispatchEvent(new CustomEvent("talos:motion", { bubbles: true, composed: true, detail: { motion } }));
}

/** Re-apply the stored choice (when `MOTION_BOOT` was not inlined). Returns it. */
export function initMotion(): Motion {
  let stored: string | null = null;
  try {
    stored = storage()?.getItem(MOTION_KEY) ?? null;
  } catch {
    stored = null;
  }
  if (stored === "off") setMotion("off", { persist: false });
  return getMotion();
}
