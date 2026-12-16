/**
 * @j_shelfwood/talos-ui/scheme — dark/light switching over the light token set
 * in tokens.css (`data-talos-scheme="light"` on <html>). With no stored choice
 * the scheme follows `prefers-color-scheme`, live; a choice made with
 * `setScheme()` persists in localStorage until `setScheme("system")`.
 *
 *   <script>/* SCHEME_BOOT, inlined in <head> before the stylesheets *\/</script>
 *   import { initScheme, setScheme } from "@j_shelfwood/talos-ui/scheme";
 *   const dispose = initScheme();   // follow the system while no choice is stored
 *   setScheme("light");             // fires talos:scheme on <html>
 *
 * No flash: `SCHEME_BOOT` sets the attribute before the first paint, so a
 * light-scheme visitor never sees a dark frame. `<talos-theme-toggle>` is the
 * ready-made control.
 */
import { mediaMatches, watchMedia } from "./wc/bands";

export type Scheme = "dark" | "light";
export type SchemePreference = Scheme | "system";

/** localStorage key of the stored choice. */
export const SCHEME_KEY = "talos-scheme";
const ATTR = "data-talos-scheme";
const PREFERS_LIGHT = "(prefers-color-scheme: light)";

/**
 * Inline `<head>` script that applies the stored choice, else the system
 * scheme, before the first paint. Inline it as text; it is not a module. It
 * calls `window.matchMedia` itself because no module has loaded yet.
 */
export const SCHEME_BOOT = `try{var p=localStorage.getItem("${SCHEME_KEY}"),s=p==="light"||p==="dark"?p:window.matchMedia("${PREFERS_LIGHT}").matches?"light":"dark";document.documentElement.setAttribute("${ATTR}",s)}catch(e){}`;

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** The stored choice, or "system" when none is stored. */
export function getSchemePreference(): SchemePreference {
  try {
    const v = storage()?.getItem(SCHEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** The scheme a preference resolves to now. */
export function resolveScheme(pref: SchemePreference = getSchemePreference()): Scheme {
  if (pref !== "system") return pref;
  return mediaMatches(PREFERS_LIGHT) ? "light" : "dark";
}

/** The scheme <html> shows now. SSR: "dark". */
export function getScheme(): Scheme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute(ATTR) === "light" ? "light" : "dark";
}

function apply(scheme: Scheme, preference: SchemePreference): void {
  const root = document.documentElement;
  const changed = root.getAttribute(ATTR) !== scheme;
  root.setAttribute(ATTR, scheme);
  if (changed) root.dispatchEvent(new CustomEvent("talos:scheme", { bubbles: true, composed: true, detail: { scheme, preference } }));
}

/**
 * Choose a scheme: "dark" or "light" persists, "system" clears the choice and
 * follows `prefers-color-scheme`. Fires `talos:scheme` { scheme, preference }
 * on <html> when the shown scheme changes. SSR no-op.
 */
export function setScheme(pref: SchemePreference): void {
  if (typeof document === "undefined") return;
  try {
    if (pref === "system") storage()?.removeItem(SCHEME_KEY);
    else storage()?.setItem(SCHEME_KEY, pref);
  } catch {
    /* storage blocked: the scheme still applies for this page */
  }
  apply(resolveScheme(pref), pref);
}

/**
 * Apply the stored or system scheme and follow system changes while no choice
 * is stored. Returns the dispose. SSR no-op.
 */
export function initScheme(): () => void {
  if (typeof document === "undefined") return () => {};
  apply(resolveScheme(), getSchemePreference());
  return watchMedia(PREFERS_LIGHT, () => {
    if (getSchemePreference() === "system") apply(resolveScheme("system"), "system");
  });
}
