/**
 * The data-state contract shared by every instrument: whether the reading on
 * the glass is live, still loading, stale, offline or absent.
 *
 * Attributes (on every instrument):
 *   state        {"live" | "loading" | "stale" | "offline" | "unknown"}
 *                data state of the reading                       (default live)
 *   updated-at   when the reading was taken: ISO 8601 or epoch ms
 *   stale-after  seconds after `updated-at` at which the reading turns stale
 *                (range 0..3600 step 5)
 *
 * Effective state, first match wins: an explicit loading/stale/offline/unknown
 * `state`; `unknown` when the component reports no data (a missing or
 * non-finite value); `stale` when `updated-at` is older than `stale-after`;
 * else `live`.
 *
 * The host reflects it as `data-state` (CSS hook) and `aria-busy="true"` while
 * loading. Stale shows the reading's age (`12s`, `4m`, `2h`) in `part="age"`.
 * Rendering: loading hatches the host, stale and offline dim it, and offline,
 * loading and unknown suppress the band colour (the band tokens read
 * --talos-text-tertiary). The age of every stale-capable instrument on the
 * page is kept current by ONE 1 Hz timer, running only while a connected
 * element has `stale-after`.
 *
 * Components call {@link syncState} at the top of each full render (before any
 * aria write, so the label can carry the state) and {@link releaseState} on
 * disconnect. Nothing else in src/wc parses these attributes.
 */

export type DataState = "live" | "loading" | "stale" | "offline" | "unknown";

/** The attributes this module reads; every instrument observes them. */
export const STATE_ATTRS = ["state", "updated-at", "stale-after"] as const;

const EXPLICIT: ReadonlySet<string> = new Set(["loading", "stale", "offline", "unknown"]);

