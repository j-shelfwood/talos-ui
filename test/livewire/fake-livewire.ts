/**
 * A stand-in for the Livewire 4 global, for tests: its hook registry (`hook`
 * returns the unsubscribe, as js/hooks.js `on` does) and its morph, which is
 * `@alpinejs/morph` (the version Livewire 4.4.10 bundles, 3.17.5) driven by a
 * copy of Livewire's `getMorphConfig`: elements are keyed by `wire:id`, then
 * `wire:key`, then `id`, and every patched element fires `morph.updating`
 * {el, toEl, skip, childrenOnly, skipChildren, skipUntil} before its attributes
 * are patched. The incoming tree is built the way Livewire's `morph()` builds
 * it: parsed into a detached element named like the live element's parent.
 */
/// <reference path="./alpinejs-morph.d.ts" />
import morphPlugin from "@alpinejs/morph";

type Payload = { el: Element; toEl: Element } & Record<string, unknown>;
type Callback = (payload: Payload) => unknown;
type Morph = (from: Element, to: Element, options: Record<string, unknown>) => void;
type Flags = { __livewire_ignore?: boolean; __livewire_ignore_self?: boolean; __livewire_ignore_children?: boolean };

export interface FakeLivewire {
  hook(name: string, callback: Callback): () => void;
  /** How many callbacks are registered for `name`. */
  count(name: string): number;
  /** Fire `morph.updating` for one live/incoming pair, as Livewire does before patching it. */
  updating(el: Element, toEl: Element): void;
  /** Morph `el` to `html` the way a Livewire 4 component update does. */
  morph(el: Element, html: string): void;
}

export function fakeLivewire(): FakeLivewire {
  const listeners: Record<string, Callback[]> = {};
  const alpine: { morph?: Morph } = {};
  morphPlugin(alpine);
  const trigger = (name: string, payload: Record<string, unknown>) => {
    for (const cb of listeners[name] ?? []) cb(payload as Payload);
  };
  const isElement = (el: Node) => typeof (el as Element).hasAttribute === "function";
  const noop = () => {};

  return {
    hook(name, callback) {
      (listeners[name] ??= []).push(callback);
      return () => {
        listeners[name] = (listeners[name] ?? []).filter((c) => c !== callback);
      };
    },
    count: (name) => (listeners[name] ?? []).length,
    updating: (el, toEl) => trigger("morph.updating", { el, toEl, skip: noop, childrenOnly: noop, skipChildren: noop, skipUntil: noop }),
    morph(el, html) {
      const wrapper = document.createElement(el.parentElement?.localName ?? "div");
      wrapper.innerHTML = html;
      const to = wrapper.firstElementChild!;
      alpine.morph!(el, to, {
        updating: (from: Element, toEl: Element, childrenOnly: () => void, skip: () => void, skipChildren: () => void, skipUntil: () => void) => {
          if (!isElement(from)) return;
          trigger("morph.updating", { el: from, toEl, skip, childrenOnly, skipChildren, skipUntil });
          const f = from as Element & Flags;
          if (f.__livewire_ignore === true) return skip();
          if (f.__livewire_ignore_self === true) childrenOnly();
          if (f.__livewire_ignore_children === true) return skipChildren();
        },
        updated: (from: Element) => {
          if (isElement(from)) trigger("morph.updated", { el: from });
        },
        key: (node: Element) => {
          if (!isElement(node)) return;
          return node.hasAttribute("wire:id") ? node.getAttribute("wire:id") : node.hasAttribute("wire:key") ? node.getAttribute("wire:key") : node.id;
        },
        lookahead: false,
      });
    },
  };
}
