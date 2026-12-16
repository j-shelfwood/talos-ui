/**
 * @j_shelfwood/talos-ui/livewire — keeps talos overlays open across a Livewire
 * morph. A component update diffs the server's HTML onto the live DOM, and the
 * server never renders what the browser set at runtime: a modal dialog's `open`
 * (Livewire closes it), a `<details open>` the user toggled, an open
 * `<talos-menu-button>`, `<talos-context-menu>` or `<talos-popover>` with its trigger,
 * its `popover` box and inline placement, and the ids talos generated. A lost
 * id changes the element's morph key, so the morph replaces the whole overlay.
 *
 *   import { Livewire } from "../../vendor/livewire/livewire/dist/livewire.esm";
 *   import { installLivewireAdapter } from "@j_shelfwood/talos-ui/livewire";
 *   installLivewireAdapter(Livewire);
 *
 * On `morph.updating` the runtime state is copied from the live element onto the
 * incoming one before Livewire patches its attributes, so the element is patched
 * in place: an open overlay stays open, in the top layer, with its focus and
 * placement, and its content still morphs. Three kinds of attribute:
 *
 *   state   the live value wins, in both directions: `open` on a `.talos-dialog`,
 *           an accordion `<details>`, a menu button and a popover; `aria-expanded`
 *           on their triggers; `popover`, `data-open`, `data-side` on the box.
 *           The browser owns open and closed; the server opens or closes an
 *           overlay through an event, not by rendering `open`.
 *   decor   kept while the server renders none: the roles, ids and aria wiring
 *           talos adds (`role`, `aria-haspopup`, `aria-controls`,
 *           `aria-labelledby`, item `tabindex`, `type`, `aria-checked`,
 *           `aria-disabled`). A value the server renders wins.
 *   style   the inline placement talos writes (anchor.ts `PLACED_*_PROPS`,
 *           the popover arrow offsets) is carried over on top of the server's
 *           own `style`.
 *
 * The Livewire object is passed in, so this module has no Livewire dependency
 * and does nothing at import (SSR-safe). Not in the CDN bundle: it changes what
 * a morph does, so it is an explicit import. A second install on the same
 * Livewire returns the first one's dispose. `carryOverlayState(el, toEl)` is the
 * same step for a direct `Alpine.morph` caller (its `updating` option).
 */

import { PLACED_BOX_PROPS, PLACED_TRIGGER_PROPS } from "./wc/anchor";

/** The part of the Livewire global this module uses. */
export interface LivewireHooks {
  hook(name: string, callback: (payload: { el: Element; toEl: Element }) => unknown): unknown;
}

interface Rule {
  state: readonly string[];
  decor: readonly string[];
  style: readonly string[];
}


const OPEN: Rule = { state: ["open"], decor: [], style: [] };
const POPOVER: Rule = {
  state: ["open", "popover", "data-side"],
  decor: ["role", "aria-labelledby", "aria-label"],
  style: [...PLACED_BOX_PROPS, "--_arrow-x", "--_arrow-y"],
};
const MENU: Rule = { state: ["popover", "data-open", "data-side"], decor: ["role", "aria-labelledby"], style: PLACED_BOX_PROPS };
const TRIGGER: Rule = { state: ["aria-expanded"], decor: ["aria-haspopup", "aria-controls"], style: PLACED_TRIGGER_PROPS };
const MENU_PART: Rule = { state: [], decor: ["role", "tabindex", "type", "aria-checked", "aria-disabled"], style: [] };

/** Elements whose generated id is their morph key. */
/** Menu hosts: <talos-context-menu> is a <talos-menu-button> with a different trigger. */
const MENU_HOSTS = new Set(["talos-menu-button", "talos-context-menu"]);
const HOSTS = new Set([...MENU_HOSTS, "talos-popover"]);
const HOST_SELECTOR = [...HOSTS].join(", ");

type Host = Element & { trigger?: Element | null; menu?: Element | null };

const installed = new WeakMap<object, () => void>();

