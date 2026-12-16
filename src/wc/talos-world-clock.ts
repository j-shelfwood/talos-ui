/**
 * <talos-world-clock> — local times across cities on one scale: a row per
 * time zone, each a 24-hour strip of its own local hours (night hatched, local
 * midnight marked) laid on one shared time axis, with one cursor through all
 * of them. Move the cursor and every row reads the same instant in its own
 * local time, which is how a meeting slot across cities is found.
 *
 *   <talos-world-clock zones="Europe/Amsterdam America/New_York Asia/Tokyo" label="Ops desks"></talos-world-clock>
 *   clock.zones = [{ zone: "Asia/Kolkata", label: "Bengaluru" }, …];
 *
 * Without `value` the cursor is now and follows the clock (one wake at each
 * minute boundary). Keys (focus on the scale, an APG slider): Left/Right 15
 * minutes, PageUp/PageDown or the −1h/+1h buttons an hour, Home or the Now
 * button back to now. Dragging the scale moves the time under the cursor.
 *
 * Attributes:
 *   zones        IANA zones, space or comma separated; label = the city part
 *   value        the instant: epoch ms or ISO 8601 (reflects on a user move;
 *                absent = now)
 *   span         hours shown across the scale, 6..48           (default 24) (range 6..48 step 1)
 *   label        caption and accessible name
 *   locale       time formatting (12/24 hour follows it)
 *   state, updated-at, stale-after   the data state (state.ts)
 *
 * Property: .zones — [{ zone, label? }]; .value (epoch ms | null).
 * Events:   talos:change { value } after a user move, value = epoch ms, null
 *           for "now" (bubbling, composed).
 * Parts:    scale, row, city, strip, cursor, time, offset, earlier, later, now, caption.
 */
import { num, upgradeProps } from "./bands";
import { elementBase } from "./base";
import { NO_DATA, coord, formatPlain, localeOf } from "./format";
import { MEDIA_BUTTON_CSS } from "./media";
import { STATE_ATTRS, parseTime, releaseState, stateNote, syncState } from "./state";
import { clamp } from "../util";

export interface ClockZone {
  zone: string;
  label?: string;
}

/** Most rows drawn. */
export const MAX_ZONES = 24;

const MIN = 60_000;
const HOUR = 60 * MIN;
const STEP = 15 * MIN;

const partsCache = new Map<string, Intl.DateTimeFormat | null>();

/** The formatter that reads wall-clock fields in `zone`; null for an unknown zone. */
function fieldsOf(zone: string): Intl.DateTimeFormat | null {
  if (!partsCache.has(zone)) {
    try {
      partsCache.set(zone, new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
      }));
    } catch {
      partsCache.set(zone, null);
    }
  }
  return partsCache.get(zone)!;
}

/** Minutes `zone` is ahead of UTC at instant `t`; null for an unknown zone. */
export function zoneOffset(zone: string, t: number): number | null {
  const f = fieldsOf(zone);
  if (!f) return null;
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(t)) if (part.type !== "literal") p[part.type] = Number(part.value);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(t / MIN) * MIN) / MIN);
}

