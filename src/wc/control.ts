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

/**
 * Call `onChange` whenever the host's children change: parsed children can land
 * after connect (a streaming parse, a server morph), so a host renders again
 * once its button arrives. Returns the disconnect.
 */
export function watchChildren(host: HTMLElement, onChange: () => void): () => void {
  const mo = new MutationObserver(onChange);
  mo.observe(host, { childList: true });
  return () => mo.disconnect();
}

/** The element whose text is the button's label: `.talos-button__label` or [data-label] inside it, else the button. */
export function labelOf(button: HTMLElement): HTMLElement {
  return button.querySelector<HTMLElement>(".talos-button__label, [data-label]") ?? button;
}

/** Write `text` into the label element, keeping any element children (icons) of a bare button. */
export function setLabel(el: HTMLElement, text: string): void {
  if (el.children.length === 0) {
    el.textContent = text;
    return;
  }
  const nodes = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
  if (nodes.length === 0) el.append(text);
  else nodes.forEach((n, i) => (n.textContent = i === 0 ? text : ""));
}

/** The label text, whitespace collapsed. */
export function labelText(el: HTMLElement): string {
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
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