/** `updated-at` as epoch ms: a number is epoch ms, anything else goes through Date.parse. */
export function parseTime(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const t = /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

/** Seconds of `stale-after`, or null when absent or not a non-negative number. */
function staleAfter(el: Element): number | null {
  const v = parseFloat(el.getAttribute("stale-after") ?? "");
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/** The age caption: whole seconds under a minute, then minutes, hours, days. */
export function ageText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** The effective data state of `el` (see the module comment for the order). */
export function dataState(el: Element, hasData = true, now = Date.now()): DataState {
  const explicit = (el.getAttribute("state") ?? "").trim().toLowerCase();
  if (EXPLICIT.has(explicit)) return explicit as DataState;
  if (!hasData) return "unknown";
  const after = staleAfter(el);
  const at = parseTime(el.getAttribute("updated-at"));
  if (after !== null && at !== null && now - at > after * 1000) return "stale";
  return "live";
}

/** Whether a band colour may show in this state (not offline, loading or unknown). */
export function bandShown(state: DataState): boolean {
  return state === "live" || state === "stale";
}

/** The aria suffix for the host's reflected state: ", loading" / ", stale" / ", offline". */
export function stateNote(el: Element): string {
  const s = el.getAttribute("data-state");
  return s === "loading" || s === "stale" || s === "offline" ? `, ${s}` : "";
}

export const STATE_CSS = /* css */ `
  :host([data-state="loading"]) {
    background-image: repeating-linear-gradient(
      135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.07) 0 2px, transparent 2px 7px);
  }
  :host([data-state="loading"]),
  :host([data-state="offline"]),
  :host([data-state="unknown"]) {
    --_nominal: var(--talos-text-tertiary, hsl(0 0% 52%));
    --_warning: var(--talos-text-tertiary, hsl(0 0% 52%));
    --_critical: var(--talos-text-tertiary, hsl(0 0% 52%));
  }
  :host([data-state="loading"]),
  :host([data-state="offline"]) {
    --talos-foreground: var(--talos-text-tertiary, hsl(0 0% 52%));
    --talos-muted-foreground: var(--talos-text-tertiary, hsl(0 0% 52%));
  }
  :host([data-state="stale"]) { opacity: 0.55; }
  [part~="age"] {
    font-family: var(--talos-font-mono, ui-monospace, monospace);
    font-size: calc(0.5rem * var(--talos-type-scale, 1));
    line-height: 1;
    letter-spacing: 0.08em;
    color: var(--talos-text-tertiary, hsl(0 0% 52%));
  }
  [part~="age"][hidden] { display: none; }`;

let sheet: CSSStyleSheet | null | undefined;

/** Attach STATE_CSS to a shadow root once: a shared constructable sheet where
 *  the engine has one, else a <style> element. */
const styled = new WeakSet<ShadowRoot>();
function ensureStyle(root: ShadowRoot): void {
  if (styled.has(root)) return;
  styled.add(root);
  if (sheet === undefined) {
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(STATE_CSS);
    } catch {
      sheet = null;
    }
  }
  if (sheet && Array.isArray(root.adoptedStyleSheets)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return;
  }
  const style = document.createElement("style");
  style.setAttribute("data-talos-state", "");
  style.textContent = STATE_CSS;
  root.appendChild(style);
}

const ages = new WeakMap<ShadowRoot, HTMLElement>();
function ageNode(root: ShadowRoot): HTMLElement {
  let node = ages.get(root);
  if (!node || node.parentNode !== root) {
    node = node ?? document.createElement("span");
    node.setAttribute("part", "age");
    node.setAttribute("aria-hidden", "true");
    root.appendChild(node);
    ages.set(root, node);
  }
  return node;
}

interface Tracked {
  root: ShadowRoot;
  hasData: boolean;
  rerender?: () => void;
  last: DataState;
}

const tracked = new Map<HTMLElement, Tracked>();
let timer: ReturnType<typeof setInterval> | null = null;

/** Whether the shared 1 Hz stale timer is running (for tests and debugging). */
export function stateTimerRunning(): boolean {
  return timer !== null;
}

function startTimer(): void {
  if (timer === null && tracked.size > 0) timer = setInterval(tick, 1000);
}

function stopTimerIfIdle(): void {
  if (timer !== null && tracked.size === 0) {
    clearInterval(timer);
    timer = null;
  }
}

function tick(): void {
  const now = Date.now();
  for (const [el, t] of tracked) {
    if (!el.isConnected) {
      tracked.delete(el);
      continue;
    }
    const next = dataState(el, t.hasData, now);
    if (next !== t.last) {
      if (t.rerender) t.rerender();
      else syncState(el, t.root, { hasData: t.hasData });
    } else if (next === "stale") {
      paintAge(el, t.root, next, now);
    }
  }
  stopTimerIfIdle();
}

function paintAge(el: HTMLElement, root: ShadowRoot, state: DataState, now: number): void {
  const at = parseTime(el.getAttribute("updated-at"));
  const show = state === "stale" && at !== null;
  const existing = ages.get(root);
  if (!show && !existing) return;
  const node = ageNode(root);
  node.hidden = !show;
  node.textContent = show ? ageText(now - at!) : "";
}

export interface SyncOptions {
  /** False when the component has no reading to show (→ `unknown`). Default true. */
  hasData?: boolean;
  /** Full re-render, called by the shared timer when the state flips (live → stale). */
  rerender?: () => void;
}

/**
 * Resolve, reflect and track the element's data state. Call at the top of a
 * full render; returns the effective state.
 */
export function syncState(el: HTMLElement, root: ShadowRoot, opts: SyncOptions = {}): DataState {
  const hasData = opts.hasData ?? true;
  const now = Date.now();
  const state = dataState(el, hasData, now);

  if (el.getAttribute("data-state") !== state) el.setAttribute("data-state", state);
  if (state === "loading") el.setAttribute("aria-busy", "true");
  else if (el.hasAttribute("aria-busy")) el.removeAttribute("aria-busy");
  if (state !== "live") ensureStyle(root);
  paintAge(el, root, state, now);

  if (el.isConnected && staleAfter(el) !== null) {
    tracked.set(el, { root, hasData, rerender: opts.rerender, last: state });
    startTimer();
  } else if (tracked.delete(el)) {
    stopTimerIfIdle();
  }
  return state;
}

/** Stop tracking a disconnected element; stops the shared timer when none remain. */
export function releaseState(el: HTMLElement): void {
  if (tracked.delete(el)) stopTimerIfIdle();
}
