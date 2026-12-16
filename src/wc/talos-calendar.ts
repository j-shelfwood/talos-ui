/**
 * <talos-calendar> — an inline month grid that picks one calendar date: the
 * WAI-ARIA APG Date Picker grid, form-associated, valued as `Y-m-d`.
 *
 *   <form>
 *     <talos-calendar name="start" value="2026-12-14" min="2026-12-01" weekdays-only locale="nl"></talos-calendar>
 *   </form>
 *
 * Keys (APG grid, focus on a day): ArrowLeft/ArrowRight move a day (mirrored
 * under RTL), ArrowUp/ArrowDown a week, PageUp/PageDown a month,
 * Shift+PageUp/Shift+PageDown a year (a day the target month lacks lands on its
 * last day), Home/End the first/last day of the week, Enter/Space select. Focus
 * never leaves [min, max]; one day is in the tab order (roving tabindex). The
 * previous/next buttons change the month and keep focus on themselves.
 *
 * RANGE MODE (`range`): pick a start and an end. The value is an ISO 8601
 * interval `start/end`. The first pick sets the start (shown alone, the value
 * unchanged); the days up to the pointer or the focused day preview the
 * range; the second pick sets the end (either order) and commits. Drag a
 * committed end to move it; press on any other day and drag to select a range
 * in one stroke. Escape drops a pending start. Below the grid a live caption
 * states the range and its length in nights (or days with `span-unit="days"`).
 *
 *   <talos-calendar range name="stay" value="2026-12-14/2026-12-18" locale="en-GB"></talos-calendar>
 *
 * Attributes:
 *   value          the selected date, `Y-m-d`, or with `range` the interval
 *                  `Y-m-d/Y-m-d` (reflects); absent = none
 *   range          pick a start and an end date (flag)
 *   span-unit      range caption unit: `nights` (end − start) or `days`
 *                  (inclusive)                                 (default nights)
 *   name           form field name
 *   min, max       `Y-m-d` bounds; days outside are disabled and unreachable
 *   weekdays-only  Saturday and Sunday are disabled (focusable, not selectable)
 *   locale         BCP 47 tag for month and weekday names and the first day of
 *                  the week; else the nearest `lang`, else the browser's
 *   disabled       no selection; nothing in the tab order
 *   required       an empty value is invalid (valueMissing)
 *   label          accessible name of the calendar
 *   prev-label, next-label   month button names (default "Previous month", "Next month")
 *   static         no colour transitions (as under reduced motion)
 *
 * Property: el.value (string) — get/set; setting reflects to the attribute.
 *           el.activeDate (string) — the day holding the roving focus; set it to
 *           show another month without selecting.
 * Method:   el.focus() — focuses the active day.
 *           el.start, el.end (string) — range mode: the committed ends, "" when none.
 *           el.dropPendingStart() — range mode: forget a start picked without its end.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           (range: { value, start, end }) — fired on a user selection that
 *           changes the value. talos:select — detail = { value } — on every
 *           pick, also of the selected day (range: each end as it is picked).
 * Parts:    panel, header, caption (the live month and year), prev, next, grid,
 *           day (each date cell), span (the range caption).
 *
 * Form-associated: submits `name=value` when the value is a valid date, resets to
 * its first `value` attribute, and a disabled fieldset disables it. Validity:
 * valueMissing (required, empty), badInput (not a `Y-m-d`), rangeUnderflow /
 * rangeOverflow (outside min/max), patternMismatch (a weekend under
 * weekdays-only); in range mode the same for each end, and badInput for a
 * value that is not an interval.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { localeOf } from "./format";
import {
  addDays,
  addMonths,
  addYears,
  clampIso,
  dateFormat,
  dateValidity,
  firstDayOfWeek,
  daysBetween,
  isIso,
  isoWeekday,
  parseIsoRange,
  rangeValidity,
  longDate,
  startOfMonth,
  todayIso,
  utcDate,
  type DateRules,
  type IsoDate,
} from "./date";

let seq = 0;

const CHEVRON = (d: string) =>
  `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;

export interface CalendarChangeDetail {
  value: string;
  /** Range mode: the committed ends. */
  start?: string;
  end?: string;
}

