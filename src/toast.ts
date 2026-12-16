/**
 * @j_shelfwood/talos-ui/toast — the queue for `.talos-toast` in a
 * `.talos-toast-region`: show a toast, dismiss it after a while (held while the
 * pointer or focus is on it), dismiss it by its close button or Esc, and keep
 * at most `max` on screen with the rest waiting their turn.
 *
 *   import { toast } from "@j_shelfwood/talos-ui/toast";
 *
 *   toast("Saved");
 *   toast({ title: "Deploy failed", body: "Step 3 of 5 exited 1.", tone: "critical", duration: 0 });
 *   const t = toast({ title: "Run archived", action: { label: "Undo", onClick: restore } });
 *   t.dismiss();
 *   await t.closed; // "timeout" | "dismiss" | "action" | "api"
 *
 * Region: the first `.talos-toast-region` in the document (render one where
 * the page wants toasts), else one appended to <body>. It is a polite live
 * region (aria-live, labelled "Notifications"), so each toast is read when it
 * enters; a critical toast is role="alert" and interrupts. Each tone carries a
 * glyph next to its colour (✓ ▲ ■ i).
 *
 * Toast: built from the options as text (never HTML). It fires talos:open when
 * shown and talos:close {reason} when it starts leaving, both composed and
 * bubbling, then leaves the DOM after its exit animation. Nothing touches the
 * DOM at import, so the module loads during SSR.
 */
import { PausableTimer } from "./wc/timer";

export type ToastTone = "nominal" | "success" | "warning" | "critical" | "danger" | "info";
export type ToastCloseReason = "timeout" | "dismiss" | "action" | "api";

export interface ToastOptions {
  title?: string;
  body?: string;
  tone?: ToastTone;
  /** ms on screen before it dismisses itself; 0 keeps it until dismissed. Default 5000. */
  duration?: number;
  /** One button in the toast; pressing it runs onClick and dismisses ("action"). */
  action?: { label: string; onClick: () => void };
  /** Show the close button. Default true. */
  dismissible?: boolean;
  /** Label of the close button. Default "Dismiss". */
  closeLabel?: string;
  /** How many toasts may show at once in the region; the rest queue. Default 3. */
  max?: number;
}

export interface ToastHandle {
  /** The `.talos-toast` element (in the DOM once it leaves the queue). */
  element: HTMLElement;
  dismiss(): void;
  /** Settles with the reason once the toast starts leaving. */
  closed: Promise<ToastCloseReason>;
}

const DEFAULT_DURATION_MS = 5000;
const DEFAULT_MAX = 3;
/** Upper bound on the exit animation; the toast leaves the DOM by then even without animationend. */
const LEAVE_MS = 1000;
const GLYPH: Record<string, string> = { nominal: "✓", success: "✓", warning: "▲", critical: "■", danger: "■", info: "i" };
const TONES: ReadonlySet<string> = new Set(Object.keys(GLYPH));

interface Entry {
  el: HTMLElement;
  opts: ToastOptions;
  timer: PausableTimer;
  close: (reason: ToastCloseReason) => void;
}

const queues = new WeakMap<HTMLElement, { shown: Set<Entry>; waiting: Entry[] }>();

/** The page's toast region, made a polite live region; created on <body> when the page has none. */
export function toastRegion(): HTMLElement {
  let region = document.querySelector<HTMLElement>(".talos-toast-region");
  if (!region) {
    region = document.createElement("div");
    region.className = "talos-toast-region";
    document.body.append(region);
  }
  if (!region.hasAttribute("aria-live")) region.setAttribute("aria-live", "polite");
  if (!region.hasAttribute("role")) region.setAttribute("role", "region");
  if (!region.hasAttribute("aria-label") && !region.hasAttribute("aria-labelledby")) region.setAttribute("aria-label", "Notifications");
  return region;
}

