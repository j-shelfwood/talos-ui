/**
 * <talos-time-picker> — a time of day typed or stepped in segments (hour,
 * minute, and AM/PM where the locale counts 12 hours), each an APG
 * spinbutton. Valued as 24-hour `HH:MM` whatever it shows; form-associated.
 *
 *   <form>
 *     <talos-time-picker name="start" value="09:30" step="15" min="08:00" max="18:00" locale="en-US"></talos-time-picker>
 *   </form>
 *
 * Keys (focus on a segment): ArrowUp/ArrowDown one unit (the minute by
 * `step`; wrapping, and the hour carries into AM/PM), PageUp/PageDown the
 * hour by one or the minute by ten steps, Home/End the first/last of the
 * segment, digits type the segment and move on when it is complete,
 * A/P set AM/PM, ArrowLeft/ArrowRight the previous/next segment,
 * Backspace/Delete clear the time. On an empty picker the first step shows
 * `min` (or 00:00) without changing it further.
 *
 * Attributes:
 *   value        `HH:MM`, 24-hour (reflects); absent = no time
 *   step         minutes per minute step, 1–60   (default 1) (range 1..60 step 1)
 *   min, max     `HH:MM` bounds; outside is invalid (rangeUnderflow / rangeOverflow)
 *   hour-cycle   {"h12" | "h23" | "h11" | "h24"} 12- or 24-hour display; absent:
 *                the locale's
 *   locale       BCP 47 tag; else the nearest `lang`, else the browser's
 *   name         form field name
 *   label        accessible name of the group
 *   disabled     no input; segments out of the tab order (flag)
 *   required     no time is invalid (valueMissing) (flag)
 *
 * Property: el.value (string) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change (value "" when cleared).
 * Parts:    field, hour, minute, period, separator.
 *
 * Form-associated: submits `name=HH:MM`, resets to its first `value` attribute,
 * and a disabled fieldset disables it. Validity: valueMissing, badInput (not
 * `HH:MM`), rangeUnderflow, rangeOverflow, stepMismatch (minute off the step).
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { localeOf } from "./format";

type Segment = "hour" | "minute" | "period";

/** Minutes since midnight of `HH:MM`; null for anything else. */
export function parseClock(raw: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((raw ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** `HH:MM` of minutes since midnight (wrapped into the day). */
export function clockText(minutes: number): string {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Whether the locale counts the day in two 12-hour halves. */
export function usesTwelveHours(locale: string | undefined): boolean {
  try {
    const cycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
    return cycle === "h12" || cycle === "h11";
  } catch {
    return false;
  }
}

/** The locale's AM and PM words. */
function periodNames(locale: string | undefined): [string, string] {
  const at = (h: number) => {
    try {
      const parts = new Intl.DateTimeFormat(locale, { hour: "numeric", hourCycle: "h12", timeZone: "UTC" }).formatToParts(Date.UTC(2024, 0, 1, h));
      return parts.find((p) => p.type === "dayPeriod")?.value ?? (h < 12 ? "AM" : "PM");
    } catch {
      return h < 12 ? "AM" : "PM";
    }
  };
  return [at(9), at(21)];
}

export interface TimeChangeDetail {
  value: string;
}

export class TalosTimePicker extends FormControl {
  static get observedAttributes() {
    return ["value", "step", "min", "max", "hour-cycle", "locale", "label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private field: HTMLElement;
  private segs: Record<Segment, HTMLElement>;
  /** Digits typed into the focused segment so far. */
  private typed = "";

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_dim: var(--talos-text-tertiary, hsl(0 0% 100% / 0.5));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_on-bg: var(--talos-foreground, hsl(0 0% 100%));
          --_on-fg: var(--talos-background, hsl(0 0% 0%));
          --_cut: 8px;
          display: inline-block;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .field {
          display: inline-flex;
          align-items: center;
          gap: 1px;
          padding: 0.35rem 0.6rem;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image: linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut);
          background-position: 100% 0;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, 0 100%);
          font-size: calc(0.9rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          color: var(--_fg);
        }
        .field:focus-within { border-color: var(--_edge-strong); }
        .seg {
          min-width: 2ch;
          padding: 0.05rem 0.15rem;
          text-align: center;
          border-radius: var(--talos-radius-sm, 2px);
          caret-color: transparent;
          cursor: default;
        }
        .seg[data-empty] { color: var(--_dim); }
        .seg:focus { outline: none; background: var(--_on-bg); color: var(--_on-fg); }
        .seg[part~="period"] { margin-inline-start: 0.4rem; text-transform: uppercase; letter-spacing: var(--talos-tracking-hud-tight, 0.08em); }
        .seg[part~="period"][hidden] { display: none; }
        .sep { color: var(--_dim); }
        .field[aria-disabled="true"] { opacity: 0.45; }
        .field[data-invalid] { border-color: var(--talos-danger, hsl(0 80% 65%)); }
        @media (forced-colors: active) {
          .field { border-color: CanvasText; background-image: none; clip-path: none; }
          .seg:focus { forced-color-adjust: none; background: Highlight; color: HighlightText; }
          .seg[data-empty] { color: GrayText; }
        }
      </style>
      <div class="field" part="field" role="group">
        <span class="seg" part="hour" data-seg="hour" role="spinbutton"></span><span class="sep" part="separator" aria-hidden="true">:</span><span class="seg" part="minute" data-seg="minute" role="spinbutton"></span><span class="seg" part="period" data-seg="period" role="spinbutton"></span>
      </div>`;
    this.field = this.root.querySelector(".field")!;
    this.segs = {
      hour: this.root.querySelector('[data-seg="hour"]')!,
      minute: this.root.querySelector('[data-seg="minute"]')!,
      period: this.root.querySelector('[data-seg="period"]')!,
    };
    for (const s of Object.values(this.segs)) {
      s.addEventListener("keydown", this.onKeydown);
      s.addEventListener("blur", () => (this.typed = ""));
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    return this.getAttribute("value") ?? "";
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  focus(options?: FocusOptions): void {
    this.segs.hour.focus(options);
  }

  private twelve(): boolean {
    const cycle = this.getAttribute("hour-cycle");
    if (cycle === "h12" || cycle === "h11") return true;
    if (cycle === "h23" || cycle === "h24") return false;
    return usesTwelveHours(localeOf(this));
  }

  private step(): number {
    return Math.max(1, Math.min(60, Math.round(num(this, "step", 1))));
  }

  private order(): Segment[] {
    return this.twelve() ? ["hour", "minute", "period"] : ["hour", "minute"];
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    const seg = (e.currentTarget as HTMLElement).dataset.seg as Segment;
    const order = this.order();
    const at = order.indexOf(seg);
    const rtl = typeof getComputedStyle === "function" && getComputedStyle(this).direction === "rtl";
    const nextKey = rtl ? "ArrowLeft" : "ArrowRight";
    const prevKey = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === nextKey || e.key === prevKey) {
      e.preventDefault();
      this.typed = "";
      this.segs[order[Math.max(0, Math.min(order.length - 1, at + (e.key === nextKey ? 1 : -1)))]].focus();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      this.typed = "";
      this.commit(null);
      return;
    }
    const current = parseClock(this.value);
    if (current === null && ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      this.commit(parseClock(this.getAttribute("min")) ?? 0);
      return;
    }
    const t = current ?? parseClock(this.getAttribute("min")) ?? 0;
    const h = Math.floor(t / 60);
    const m = t % 60;
    const step = this.step();
    let next: number | null = null;
    if (seg === "hour") {
      const span = this.twelve() ? 12 : 24;
      const base = this.twelve() ? h - (h % 12) : 0;
      const within = (hh: number) => base + ((((hh - base) % span) + span) % span);
      switch (e.key) {
        case "ArrowUp": next = (h + 1) * 60 + m; break;
        case "ArrowDown": next = (h - 1) * 60 + m; break;
        case "PageUp": next = (h + 1) * 60 + m; break;
        case "PageDown": next = (h - 1) * 60 + m; break;
        case "Home": next = within(this.twelve() ? base + 1 : 0) * 60 + m; break;
        case "End": next = within(this.twelve() ? base + 12 : 23) * 60 + m; break;
      }
    } else if (seg === "minute") {
      // The valid minutes (0, step, 2·step, … < 60); stepping cycles through them,
      // so a step that does not divide 60 never lands off the grid.
      const grid = Array.from({ length: Math.ceil(60 / step) }, (_, k) => k * step);
      const at = Math.floor(m / step);
      const onGrid = m === grid[at];
      const cycle = (k: number) => grid[((k % grid.length) + grid.length) % grid.length];
      switch (e.key) {
        case "ArrowUp": next = h * 60 + cycle(at + 1); break;
        case "ArrowDown": next = h * 60 + (onGrid ? cycle(at - 1) : grid[at]); break;
        case "PageUp": next = h * 60 + cycle(at + 10); break;
        case "PageDown": next = h * 60 + cycle((onGrid ? at : at + 1) - 10); break;
        case "Home": next = h * 60; break;
        case "End": next = h * 60 + grid[grid.length - 1]; break;
      }
    } else {
      const k = e.key.toLowerCase();
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown"].includes(e.key)) next = t + (h < 12 ? 720 : -720);
      else if (e.key === "Home" || k === "a") next = h >= 12 ? t - 720 : t;
      else if (e.key === "End" || k === "p") next = h < 12 ? t + 720 : t;
    }
    if (next === null && /^\d$/.test(e.key) && seg !== "period") next = this.typeDigit(seg, e.key, h, m, order, at);
    if (next === null) return;
    e.preventDefault();
    this.commit(next);
  };

  /** A typed digit; the segment moves on once no further digit can follow. */
  private typeDigit(seg: Segment, d: string, h: number, m: number, order: Segment[], at: number): number | null {
    const typed = this.typed + d;
    const n = Number(typed);
    let done: boolean;
    let next: number;
    if (seg === "hour") {
      const twelve = this.twelve();
      const max = twelve ? 12 : 23;
      if (n > max) return null;
      done = typed.length === 2 || n * 10 > max;
      const hh = twelve ? (n % 12) + (h >= 12 ? 12 : 0) : n;
      if (twelve && n === 0 && !done) {
        this.typed = typed;
        return null;
      }
      next = hh * 60 + m;
    } else {
      if (n > 59) return null;
      done = typed.length === 2 || n > 5;
      next = h * 60 + n;
    }
    this.typed = done ? "" : typed;
    if (done && at < order.length - 1) queueMicrotask(() => this.segs[order[at + 1]].focus());
    return next;
  }

  /** A user change: reflect and announce; nothing when unchanged. */
  private commit(minutes: number | null): void {
    const next = minutes === null ? "" : clockText(minutes);
    if (next === this.value) return;
    this.value = next;
    fireValueChange<TimeChangeDetail>(this, { value: next });
  }

  protected render(): void {
    const raw = this.getAttribute("value");
    const t = parseClock(raw);
    const twelve = this.twelve();
    const locale = localeOf(this);
    const [am, pm] = periodNames(locale);
    const disabled = this.isDisabled();

    const h = t === null ? null : Math.floor(t / 60);
    const m = t === null ? null : t % 60;
    const shownHour = h === null ? null : twelve ? (h % 12 || 12) : h;
    const pad = (n: number | null) => (n === null ? "--" : String(n).padStart(2, "0"));

    const set = (seg: Segment, text: string, now: number | null, min: number, max: number, label: string, valuetext: string) => {
      const el = this.segs[seg];
      el.textContent = text;
      el.toggleAttribute("data-empty", now === null);
      if (now === null) el.removeAttribute("aria-valuenow");
      else el.setAttribute("aria-valuenow", String(now));
      el.setAttribute("aria-valuemin", String(min));
      el.setAttribute("aria-valuemax", String(max));
      el.setAttribute("aria-valuetext", valuetext);
      el.setAttribute("aria-label", label);
      el.tabIndex = disabled ? -1 : 0;
      if (disabled) el.setAttribute("aria-disabled", "true");
      else el.removeAttribute("aria-disabled");
    };
    set("hour", pad(shownHour), shownHour, twelve ? 1 : 0, twelve ? 12 : 23, "Hours", shownHour === null ? "empty" : String(shownHour));
    set("minute", pad(m), m, 0, 59, "Minutes", m === null ? "empty" : pad(m));
    const period = h === null ? null : h < 12 ? 0 : 1;
    set("period", period === null ? "--" : period ? pm : am, period, 0, 1, "AM/PM", period === null ? "empty" : period ? pm : am);
    this.segs.period.hidden = !twelve;

    const label = this.getAttribute("label");
    if (label) this.field.setAttribute("aria-label", label);
    else this.field.removeAttribute("aria-label");
    if (disabled) this.field.setAttribute("aria-disabled", "true");
    else this.field.removeAttribute("aria-disabled");

    this.setFormValue(t === null ? null : clockText(t));
    const { flags, message } = this.constraint(raw, t);
    this.field.toggleAttribute("data-invalid", Object.values(flags).some(Boolean) && raw !== null);
    this.setValidity(flags, message, this.segs.hour);
  }

  /** The constraint flags for the current value. */
  private constraint(raw: string | null, t: number | null): { flags: ValidityStateFlags; message: string } {
    if (raw === null || raw === "") {
      return this.hasAttribute("required") ? { flags: { valueMissing: true }, message: "Please enter a time." } : { flags: {}, message: "" };
    }
    if (t === null) return { flags: { badInput: true }, message: "Please enter a time as HH:MM." };
    const min = parseClock(this.getAttribute("min"));
    const max = parseClock(this.getAttribute("max"));
    if (min !== null && t < min) return { flags: { rangeUnderflow: true }, message: `Please enter ${clockText(min)} or later.` };
    if (max !== null && t > max) return { flags: { rangeOverflow: true }, message: `Please enter ${clockText(max)} or earlier.` };
    if ((t % 60) % this.step()) return { flags: { stepMismatch: true }, message: `Please enter a time on a ${this.step()}-minute step.` };
    return { flags: {}, message: "" };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-time-picker": TalosTimePicker;
  }
}