export class TalosCalendar extends FormControl {
  static get observedAttributes() {
    return ["value", "min", "max", "locale", "weekdays-only", "disabled", "required", "label", "prev-label", "next-label", "range", "span-unit"];
  }

  private root: ShadowRoot;
  private panel: HTMLElement;
  private caption: HTMLElement;
  private prev: HTMLButtonElement;
  private next: HTMLButtonElement;
  private grid: HTMLTableElement;
  private head: HTMLTableRowElement;
  private body: HTMLTableSectionElement;
  /** The day that holds the roving focus; null until the first render. */
  private active: IsoDate | null = null;
  /** The `value` the active day last followed. */
  private followed: string | null = null;
  /** Whether a day cell has focus, so a re-render keeps it on the active day. */
  private gridFocused = false;
  /** Month, locale and first day the grid cells were built for. */
  private built = "";
  private spanCaption: HTMLElement;
  /** Range mode: the picked start awaiting its end. */
  private anchor: IsoDate | null = null;
  /** Range mode: the day under the pointer, for the preview. */
  private hover: IsoDate | null = null;
  /** Range mode: a pointer drag, `fixed` the end that stays. */
  private drag: { fixed: IsoDate; at: IsoDate; moved: boolean } | null = null;
  /** The click that follows a completed drag is not a pick. */
  private swallowClick = false;