/** Show a toast (a string is its title). Returns its handle at once; it may wait in the queue first. */
export function toast(input: string | ToastOptions): ToastHandle {
  const opts: ToastOptions = typeof input === "string" ? { title: input } : input;
  const region = toastRegion();
  let queue = queues.get(region);
  if (!queue) {
    queue = { shown: new Set(), waiting: [] };
    queues.set(region, queue);
  }
  const el = build(opts);
  let resolve!: (r: ToastCloseReason) => void;
  const closed = new Promise<ToastCloseReason>((r) => (resolve = r));
  let done = false;
  const q = queue;
  const entry: Entry = {
    el,
    opts,
    timer: new PausableTimer(() => entry.close("timeout")),
    close: (reason) => {
      if (done) return;
      done = true;
      entry.timer.cancel();
      const waitingAt = q.waiting.indexOf(entry);
      if (waitingAt >= 0) q.waiting.splice(waitingAt, 1);
      resolve(reason);
      if (!el.isConnected) return;
      el.dispatchEvent(new CustomEvent("talos:close", { detail: { reason }, bubbles: true, composed: true }));
      leave(el, () => {
        q.shown.delete(entry);
        drain(region, q);
      });
    },
  };
  wire(entry);
  q.waiting.push(entry);
  drain(region, q);
  return { element: el, dismiss: () => entry.close("api"), closed };
}

/** Dismiss every toast in the region, shown and waiting. */
export function dismissAllToasts(): void {
  const region = document.querySelector<HTMLElement>(".talos-toast-region");
  const queue = region && queues.get(region);
  if (!queue) return;
  for (const e of [...queue.waiting, ...queue.shown]) e.close("api");
}

function drain(region: HTMLElement, q: { shown: Set<Entry>; waiting: Entry[] }): void {
  while (q.waiting.length) {
    const next = q.waiting[0];
    const max = Math.max(1, Math.round(next.opts.max ?? DEFAULT_MAX));
    if (q.shown.size >= max) return;
    q.waiting.shift();
    q.shown.add(next);
    region.append(next.el);
    next.el.dispatchEvent(new CustomEvent("talos:open", { detail: {}, bubbles: true, composed: true }));
    const duration = next.opts.duration ?? DEFAULT_DURATION_MS;
    if (duration > 0) next.timer.start(duration);
  }
}

function build(opts: ToastOptions): HTMLElement {
  const tone = opts.tone && TONES.has(opts.tone) ? opts.tone : null;
  const el = document.createElement("div");
  el.className = tone ? `talos-toast talos-toast--${tone}` : "talos-toast";
  if (tone === "critical" || tone === "danger") el.setAttribute("role", "alert");
  if (tone) el.append(part("span", "talos-toast__icon", GLYPH[tone], true));
  if (opts.title) el.append(part("div", "talos-toast__title", opts.title));
  if (opts.body) el.append(part("div", "talos-toast__body", opts.body));
  if (opts.action) {
    const actions = part("div", "talos-toast__actions", "");
    const b = part("button", "talos-button talos-button--xs talos-button--secondary talos-toast__action", opts.action.label) as HTMLButtonElement;
    b.type = "button";
    actions.append(b);
    el.append(actions);
  }
  if (opts.dismissible !== false) {
    const close = part("button", "talos-toast__close", "×") as HTMLButtonElement;
    close.type = "button";
    close.setAttribute("aria-label", opts.closeLabel ?? "Dismiss");
    el.append(close);
  }
  return el;
}

function part(tag: string, className: string, text: string, hidden = false): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  if (hidden) el.setAttribute("aria-hidden", "true");
  return el;
}

function wire(entry: Entry): void {
  const { el, timer, opts } = entry;
  el.addEventListener("pointerenter", () => timer.pause());
  el.addEventListener("pointerleave", () => {
    if (!el.contains(document.activeElement)) timer.resume();
  });
  el.addEventListener("focusin", () => timer.pause());
  el.addEventListener("focusout", (e) => {
    if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) && !el.matches(":hover")) timer.resume();
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && opts.dismissible !== false) {
      e.preventDefault();
      entry.close("dismiss");
    }
  });
  el.addEventListener("click", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest(".talos-toast__close")) entry.close("dismiss");
    else if (t?.closest(".talos-toast__action")) {
      opts.action?.onClick();
      entry.close("action");
    }
  });
}

/** Play the exit animation ([data-leaving]), then remove; at once when no animation runs. */
function leave(el: HTMLElement, after: () => void): void {
  let gone = false;
  const finish = () => {
    if (gone) return;
    gone = true;
    el.remove();
    after();
  };
  el.setAttribute("data-leaving", "");
  const name = typeof getComputedStyle === "function" ? getComputedStyle(el).animationName : "";
  if (!name || name === "none") return finish();
  el.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, LEAVE_MS);
}