/** The city part of an IANA zone: "America/New_York" → "New York". */
export function cityOf(zone: string): string {
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

/** "UTC+5:30" style offset label; `digits` writes the numbers (the element's locale). */
export function offsetLabel(minutes: number, digits: (n: number, pad?: number) => string = (n, pad = 1) => String(n).padStart(pad, "0")): string {
  const sign = minutes < 0 ? "−" : "+";
  const a = Math.abs(minutes);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `UTC${sign}${digits(h)}${m ? `:${digits(m, 2)}` : ""}`;
}

export class TalosWorldClock extends elementBase() {
  static get observedAttributes() {
    return ["zones", "value", "span", "label", "locale", ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private scale: HTMLElement;
  private rows: HTMLElement;
  private caption: HTMLElement;
  private _zones: ClockZone[] | null = null;
  private wake: ReturnType<typeof setTimeout> | null = null;
  private drag: { x: number; t: number; id: number } | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          display: block;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-text-primary, #e7e9ec);
          --_row: 2.25rem;
          --_city: 7.5rem;
          --_read: 7rem;
        }
        :host([hidden]) { display: none; }
        .head { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem; }
        .caption {
          flex: 1;
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .scale { position: relative; outline: none; cursor: ew-resize; touch-action: pan-y; user-select: none; }
        .scale:focus-visible { box-shadow: 0 0 0 1px var(--talos-focus-ring, #fff); }
        .row {
          display: grid;
          grid-template-columns: var(--_city) 1fr var(--_read);
          align-items: stretch;
          height: var(--_row);
          border-bottom: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
        }
        .city, .read { display: flex; flex-direction: column; justify-content: center; padding: 0 0.5rem; min-width: 0; }
        .city { font-size: calc(0.72rem * var(--talos-type-scale, 1)); letter-spacing: var(--talos-tracking-hud-tight, 0.08em); text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .read { align-items: flex-end; }
        .time { font-size: calc(0.95rem * var(--talos-type-scale, 1)); font-weight: 300; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .offset { font-size: calc(0.58rem * var(--talos-type-scale, 1)); letter-spacing: 0.06em; color: var(--talos-text-tertiary, hsl(0 0% 52%)); white-space: nowrap; }
        .strip { position: relative; overflow: hidden; background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.05); }
        .night {
          position: absolute; top: 0; bottom: 0;
          background-image: repeating-linear-gradient(135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.08) 0 2px, transparent 2px 6px);
          background-color: hsl(var(--talos-background-hsl, 0 0% 0%) / 0.55);
        }
        .tick, .hour { z-index: 1; }
        .tick { position: absolute; bottom: 0; width: 1px; height: 30%; background: var(--talos-edge-default, hsl(0 0% 100% / 0.36)); }
        .tick[data-major] { height: 100%; background: var(--talos-edge-strong, hsl(0 0% 100% / 0.55)); }
        .hour {
          position: absolute; top: 0.15rem; transform: translateX(-50%);
          font-size: calc(0.55rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
          white-space: nowrap;
        }
        .hour[data-major] { color: var(--talos-text-primary, #e7e9ec); transform: none; padding-left: 0.2rem; }
        .missing { position: absolute; inset: 0; display: grid; place-items: center; font-size: 0.6rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--talos-text-tertiary, hsl(0 0% 52%)); }
        .cursor {
          position: absolute;
          top: 0;
          bottom: 0;
          left: calc(var(--_city) + (100% - var(--_city) - var(--_read)) / 2);
          width: 1px;
          background: var(--talos-foreground, #fff);
          pointer-events: none;
        }
        .cursor::before {
          content: "";
          position: absolute;
          top: -4px;
          left: -4px;
          border: 4px solid transparent;
          border-top-color: var(--talos-foreground, #fff);
        }
        .empty { padding: 0.75rem 0; color: var(--talos-text-tertiary, hsl(0 0% 52%)); }
        ${MEDIA_BUTTON_CSS}
        @media (forced-colors: active) {
          .cursor { background: Highlight; }
          .night { background: GrayText; forced-color-adjust: none; }
          .tick, .tick[data-major] { background: CanvasText; }
          .scale:focus-visible { outline: 2px solid Highlight; }
        }
      </style>
      <div class="head">
        <span class="caption" part="caption"></span>
        <button class="btn" part="earlier" type="button" aria-label="One hour earlier">&minus;1h</button>
        <button class="btn" part="now" type="button">Now</button>
        <button class="btn" part="later" type="button" aria-label="One hour later">+1h</button>
      </div>
      <div class="scale" part="scale" tabindex="0"><div class="rows"></div><div class="cursor" part="cursor"></div></div>`;
    this.scale = this.root.querySelector(".scale")!;
    this.rows = this.root.querySelector(".rows")!;
    this.caption = this.root.querySelector(".caption")!;
    this.root.querySelector('[part="earlier"]')!.addEventListener("click", () => this.move(-HOUR));
    this.root.querySelector('[part="later"]')!.addEventListener("click", () => this.move(HOUR));
    this.root.querySelector('[part="now"]')!.addEventListener("click", () => this.commit(null));
    this.scale.addEventListener("keydown", this.onKeydown);
    this.scale.addEventListener("pointerdown", this.onPointerDown);
    this.scale.addEventListener("pointermove", this.onPointerMove);
    this.scale.addEventListener("pointerup", this.onPointerUp);
    this.scale.addEventListener("pointercancel", this.onPointerUp);
  }

  connectedCallback(): void {
    upgradeProps(this, ["zones", "value"]);
    this.render();
  }

  disconnectedCallback(): void {
    if (this.wake) clearTimeout(this.wake);
    this.wake = null;
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get zones(): ClockZone[] {
    const list = this._zones ?? (this.getAttribute("zones") ?? "").split(/[\s,]+/).filter(Boolean).map((zone) => ({ zone }));
    return list.slice(0, MAX_ZONES);
  }
  set zones(v: ClockZone[] | null) {
    this._zones = Array.isArray(v) ? v.filter((z) => z && typeof z.zone === "string") : null;
    if (this.isConnected) this.render();
  }

  /** The instant under the cursor as epoch ms; null when it follows now. */
  get value(): number | null {
    return parseTime(this.getAttribute("value"));
  }
  set value(v: number | string | Date | null) {
    if (v === null || v === undefined || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v instanceof Date ? v.getTime() : v));
  }

  /** The instant the scale is centred on. */
  private instant(): number {
    return this.value ?? Date.now();
  }

  private span(): number {
    return clamp(num(this, "span", 24), 6, 48) * HOUR;
  }

  private move(delta: number): void {
    this.commit(Math.round((this.instant() + delta) / STEP) * STEP);
  }

  private commit(t: number | null): void {
    if (t === this.value) return;
    this.value = t;
    this.dispatchEvent(new CustomEvent("talos:change", { detail: { value: t }, bubbles: true, composed: true }));
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d: Record<string, number> = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: HOUR, PageDown: -HOUR };
    if (e.key in d) this.move(d[e.key]);
    else if (e.key === "Home") this.commit(null);
    else return;
    e.preventDefault();
  };

  private stripWidth(): number {
    const strip = this.rows.querySelector<HTMLElement>(".strip");
    return strip?.getBoundingClientRect().width ?? 0;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button > 0 || (e.target as Element).closest?.("button")) return;
    this.drag = { x: e.clientX, t: this.instant(), id: e.pointerId };
    this.scale.setPointerCapture?.(e.pointerId);
    this.scale.focus({ preventScroll: true });
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    const w = this.stripWidth();
    if (!w) return;
    // Dragging the scale left brings later hours under the cursor.
    const t = this.drag.t - ((e.clientX - this.drag.x) / w) * this.span();
    this.commit(Math.round(t / STEP) * STEP);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.drag) return;
    this.scale.releasePointerCapture?.(e.pointerId);
    this.drag = null;
  };

  /** One wake at the next minute boundary while following now. */
  private armWake(): void {
    if (this.wake) clearTimeout(this.wake);
    this.wake = null;
    if (this.value !== null || !this.isConnected || !this.zones.length) return;
    this.wake = setTimeout(() => this.render(), MIN - (Date.now() % MIN) + 50);
  }

  /** An integer in the element's locale digits, zero-padded to `pad`. */
  private digits(n: number, pad = 1): string {
    return formatPlain(this, n, { minimumIntegerDigits: pad, maximumFractionDigits: 0, useGrouping: false });
  }

  private timeText(t: number, zone: string, withDay = false): string {
    return new Intl.DateTimeFormat(localeOf(this), { timeZone: zone, hour: "numeric", minute: "2-digit", ...(withDay ? { weekday: "short" } : {}) }).format(t);
  }

  private render(): void {
    const zones = this.zones;
    const hasData = zones.length > 0;
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const t = this.instant();
    const span = this.span();
    const t0 = t - span / 2;
    const pct = (x: number) => `${coord(((x - t0) / span) * 100, 3)}%`;
    const home = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const homeDay = zoneOffset(home, t) ?? 0;
    const read: string[] = [];

    if (!hasData) {
      this.rows.innerHTML = `<div class="empty">${NO_DATA}</div>`;
    } else {
      this.rows.replaceChildren(
        ...zones.map(({ zone, label: own }) => {
          const name = own || cityOf(zone);
          const row = document.createElement("div");
          row.className = "row";
          row.setAttribute("part", "row");
          const off = zoneOffset(zone, t);
          const city = Object.assign(document.createElement("div"), { className: "city", textContent: name });
          city.setAttribute("part", "city");
          const strip = Object.assign(document.createElement("div"), { className: "strip" });
          strip.setAttribute("part", "strip");
          const readEl = Object.assign(document.createElement("div"), { className: "read" });
          if (off === null) {
            strip.innerHTML = `<span class="missing">unknown zone</span>`;
            readEl.innerHTML = `<span class="time" part="time">${NO_DATA}</span>`;
            read.push(`${name} unknown`);
          } else {
            const parts: Node[] = [];
            // Local hour boundaries across the window, each with the offset in force there.
            // Start one hour early so the partial hour at the left edge is shaded too.
            let h = Math.ceil((t0 + off * MIN) / HOUR) * HOUR - off * MIN - HOUR;
            const end = t0 + span;
            for (let lastLocalHour = -1; h < end; h += HOUR) {
              const o = zoneOffset(zone, h) ?? off;
              const at = Math.round((h + o * MIN) / HOUR) * HOUR - o * MIN;
              const local = new Date(at + o * MIN).getUTCHours();
              if (local === lastLocalHour) continue;
              lastLocalHour = local;
              if (local < 6 || local >= 18) {
                const seg = document.createElement("span");
                seg.className = "night";
                seg.style.left = pct(at);
                seg.style.width = `${coord((HOUR / span) * 100, 3)}%`;
                parts.push(seg);
              }
              if (at < t0) continue;
              const tick = document.createElement("span");
              tick.className = "tick";
              tick.style.left = pct(at);
              if (local === 0) tick.setAttribute("data-major", "");
              parts.push(tick);
              if (local === 0 || local % 6 === 0) {
                const lbl = document.createElement("span");
                lbl.className = "hour";
                lbl.style.left = pct(at);
                if (local === 0) {
                  lbl.setAttribute("data-major", "");
                  lbl.textContent = new Intl.DateTimeFormat(localeOf(this), { timeZone: zone, weekday: "short", day: "numeric" }).format(at);
                } else {
                  lbl.textContent = this.digits(local);
                }
                parts.push(lbl);
              }
            }
            strip.replaceChildren(...parts);
            const dayShift = Math.floor((t + off * MIN) / (24 * HOUR)) - Math.floor((t + homeDay * MIN) / (24 * HOUR));
            const text = this.timeText(t, zone);
            readEl.innerHTML = `<span class="time" part="time"></span><span class="offset" part="offset"></span>`;
            readEl.querySelector(".time")!.textContent = text;
            readEl.querySelector(".offset")!.textContent = `${offsetLabel(off, (n, pad) => this.digits(n, pad))}${dayShift ? ` · ${dayShift > 0 ? "+" : "−"}${Math.abs(dayShift)}d` : ""}`;
            read.push(`${name} ${this.timeText(t, zone, dayShift !== 0)}`);
          }
          row.append(city, strip, readEl);
          return row;
        }),
      );
    }

    const s = this.scale;
    s.setAttribute("role", "slider");
    s.setAttribute("aria-label", label ?? "World clock");
    s.setAttribute("aria-valuemin", String(Math.round((t - span) / MIN)));
    s.setAttribute("aria-valuemax", String(Math.round((t + span) / MIN)));
    s.setAttribute("aria-valuenow", String(Math.round(t / MIN)));
    s.setAttribute("aria-valuetext", (hasData ? read.join(", ") : "no zones") + (this.value === null ? ", now" : "") + stateNote(this));
    this.toggleAttribute("data-now", this.value === null);
    this.armWake();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-world-clock": TalosWorldClock;
  }
}