  constructor() {
    super();
    const id = `talos-calendar-${++seq}`;
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_dim: var(--talos-text-tertiary, hsl(0 0% 100% / 0.5));
          --_hover: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.08);
          --_on-bg: var(--talos-foreground, hsl(0 0% 100%));
          --_on-fg: var(--talos-background, hsl(0 0% 0%));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_ring-w: var(--talos-focus-ring-width, 1px);
          --_cut: var(--talos-chamfer, 14px);
          --_cell: var(--talos-calendar-cell, 2.25rem);
          --_dur: var(--talos-dur-fast, 180ms);
          display: inline-block;
          color: var(--_fg);
          font-family: var(--talos-font-body, system-ui, sans-serif);
          font-size: var(--talos-text-sm, 0.8rem);
        }
        :host([hidden]) { display: none; }
        /* The chamfer engine (talos.css) does not reach into a shadow root:
           the panel draws the same cut (clip-path plus a 1px diagonal per cut). */
        .panel {
          box-sizing: border-box;
          padding: 10px 12px 12px;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        :host([disabled]) .panel, .panel[data-disabled] { opacity: 0.5; }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
        }
        .caption {
          flex: 1;
          text-align: center;
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.72rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          color: var(--_fg);
        }
        .nav {
          appearance: none;
          display: inline-grid;
          place-items: center;
          width: 1.75rem;
          height: 1.75rem;
          padding: 0;
          border: 1px solid var(--_edge);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_muted);
          cursor: pointer;
          transition: color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease);
        }
        .nav:hover:not(:disabled) { color: var(--_fg); border-color: var(--_edge-strong); }
        .nav:disabled { opacity: 0.35; cursor: not-allowed; }
        .nav:focus-visible { outline: var(--_ring-w) solid var(--_ring); outline-offset: 1px; }
        table { border-collapse: separate; border-spacing: 2px; margin: -2px; }
        th {
          width: var(--_cell);
          padding: 0 0 4px;
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          font-weight: 400;
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          color: var(--_dim);
        }
        td { width: var(--_cell); height: var(--_cell); padding: 0; }
        td[data-date] {
          box-sizing: border-box;
          text-align: center;
          font-variant-numeric: tabular-nums;
          color: var(--_fg);
          border: 1px solid transparent;
          border-radius: var(--talos-radius-sm, 2px);
          cursor: pointer;
          user-select: none;
          transition: color var(--_dur) var(--talos-ease-out, ease), background-color var(--_dur) var(--talos-ease-out, ease),
                      border-color var(--_dur) var(--talos-ease-out, ease);
        }
        td[data-date]:hover { background-color: var(--_hover); }
        td[aria-current="date"] { border-color: var(--_edge-strong); }
        td[aria-selected="true"], td[aria-selected="true"]:hover { background-color: var(--_on-bg); color: var(--_on-fg); }
        /* Range: the ends are filled, the days between carry a tint and a
           hairline top and bottom, so the run reads without colour alone. */
        /* Range mode drags across days: a touch drag must not scroll the page. */
        :host([range]) td[data-date] { touch-action: none; }
        td[data-range="middle"], td[data-range="middle"]:hover {
          background-color: var(--_hover); color: var(--_fg);
          border-block-color: var(--_edge-strong); border-radius: 0;
        }
        td[data-range="start"], td[data-range="end"] { background-color: var(--_on-bg); color: var(--_on-fg); }
        td[data-range="start"] { border-start-end-radius: 0; border-end-end-radius: 0; }
        td[data-range="end"] { border-start-start-radius: 0; border-end-start-radius: 0; }
        td[data-range="start"][data-range-end] { border-radius: var(--talos-radius-sm, 2px); }
        .panel[data-preview] td[data-range] { opacity: 0.8; }
        .span {
          margin-top: 8px;
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.68rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          color: var(--_muted);
          text-align: center;
          font-variant-numeric: tabular-nums;
        }
        .span:empty { display: none; }
        /* Disabled days: dimmed and struck through, so the cue is not colour alone. */
        td[aria-disabled="true"] { color: var(--_dim); text-decoration: line-through; cursor: not-allowed; }
        td[aria-disabled="true"]:hover { background-color: transparent; }
        td[data-date]:focus { outline: none; }
        td[data-date]:focus-visible { outline: var(--_ring-w) solid var(--_ring); outline-offset: -2px; }
        td[aria-selected="true"]:focus-visible { outline-color: var(--_on-fg); }
        :host([disabled]) td[data-date], .panel[data-disabled] td[data-date] { cursor: not-allowed; }
        @media (prefers-reduced-motion: reduce) { .nav, td[data-date] { transition: none; } }
        :host([static]) .nav, :host([static]) td[data-date] { transition: none; }
        @media (forced-colors: active) {
          .panel { border-color: CanvasText; background-image: none; clip-path: none; }
          .nav { border-color: ButtonText; color: ButtonText; }
          .nav:disabled { color: GrayText; border-color: GrayText; }
          td[aria-current="date"] { border-color: CanvasText; }
          td[aria-selected="true"], td[aria-selected="true"]:hover { forced-color-adjust: none; background-color: Highlight; color: HighlightText; }
          td[data-range="middle"], td[data-range="middle"]:hover { forced-color-adjust: none; background-color: Canvas; color: CanvasText; border-block-color: Highlight; }
          td[aria-disabled="true"] { color: GrayText; }
          td[data-date]:focus-visible, td[aria-selected="true"]:focus-visible { outline-color: CanvasText; }
        }
      </style>
      <div class="panel" part="panel">
        <div class="header" part="header">
          <button type="button" class="nav" part="prev" data-step="-1">${CHEVRON("M10 3 5 8l5 5")}</button>
          <div class="caption" part="caption" id="${id}-caption" aria-live="polite"></div>
          <button type="button" class="nav" part="next" data-step="1">${CHEVRON("M6 3l5 5-5 5")}</button>
        </div>
        <table role="grid" part="grid" aria-labelledby="${id}-caption">
          <thead><tr></tr></thead>
          <tbody></tbody>
        </table>
        <div class="span" part="span" aria-live="polite"></div>
      </div>`;
    this.panel = this.root.querySelector(".panel")!;
    this.caption = this.root.querySelector(".caption")!;
    this.prev = this.root.querySelector('[part="prev"]')!;
    this.next = this.root.querySelector('[part="next"]')!;
    this.grid = this.root.querySelector("table")!;
    this.head = this.grid.querySelector("thead tr")!;
    this.body = this.grid.querySelector("tbody")!;
    this.spanCaption = this.root.querySelector(".span")!;
    this.grid.addEventListener("pointerdown", this.onPointerDown);
    this.grid.addEventListener("pointermove", this.onPointerMove);
    this.grid.addEventListener("pointerup", this.onPointerUp);
    this.grid.addEventListener("pointercancel", () => { this.drag = null; this.render(); });
    this.grid.addEventListener("pointerleave", () => { if (this.hover && !this.drag) { this.hover = null; this.render(); } });
    this.prev.addEventListener("click", this.onNav);
    this.next.addEventListener("click", this.onNav);
    this.grid.addEventListener("click", this.onCellClick);
    this.grid.addEventListener("keydown", this.onKeydown);
    this.grid.addEventListener("focusin", () => (this.gridFocused = true));
    this.grid.addEventListener("focusout", () => (this.gridFocused = false));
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

  /** Range mode: the committed start, "" when none. */
  get start(): string { return this.range()?.[0] ?? ""; }
  /** Range mode: the committed end, "" when none. */
  get end(): string { return this.range()?.[1] ?? ""; }

  get min(): string { return this.getAttribute("min") ?? ""; }
  set min(v: string) { this.setAttribute("min", v); }
  get max(): string { return this.getAttribute("max") ?? ""; }
  set max(v: string) { this.setAttribute("max", v); }

  /** The day that holds the roving focus (`Y-m-d`); setting it shows its month (clamped to min/max). */
  get activeDate(): string {
    return this.active ?? "";
  }
  set activeDate(iso: string) {
    if (!isIso(iso)) return;
    this.active = this.clamp(iso);
    if (this.isConnected) this.render();
  }

  /** Focus the active day (the one in the tab order). */
  focus(options?: FocusOptions): void {
    const cell = this.cell(this.active);
    if (cell && !this.isDisabled()) cell.focus(options);
    else super.focus(options);
  }

  // --- input -----------------------------------------------------------------

  private onNav = (e: Event): void => {
    if (this.isDisabled() || !this.active) return;
    const step = Number((e.currentTarget as HTMLElement).dataset.step);
    this.active = this.clamp(addMonths(this.active, step));
    this.render();
  };

  private onCellClick = (e: MouseEvent): void => {
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    const cell = (e.target as Element).closest<HTMLElement>("td[data-date]");
    if (!cell || this.isDisabled()) return;
    this.select(cell.dataset.date!);
  };

  /** The date cell under a pointer (touch keeps the first target, so ask the root). */
  private cellAt(e: PointerEvent): IsoDate | null {
    const root = this.root as ShadowRoot & { elementFromPoint?: (x: number, y: number) => Element | null };
    const hit = (typeof root.elementFromPoint === "function" ? root.elementFromPoint(e.clientX, e.clientY) : null) ?? (e.target as Element);
    const iso = hit?.closest?.<HTMLElement>("td[data-date]")?.dataset.date ?? null;
    return iso && !this.dayDisabled(iso) ? iso : null;
  }

  /** Range mode: a press on a committed end grabs it; on another day it starts a stroke. */
  private onPointerDown = (e: PointerEvent): void => {
    // A drag ended outside the grid leaves no click to swallow: this press is fresh.
    this.swallowClick = false;
    if (!this.isRange() || this.isDisabled() || e.button > 0 || this.anchor) return;
    const iso = this.cellAt(e);
    if (!iso) return;
    const range = this.range();
    const fixed = range && iso === range[0] ? range[1] : range && iso === range[1] ? range[0] : iso;
    this.drag = { fixed, at: iso, moved: false };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isRange()) return;
    const iso = this.cellAt(e);
    if (this.drag) {
      if (!iso || iso === this.drag.at) return;
      this.drag.at = iso;
      this.drag.moved = true;
      this.render();
    } else if (this.anchor && iso !== this.hover) {
      this.hover = iso;
      this.render();
    }
  };

  private onPointerUp = (): void => {
    const drag = this.drag;
    this.drag = null;
    if (!drag?.moved) return;
    this.swallowClick = true;
    this.commitRange(drag.fixed, drag.at);
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || !this.active || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!(e.target as Element).closest?.("td[data-date]")) return;
    const a = this.active;
    const dir = typeof getComputedStyle === "function" && getComputedStyle(this).direction === "rtl" ? -1 : 1;
    const offset = (isoWeekday(a) - this.firstDay() + 7) % 7;
    let to: IsoDate;
    switch (e.key) {
      case "ArrowRight": to = addDays(a, dir); break;
      case "ArrowLeft": to = addDays(a, -dir); break;
      case "ArrowDown": to = addDays(a, 7); break;
      case "ArrowUp": to = addDays(a, -7); break;
      case "PageDown": to = e.shiftKey ? addYears(a, 1) : addMonths(a, 1); break;
      case "PageUp": to = e.shiftKey ? addYears(a, -1) : addMonths(a, -1); break;
      case "Home": to = addDays(a, -offset); break;
      case "End": to = addDays(a, 6 - offset); break;
      case "Enter":
      case " ":
        e.preventDefault();
        this.select(a);
        return;
      case "Escape":
        if (!this.dropPendingStart()) return;
        e.preventDefault();
        return;
      default:
        return;
    }
    e.preventDefault();
    this.active = this.clamp(to);
    this.render();
    this.cell(this.active)?.focus();
  };

  /** A user selection: set the value and announce it. Disabled days do nothing. */
  private select(iso: IsoDate): void {
    if (this.dayDisabled(iso)) return;
    if (this.isRange()) return this.pickEnd(iso);
    this.active = iso;
    if (iso === this.value) this.render();
    else {
      this.value = iso;
      this.cell(iso)?.focus();
      fireValueChange<CalendarChangeDetail>(this, { value: iso });
    }
    this.dispatchEvent(new CustomEvent<CalendarChangeDetail>("talos:select", { detail: { value: iso }, bubbles: true, composed: true }));
  }

  /** Range mode: forget a start picked without its end. Returns whether there was one. */
  dropPendingStart(): boolean {
    if (!this.anchor) return false;
    this.anchor = null;
    this.hover = null;
    this.render();
    return true;
  }

  /** Range mode: the first pick anchors the start, the second commits the range. */
  private pickEnd(iso: IsoDate): void {
    this.active = iso;
    this.dispatchEvent(new CustomEvent<CalendarChangeDetail>("talos:select", { detail: { value: iso }, bubbles: true, composed: true }));
    if (!this.anchor) {
      this.anchor = iso;
      this.hover = null;
      this.render();
      return;
    }
    const start = this.anchor;
    this.anchor = null;
    this.commitRange(start, iso);
  }

  /** Range mode: set the interval (either order) and announce it when it changed. */
  private commitRange(a: IsoDate, b: IsoDate): void {
    const [start, end] = a <= b ? [a, b] : [b, a];
    const value = `${start}/${end}`;
    this.hover = null;
    if (value === this.value) return this.render();
    this.value = value;
    this.cell(this.active)?.focus();
    fireValueChange<CalendarChangeDetail>(this, { value, start, end });
  }

  // --- model -----------------------------------------------------------------

  private isRange(): boolean {
    return this.hasAttribute("range");
  }

  /** Range mode: the committed `[start, end]`, or null. */
  private range(): [IsoDate, IsoDate] | null {
    return this.isRange() ? parseIsoRange(this.getAttribute("value")) : null;
  }

  /** The run of days shown as the range: a drag, a pending start with its preview, or the value. */
  private shownRange(): { from: IsoDate; to: IsoDate; preview: boolean } | null {
    if (this.drag?.moved) {
      const [from, to] = [this.drag.fixed, this.drag.at].sort();
      return { from, to, preview: true };
    }
    if (this.anchor) {
      const other = this.hover ?? (this.gridFocused ? this.active : null) ?? this.anchor;
      const [from, to] = [this.anchor, other].sort();
      return { from, to, preview: true };
    }
    const r = this.range();
    return r ? { from: r[0], to: r[1], preview: false } : null;
  }

  private bound(name: "min" | "max"): IsoDate | null {
    const v = this.getAttribute(name);
    return isIso(v) ? v : null;
  }

  private clamp(iso: IsoDate): IsoDate {
    return clampIso(iso, this.bound("min"), this.bound("max"));
  }

  /** The rules the value is validated against (shared with <talos-date-picker>). */
  private rules(locale: string | undefined): DateRules {
    return {
      min: this.bound("min"),
      max: this.bound("max"),
      weekdaysOnly: this.hasAttribute("weekdays-only"),
      required: this.hasAttribute("required"),
      locale,
    };
  }

  private firstDay(): number {
    return firstDayOfWeek(localeOf(this));
  }

  private dayDisabled(iso: IsoDate): boolean {
    const min = this.bound("min");
    const max = this.bound("max");
    if ((min && iso < min) || (max && iso > max)) return true;
    return this.hasAttribute("weekdays-only") && isoWeekday(iso) >= 6;
  }

  private cell(iso: IsoDate | null): HTMLElement | null {
    return iso ? this.body.querySelector<HTMLElement>(`td[data-date="${iso}"]`) : null;
  }

  // --- render ----------------------------------------------------------------

  protected render(): void {
    const raw = this.getAttribute("value");
    const ranged = this.isRange();
    const value = ranged ? null : isIso(raw) ? raw : null;
    if (raw !== this.followed) {
      this.followed = raw;
      const follow = ranged ? this.range()?.[0] : value;
      if (follow && !this.gridFocused) this.active = follow;
      if (!ranged) this.anchor = null;
    }
    const shown = ranged ? this.shownRange() : null;
    this.active = this.clamp(this.active ?? value ?? todayIso());

    const locale = localeOf(this);
    const first = this.firstDay();
    const month = startOfMonth(this.active);
    const key = `${month}|${locale ?? ""}|${first}`;
    if (key !== this.built) {
      this.built = key;
      this.build(month, locale, first);
    }

    const disabled = this.isDisabled();
    const today = todayIso();
    for (const cell of this.body.querySelectorAll<HTMLElement>("td[data-date]")) {
      const iso = cell.dataset.date!;
      const inRange = !!shown && iso >= shown.from && iso <= shown.to;
      cell.setAttribute("aria-selected", String(ranged ? inRange : iso === value));
      if (inRange) {
        cell.dataset.range = iso === shown!.from ? "start" : iso === shown!.to ? "end" : "middle";
        cell.toggleAttribute("data-range-end", iso === shown!.from && iso === shown!.to);
      } else {
        delete cell.dataset.range;
        cell.removeAttribute("data-range-end");
      }
      cell.tabIndex = !disabled && iso === this.active ? 0 : -1;
      if (this.dayDisabled(iso)) cell.setAttribute("aria-disabled", "true");
      else cell.removeAttribute("aria-disabled");
      if (iso === today) cell.setAttribute("aria-current", "date");
      else cell.removeAttribute("aria-current");
    }
    if (this.gridFocused) this.cell(this.active)?.focus();

    const min = this.bound("min");
    const max = this.bound("max");
    this.prev.disabled = disabled || (min !== null && month <= startOfMonth(min));
    this.next.disabled = disabled || (max !== null && month >= startOfMonth(max));
    this.prev.setAttribute("aria-label", this.getAttribute("prev-label") || "Previous month");
    this.next.setAttribute("aria-label", this.getAttribute("next-label") || "Next month");
    this.panel.toggleAttribute("data-disabled", disabled);
    if (disabled) this.grid.setAttribute("aria-disabled", "true");
    else this.grid.removeAttribute("aria-disabled");

    const label = this.getAttribute("label");
    this.panel.setAttribute("role", "group");
    if (label) {
      this.panel.setAttribute("aria-label", label);
      this.panel.removeAttribute("aria-labelledby");
    } else {
      this.panel.removeAttribute("aria-label");
      this.panel.setAttribute("aria-labelledby", this.caption.id);
    }

    this.panel.toggleAttribute("data-preview", !!shown?.preview);
    this.grid.setAttribute("aria-multiselectable", String(ranged));
    this.spanCaption.textContent = shown ? this.spanText(shown.from, shown.to, locale, shown.preview && !!this.anchor) : "";

    if (ranged) {
      const r = this.range();
      this.setFormValue(r ? `${r[0]}/${r[1]}` : null);
      const { flags, message } = rangeValidity(raw, this.rules(locale));
      this.setValidity(flags, message, this.grid);
      return;
    }
    this.setFormValue(value);
    const { flags, message } = dateValidity(raw, this.rules(locale));
    this.setValidity(flags, message, this.grid);
  }

  /** "14 Dec – 18 Dec · 4 nights"; a pending start alone reads "From 14 Dec". */
  private spanText(from: IsoDate, to: IsoDate, locale: string | undefined, pending: boolean): string {
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    const fmt = (iso: IsoDate, year: boolean) =>
      dateFormat(locale, year ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" }).format(utcDate(iso));
    if (pending && from === to) return `From ${fmt(from, false)}`;
    const days = this.getAttribute("span-unit") === "days";
    const n = daysBetween(from, to) + (days ? 1 : 0);
    const unit = days ? (n === 1 ? "day" : "days") : n === 1 ? "night" : "nights";
    return `${fmt(from, !sameYear)} – ${fmt(to, !sameYear)} · ${n} ${unit}`;
  }

  /** Rebuild the weekday header and the day cells for `month`. */
  private build(month: IsoDate, locale: string | undefined, first: number): void {
    const short = dateFormat(locale, { weekday: "short" });
    const long = dateFormat(locale, { weekday: "long" });
    // 2024-01-01 is a Monday: weekday n (1..7) is 2024-01-0n.
    this.head.replaceChildren(
      ...Array.from({ length: 7 }, (_, i) => {
        const day = utcDate(`2024-01-0${((first - 1 + i) % 7) + 1}`);
        const th = document.createElement("th");
        th.scope = "col";
        th.abbr = long.format(day);
        th.textContent = short.format(day);
        return th;
      }),
    );
    this.caption.textContent = dateFormat(locale, { month: "long", year: "numeric" }).format(utcDate(month));

    const lead = (isoWeekday(month) - first + 7) % 7;
    const cells: HTMLTableCellElement[] = [];
    for (let i = 0; i < lead; i++) cells.push(document.createElement("td"));
    for (let iso = month; iso.slice(0, 7) === month.slice(0, 7); iso = addDays(iso, 1)) {
      const td = document.createElement("td");
      td.setAttribute("role", "gridcell");
      td.setAttribute("part", "day");
      td.dataset.date = iso;
      td.setAttribute("aria-label", longDate(iso, locale));
      td.textContent = String(Number(iso.slice(8)));
      cells.push(td);
    }
    while (cells.length % 7) cells.push(document.createElement("td"));
    const rows: HTMLTableRowElement[] = [];
    for (let r = 0; r < cells.length; r += 7) {
      const tr = document.createElement("tr");
      tr.append(...cells.slice(r, r + 7));
      rows.push(tr);
    }
    this.body.replaceChildren(...rows);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-calendar": TalosCalendar;
  }
}
