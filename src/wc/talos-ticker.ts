/**
 * <talos-ticker> — a live event stream. Where <talos-trend> is a moving window
 * over a CONTINUOUS value, this is the discrete sibling: a scrolling log of
 * timestamped events where SEVERITY is the colour and ARRIVAL is the motion
 * (PHILOSOPHY.md, principle 3 — "motion is telemetry, not transition"). A new
 * row sliding in IS an event happening; the scroll is the data advancing, not a
 * decorative reveal. The CSS `.talos-log` is the static markup for this signal;
 * <talos-ticker> is its live instrument — you push() events and the newest
 * arrives at the top while the oldest falls off a fixed window.
 *
 * Form encodes function:
 *   - ORDER   newest at the top; the stack is recency, top-down.
 *   - COLOUR  each row's severity dot is its band (nominal/warning/critical),
 *             the same three health tokens every instrument shares — colour IS
 *             the severity, not a label you have to read.
 *   - LIVE    push(event) appends and the window scrolls; read it twice while a
 *             system runs and the log differs.
 *
 * Honest motion: every arrived event is fully present in the static frame — the
 * entrance is a one-shot fade/slide that gates on prefers-reduced-motion (no
 * slide, the row simply appears). Nothing about the data hides until it animates.
 *
 * This is the ONE instrument where `aria-live` is genuinely correct: the host is
 * a `role="log"`, `aria-live="polite"`, `aria-relevant="additions"` region, so a
 * screen reader announces each new event exactly as the sighted eye sees it
 * arrive — the announcement is the telemetry, not chrome.
 *
 * Attributes (reactive, getter observedAttributes):
 *   cap      max rows retained/shown, 1..MAX_CAP
 *            (default 8) (range 1..32 step 1)
 *   label    caption (optional)
 *   duration row slide-in ms; absent: the shared ease (range 0..2000 step 50)
 *
 * Severity is per-event (a `level` field), not an attribute — so warn/crit
 * thresholds don't apply here. Levels take the shared severity words
 * (nominal|warning|critical|idle, short forms ok|warn|crit); a missing level is
 * nominal, an unknown one reads idle.
 *
 * Imperative API (primary — events are inherently imperative):
 *   el.push({ msg, level?, time? })  — prepend one row, drop the oldest past cap;
 *                                      existing rows stay the same nodes, so the
 *                                      log region announces only the addition.
 *   el.events = [ … ]                — seed/replace the whole window at once.
 */
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { BAND_TOKENS_CSS, num, upgradeProps, motionOff, severityOf, severityColor, type Severity } from "./bands";
import { elementBase } from "./base";

export interface TickerEvent {
  msg: string;
  level?: string;
  time?: string;
}

/** A missing level is a nominal event; any other word goes through the shared
 *  severity vocabulary, so an unknown level reads idle (bands.ts severityOf). */
function levelOf(level?: string): Severity {
  return level === undefined || level.trim() === "" ? "nominal" : severityOf(level);
}

/** A short HH:MM:SS stamp for events that arrive without their own `time`. */
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Upper bound on `cap`: one DOM row per retained event. */
export const MAX_CAP = 256;

export class TalosTicker extends elementBase() {
  static get observedAttributes() {
    return ["cap", "label", ...STATE_ATTRS, "static", "duration"];
  }

  private root: ShadowRoot;
  private caption!: HTMLElement;
  private list!: HTMLElement;

