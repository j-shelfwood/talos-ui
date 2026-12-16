/**
 * Declarative sound: `bindSounds(root)` plays cues for markup and for the
 * talos:* events components already fire, through one set of delegated
 * listeners on `root`. Opt-in: nothing plays until it is called, and every cue
 * still passes the kit's gates (on, unlocked, visible).
 *
 *   <button data-talos-sound="send">Send</button>
 *   <input data-talos-sound="type">                     (a varied key per input event)
 *   <input type="checkbox" data-talos-sound="toggle">   (toggle-on / toggle-off by state)
 *   <li draggable="true" data-talos-sound="drag">        (lift on dragstart, drop on dragend)
 *
 * The attribute takes a cue name, or `toggle`, `drag`, `none`. Form fields
 * play on `change` (`type` on `input`), other elements on `click`. With
 * `events: true` the talos:* events in EVENT_CUES play their cue as well (pass
 * a map to override or extend it); an event whose path crosses an element with
 * `data-talos-sound="none"` stays silent.
 */
import { isCue, type CueName } from "./cues";
import type { SoundKit } from "./kit";

/** The talos:* events mapped to a cue when `events` is on. talos:change with a boolean `checked` plays toggle-on/off. */
export const EVENT_CUES: Readonly<Record<string, CueName>> = {
  "talos:open": "open",
  "talos:close": "close",
  "talos:select": "select",
  "talos:change": "click",
  "talos:confirm": "hold-finish",
  "talos:cancel": "hold-cancel",
  "talos:delete": "delete",
  "talos:done": "success",
  "talos:failed": "error",
  "talos:complete": "success",
};

export interface BindOptions {
  /** Map talos:* events to cues: true for EVENT_CUES, or a map merged over it. Default off. */
  events?: boolean | Record<string, CueName>;
}

type Root = Document | Element | ShadowRoot;

const FIELD = "input, select, textarea";

function marked(e: Event): Element | null {
  const t = e.composedPath()[0] ?? e.target;
  return t instanceof Element ? t.closest("[data-talos-sound]") : null;
}

function isOn(el: Element): boolean {
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) return el.checked;
  const aria = el.getAttribute("aria-pressed") ?? el.getAttribute("aria-checked");
  if (aria !== null) return aria === "true";
  return el.hasAttribute("checked") || (el as { checked?: unknown }).checked === true;
}

/** A mapped event stays silent when marked `none`, or when it comes from the sound toggle (which plays its own cue). */
function muted(e: Event): boolean {
  return e.composedPath().some((n) => n instanceof Element && (n.getAttribute("data-talos-sound") === "none" || n.localName === "talos-sound-toggle"));
}

/** Bind cues on `root` (default the document) for `kit`; returns the unbind. */
export function bindSounds(kit: SoundKit, root: Root = document, opts: BindOptions = {}): () => void {
  const off: Array<() => void> = [];
  const on = (type: string, fn: (e: Event) => void) => {
    root.addEventListener(type, fn);
    off.push(() => root.removeEventListener(type, fn));
  };
  const play = (e: Event, name: CueName) => {
    if (e.isTrusted && kit.enabled) kit.unlock();
    kit.play(name);
  };

  /** Play the cue the marked element declares, when `pick` says this event is the one it plays on. */
  const declared = (e: Event, pick: (cue: string, el: Element) => CueName | null) => {
    const el = marked(e);
    const cue = el && pick(el.getAttribute("data-talos-sound") ?? "", el);
    if (cue) play(e, cue);
  };
  const named = (cue: string): CueName | null => (isCue(cue) ? cue : null);
  const pressed = (cue: string, el: Element): CueName | null => (cue === "toggle" ? (isOn(el) ? "toggle-on" : "toggle-off") : named(cue));
  const isField = (el: Element) => el.matches(FIELD);

  on("click", (e) => declared(e, (cue, el) => (isField(el) || cue === "type" ? null : pressed(cue, el))));
  on("change", (e) => declared(e, (cue, el) => (isField(el) && cue !== "type" ? pressed(cue, el) : null)));
  on("input", (e) => declared(e, (cue) => (cue === "type" ? "type" : null)));
  on("dragstart", (e) => declared(e, (cue) => (cue === "drag" ? "lift" : null)));
  on("dragend", (e) => declared(e, (cue) => (cue === "drag" ? "drop" : null)));

  if (opts.events) {
    const map = { ...EVENT_CUES, ...(opts.events === true ? {} : opts.events) };
    for (const [type, cue] of Object.entries(map)) {
      on(type, (e) => {
        if (muted(e)) return;
        const checked = (e as CustomEvent).detail?.checked;
        play(e, type === "talos:change" && typeof checked === "boolean" ? (checked ? "toggle-on" : "toggle-off") : cue);
      });
    }
  }
  return () => off.splice(0).forEach((fn) => fn());
}
