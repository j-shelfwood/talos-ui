/**
 * The light-DOM button a behaviour element wraps (<talos-action>, <talos-delete>,
 * <talos-hold>, <talos-private>), its label, and the element's polite live
 * region. The markup stays server-rendered; the element only reads and writes it.
 */

/** The wrapped button: the child with slot="trigger", else the first <button> inside the host. */
export function controlOf(host: HTMLElement): HTMLButtonElement | null {
  const slotted = [...host.children].find((k) => k.getAttribute("slot") === "trigger");
  if (slotted instanceof HTMLButtonElement) return slotted;
  return host.querySelector("button");
}

/** The element whose text is the button's label: `.talos-button__label` or [data-label] inside it, else the button. */
export function labelOf(button: HTMLElement): HTMLElement {
  return button.querySelector<HTMLElement>(".talos-button__label, [data-label]") ?? button;
}

const LIVE = "data-talos-live";
const HIDDEN = "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0";

/**
 * The host's polite live region, created on first use. A region must exist
 * before its text changes to be read, so elements call this once at connect.
 */
export function liveRegion(host: HTMLElement): HTMLElement {
  let region = host.querySelector<HTMLElement>(`:scope > [${LIVE}]`);
  if (!region) {
    region = document.createElement("span");
    region.setAttribute(LIVE, "");
    region.setAttribute("role", "status");
    region.setAttribute("style", HIDDEN);
    host.append(region);
  }
  return region;
}

/** Announce `text` through the host's live region; the same text twice is still read. */
export function announce(host: HTMLElement, text: string): void {
  const region = liveRegion(host);
  region.textContent = region.textContent === text ? `${text} ` : text;
}