  private buf: TickerEvent[] = [];

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.08));

          display: inline-flex;
          flex-direction: column;
          gap: 0.3rem;
          min-width: 14rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        .caption {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        .list {
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        .row {
          display: grid;
          grid-template-columns: auto auto 1fr;
          align-items: baseline;
          gap: 0.5rem;
          padding: 0.18rem 0;
          border-top: 1px solid var(--_edge);
          font-size: calc(0.74rem * var(--talos-type-scale, 1));
          line-height: 1.3;
        }
        .row:first-child { border-top: 0; }
        .time {
          font-variant-numeric: tabular-nums;
          font-size: calc(0.66rem * var(--talos-type-scale, 1));
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          letter-spacing: 0.04em;
        }
        /* Severity dot — colour IS the band. */
        .dot {
          width: 0.5rem;
          height: 0.5rem;
          border-radius: 50%;
          background: var(--_c, var(--_nominal));
          align-self: center;
          box-shadow: 0 0 0.3rem -0.05rem var(--_c, var(--_nominal));
        }
        .msg {
          color: var(--talos-foreground, #e7e9ec);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        /* Entrance: the row arriving IS the event. Gated for reduced-motion. */
        @keyframes arrive {
          from { opacity: 0; transform: translateY(-0.4rem); }
          to   { opacity: 1; transform: none; }
        }
        .row.arrive { animation: var(--talos-still, arrive var(--_dur, 220ms) ease-out); }
      </style>
      <span class="caption" part="caption"></span>
      <div class="list" part="list"></div>
    `;
    this.caption = this.root.querySelector(".caption")!;
    this.list = this.root.querySelector(".list")!;
  }

  private observer?: MutationObserver;

  connectedCallback(): void {
    // Live region — the one place aria-live is honest. Set on the host so the
    // whole instrument is the log; new rows are "additions" the AT announces.
    this.setAttribute("role", "log");
    this.setAttribute("aria-live", "polite");
    this.setAttribute("aria-relevant", "additions");

    upgradeProps(this, ["events"]);
    this.render();
    // Reactivity via a filtered MutationObserver (not attributeChangedCallback):
    // matches the rest of the library, and the filter excludes the role/aria-*
    // we write back onto the host so the observer never loops on its own writes.
    this.observer = new MutationObserver(() => this.render());
    this.observer.observe(this, { attributeFilter: TalosTicker.observedAttributes });
  }

  disconnectedCallback(): void {
    this.observer?.disconnect();
    releaseState(this);
  }

  /** Append one event and scroll the window. Preferred entry for streams. */
  push(event: TickerEvent): void {
    const cap = this.cap();
    // Newest at the top: unshift, then trim the tail past the cap.
    this.buf.unshift({
      msg: event.msg,
      level: event.level,
      time: event.time ?? stamp(),
    });
    while (this.buf.length > cap) this.buf.pop();
    const row = this.row(this.buf[0]);
    if (!motionOff(this)) row.classList.add("arrive");
    this.list.prepend(row);
    this.trim();
    this.syncData();
  }

  /** The window size in rows. */
  private cap(): number {
    return Math.min(MAX_CAP, Math.max(1, Math.floor(num(this, "cap", 8))));
  }

  /** Seed or replace the whole window at once (declarative-ish convenience). */
  set events(list: TickerEvent[]) {
    const cap = this.cap();
    // Caller order is oldest→newest; store newest-first and clamp to the window.
    this.buf = (Array.isArray(list) ? list : [])
      .map((e) => ({ msg: e.msg, level: e.level, time: e.time ?? stamp() }))
      .reverse()
      .slice(0, cap);
    this.list.replaceChildren(...this.buf.map((e) => this.row(e)));
    this.syncData();
  }

  get events(): TickerEvent[] {
    // Hand back oldest→newest, the order callers pushed in.
    return this.buf.slice().reverse();
  }

  /** Attribute change: caption, and a cap change can shrink the window. */
  private render(): void {
    this.syncData();
    const dur = num(this, "duration", NaN);
    if (Number.isFinite(dur)) this.style.setProperty("--_dur", `${Math.max(0, dur)}ms`);
    else this.style.removeProperty("--_dur");
    this.caption.textContent = this.getAttribute("label") ?? "";
    const cap = this.cap();
    if (this.buf.length > cap) this.buf.length = cap;
    this.trim();
  }

  /** An empty window is no data (unknown): like spark, matrix and histogram, an
   *  empty collection cannot tell a quiet stream from one that never connected.
   *  The first event, pushed or seeded, makes it live. */
  private syncData(): void {
    syncState(this, this.root, { hasData: this.buf.length > 0, rerender: () => this.render() });
  }

  /** Drop rendered rows past the retained window, oldest (bottom) first. */
  private trim(): void {
    while (this.list.children.length > this.buf.length) this.list.lastElementChild!.remove();
  }

  private row(e: TickerEvent): HTMLElement {
    const band = levelOf(e.level);

    const row = document.createElement("div");
    row.className = "row";
    row.setAttribute("part", "row");
    row.style.setProperty("--_c", severityColor(band));

    const time = document.createElement("span");
    time.className = "time";
    time.setAttribute("part", "time");
    time.textContent = e.time ?? "";

    const dot = document.createElement("span");
    dot.className = "dot";
    dot.setAttribute("part", "dot");
    dot.setAttribute("aria-hidden", "true");

    const msg = document.createElement("span");
    msg.className = "msg";
    msg.setAttribute("part", "msg");
    // Carry the severity into the announced text so the AT hears what the
    // eye reads as colour (the dot itself is decorative / aria-hidden).
    msg.textContent = band === "nominal" || band === "idle" ? e.msg : `${band.toUpperCase()}: ${e.msg}`;

    row.append(time, dot, msg);
    return row;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-ticker": TalosTicker;
  }
}