/** Register the morph hook on `livewire`; returns the function that removes it. */
export function installLivewireAdapter(livewire: LivewireHooks): () => void {
  const existing = installed.get(livewire);
  if (existing) return existing;
  const off = livewire.hook("morph.updating", ({ el, toEl }) => carryOverlayState(el, toEl));
  const dispose = () => {
    if (typeof off === "function") off();
    installed.delete(livewire);
  };
  installed.set(livewire, dispose);
  return dispose;
}

/**
 * Copy the runtime overlay state of the live `el` onto the incoming `toEl`, and
 * the generated ids of `el`'s overlay children onto theirs (the morph keys them
 * by id before it reaches them). Call before the morph patches `el`.
 */
export function carryOverlayState(el: Element, toEl: Element): void {
  if (el.nodeType !== 1 || toEl.nodeType !== 1) return;
  keepChildIds(el, toEl);
  const rule = ruleFor(el);
  if (rule) apply(rule, el, toEl);
}

function ruleFor(el: Element): Rule | null {
  switch (el.localName) {
    case "dialog":
      return el.classList.contains("talos-dialog") ? OPEN : null;
    case "details":
      return el.classList.contains("talos-accordion__item") || el.parentElement?.closest(".talos-accordion") ? OPEN : null;
    case "talos-menu-button":
    case "talos-context-menu":
      return OPEN;
    case "talos-popover":
      return POPOVER;
  }
  const parent = el.parentElement as Host | null;
  if (parent && MENU_HOSTS.has(parent.localName)) {
    if (parent.menu === el) return MENU;
    if (parent.trigger === el) return TRIGGER;
  }
  const controls = el.getAttribute("aria-controls");
  if (controls) {
    const box = (el.getRootNode() as Document | ShadowRoot).getElementById?.(controls) as Host | null;
    if (box?.localName === "talos-popover" && box.trigger === el) return TRIGGER;
  }
  const menu = el.closest(".talos-menu, [role='menu']");
  if (menu && MENU_HOSTS.has((menu.parentElement as Host | null)?.localName ?? "") && (menu.parentElement as Host).menu === menu) return MENU_PART;
  return null;
}

function apply(rule: Rule, el: Element, toEl: Element): void {
  for (const name of rule.state) {
    const value = el.getAttribute(name);
    if (value === null) toEl.removeAttribute(name);
    else toEl.setAttribute(name, value);
  }
  for (const name of rule.decor) {
    const value = el.getAttribute(name);
    if (value !== null && !toEl.hasAttribute(name)) toEl.setAttribute(name, value);
  }
  const live = (el as HTMLElement).style;
  if (!rule.style.length || !live?.length) return;
  const carried = rule.style
    .map((prop) => [prop, live.getPropertyValue(prop), live.getPropertyPriority(prop)] as const)
    .filter(([, value]) => value !== "")
    .map(([prop, value, priority]) => `${prop}: ${value}${priority ? " !important" : ""};`);
  if (!carried.length) return;
  const own = (toEl.getAttribute("style") ?? "").trim();
  toEl.setAttribute("style", [own && !own.endsWith(";") ? `${own};` : own, ...carried].filter(Boolean).join(" "));
}

/**
 * A live overlay child whose id talos generated (the server renders none) gets
 * that id on its incoming counterpart: the n-th incoming child of the same tag,
 * the pairing the morph itself makes for unkeyed siblings. Covers the menu
 * button and popover hosts anywhere, and every child inside one of them
 * (trigger, menu, popover heading).
 */
function keepChildIds(el: Element, toEl: Element): void {
  const inside = el.closest(HOST_SELECTOR) !== null;
  let incoming: Map<string, Element[]> | null = null;
  const seen = new Map<string, number>();
  for (const child of el.children) {
    const n = seen.get(child.localName) ?? 0;
    seen.set(child.localName, n + 1);
    if (!child.id || !(inside || HOSTS.has(child.localName))) continue;
    if (!incoming) {
      incoming = new Map();
      for (const c of toEl.children) incoming.set(c.localName, [...(incoming.get(c.localName) ?? []), c]);
    }
    const twin = incoming.get(child.localName)?.[n];
    if (twin && !twin.hasAttribute("id")) twin.setAttribute("id", child.id);
  }
}
