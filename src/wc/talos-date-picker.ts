/**
 * <talos-date-picker> — a date text field with a button that opens a
 * <talos-calendar> in an anchored popover: the WAI-ARIA APG Date Picker Dialog,
 * form-associated, valued as `Y-m-d`.
 *
 *   <form>
 *     <talos-date-picker name="due" value="2026-12-14" min="2026-12-01" locale="nl" label="Due date">
 *       <input class="talos-input" id="due">
 *     </talos-date-picker>
 *   </form>
 *
 * The text field is the light-DOM <input> child (styled by talos-forms.css
 * `.talos-input`; one is created when the markup has none). Give it no `name`:
 * the picker submits the value, the input only edits it. Typing commits on the
 * input's `change` (blur or Enter): `Y-m-d` or the locale's short numeric form
 * (`14-12-2026` for nl, `12/14/2026` for en-US, four-digit year) becomes the
 * value and the text is rewritten as `Y-m-d`; other text empties the value and
 * makes the picker invalid (badInput) until it is fixed.
 *
 * RANGE MODE (`range`): the calendar picks a start and an end, and the value is
 * the ISO 8601 interval `start/end` (`2026-12-14/2026-12-18`), shown in the
 * field and submitted as one `name=start/end` entry. The calendar stays open
 * after the first end and closes when the second commits the range (or a drag
 * does). Typed text is `start/end` in ISO, or two locale dates joined by ` – `,
 * ` - ` or ` to `; the text is rewritten as the interval.
 *
 *   <talos-date-picker range name="stay" value="2026-12-14/2026-12-18" label="Stay"></talos-date-picker>
 *
 * Keys: Alt+ArrowDown in the input or Enter/Space on the button open the
 * calendar with focus on the selected (else today's) day; the calendar's APG
 * grid keys apply; Enter/Space or a click on a day selects it, closes and
 * focuses the button; Esc closes and returns focus to the button (in range mode a
 * pending start is dropped first). A press
 * outside closes (light dismiss).
 *
 * Attributes:
 *   value          the date, `Y-m-d`, or with `range` the interval `Y-m-d/Y-m-d`
 *                  (reflects); absent = none
 *   name           form field name
 *   range          pick a start and an end date (flag)
 *   min, max       `Y-m-d` bounds, passed to the calendar; also validate the typed value
 *   weekdays-only, locale, prev-label, next-label, span-unit
 *                  passed to the calendar
 *                  (see <talos-calendar>); also validate the typed value
 *   disabled       input and button disabled (flag)
 *   required       an empty value is invalid (valueMissing) (flag)
 *   label          accessible name of the input (when it has no label of its
 *                  own) and of the calendar dialog
 *   button-label   name of the calendar button; with `range` "Choose dates"
 *                  (default "Choose date")
 *   placeholder    input placeholder; with `range` "YYYY-MM-DD/YYYY-MM-DD"
 *                  (default "YYYY-MM-DD")
 *   placement      {"bottom-start" | "bottom-end" | "top-start" | "top-end" | "start" | "end"}
 *                  where the calendar opens                    (default bottom-start)
 *   open           present while the calendar is shown; set or remove it (reflects)
 *
 * Property: el.value (string), el.open (boolean); both reflect.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           (range: { value, start, end }) — fired on a user change (typed or picked). talos:open, talos:close —
 *           detail = { trigger }. The inner input's and calendar's own input and
 *           change events stop at the picker.
 * Parts:    field, button, popover, calendar.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { localeOf } from "./format";
import { parsePlacement } from "./place";
import { placeAnchored, releaseAnchor, supportsAnchor } from "./anchor";
import { dateValidity, isIso, parseDateText, parseIsoRange, rangeValidity, todayIso } from "./date";
import type { TalosCalendar, CalendarChangeDetail } from "./talos-calendar";

const GAP = 4;
const MARGIN = 8;
/** Attributes the picker hands to its calendar unchanged. */
const PASSED = ["min", "max", "weekdays-only", "locale", "prev-label", "next-label", "range", "span-unit"] as const;
/** Two typed locale dates of a range: `14-12-2026 – 18-12-2026`, `… - …`, `… to …`. */
const RANGE_JOIN = /\s+(?:[-–—]|to)\s+/;

let seq = 0;

const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

export class TalosDatePicker extends FormControl {
  static get observedAttributes() {
    return ["value", "disabled", "required", "label", "button-label", "placeholder", "placement", "open", ...PASSED];
  }

  private root: ShadowRoot;
  private field: HTMLElement;
  private button: HTMLButtonElement;
  private pop: HTMLElement;
  private calendar: TalosCalendar;
  private shown = false;
  /** Set once connectedCallback has given the popover part its popover attribute; an upgrade fires attributeChangedCallback before that. */
  private wired = false;
  /** The typed text is no date: badInput until the text or the value changes. */
  private badText = false;
  /** The open state when the pointer pressed the button, so the click after a light dismiss does not reopen. */
  private openAtPress: boolean | null = null;
  /** Range mode: ends picked since the calendar opened. */
  private picks = 0;
  private frame = 0;
  private useAnchor = false;
  private anchorName = "";

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_fill: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_ring-w: var(--talos-focus-ring-width, 1px);
          --_dur: var(--talos-dur-fast, 180ms);
          display: inline-block;
          vertical-align: middle;
        }
        :host([hidden]) { display: none; }
        .field { display: flex; align-items: stretch; gap: 4px; }
        ::slotted(input) { flex: 1 1 auto; min-width: 0; }
        .button {
          appearance: none;
          flex: none;
          display: inline-grid;
          place-items: center;
          aspect-ratio: 1;
          min-width: 2.5rem;
          padding: 0;
          border: 1px solid var(--_edge);
          border-radius: var(--talos-radius-sm, 2px);
          background: var(--_fill);
          color: var(--_muted);
          cursor: pointer;
          transition: var(--talos-still, color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease));
        }
        .button:hover:not(:disabled), .button[aria-expanded="true"] { color: var(--_fg); border-color: var(--_edge-strong); }
        .button:focus-visible { outline: var(--_ring-w) solid var(--_ring); outline-offset: 1px; }
        .button:disabled { opacity: 0.5; cursor: not-allowed; }
        .pop {
          position: fixed;
          inset: auto;
          z-index: var(--talos-z-popover, 1150);
          margin: 0;
          padding: 0;
          border: 0;
          background: transparent;
          overflow: visible;
          color: inherit;
        }
        .pop:not([data-open="true"]) { display: none; }
        .pop[data-open="true"] { display: block; }
        @media (prefers-reduced-motion: reduce) { .button { transition: none; } }
        :host([static]) .button { transition: none; }
        @media (forced-colors: active) {
          .button { border-color: ButtonText; color: ButtonText; }
          .button:disabled { border-color: GrayText; color: GrayText; }
        }
      </style>
      <div class="field" part="field">
        <slot></slot>
        <button type="button" class="button" part="button" aria-haspopup="dialog" aria-expanded="false">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
            <path d="M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3" fill="none" stroke="currentColor" stroke-width="1.2"/>
          </svg>
        </button>
      </div>
      <div class="pop" part="popover" role="dialog" data-open="false">
        <talos-calendar part="calendar"></talos-calendar>
      </div>`;
    this.field = this.root.querySelector(".field")!;
    this.button = this.root.querySelector("button")!;
    this.pop = this.root.querySelector(".pop")!;
    this.calendar = this.root.querySelector("talos-calendar") as TalosCalendar;

    this.button.addEventListener("pointerdown", () => (this.openAtPress = this.open));
    this.button.addEventListener("click", this.onButtonClick);
    this.pop.addEventListener("keydown", this.onPopKeydown);
    this.pop.addEventListener("toggle", this.onNativeToggle as EventListener);
    // The calendar's own events stop here; the picker announces its own value.
    for (const type of ["input", "change", "talos:change"]) this.calendar.addEventListener(type, (e) => e.stopPropagation());
    this.calendar.addEventListener("talos:select", this.onPick as EventListener);
    this.calendar.addEventListener("talos:change", this.onRangeCommit as EventListener);
    // The inner input's events stop at the host; its `change` commits the text.
    this.addEventListener("input", this.onInnerEvent);
    this.addEventListener("change", this.onInnerEvent);
    this.addEventListener("keydown", this.onInputKeydown);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "open"]);
    if (!this.id) this.id = `talos-date-picker-${++seq}`;
    this.useAnchor = supportsAnchor();
    if (supportsPopover() && !this.pop.hasAttribute("popover")) this.pop.setAttribute("popover", "auto");
    if (!this.input) {
      const created = document.createElement("input");
      created.className = "talos-input";
      this.prepend(created);
      const settle = () => {
        const own = ([...this.children] as HTMLElement[]).filter((c) => c.localName === "input" && c !== created);
        if (!this.isConnected || own.length === 0 || created.parentElement !== this) return;
        created.remove();
        this.render();
        this.sync();
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", settle, { once: true });
      else queueMicrotask(settle);
    }
    this.wired = true;
    this.render();
    this.sync();
  }

  disconnectedCallback(): void {
    this.wired = false;
    if (this.shown) this.hide(false);
    releaseAnchor(this.field, this.anchorName);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.wired || old === value) return;
    if (name === "open") return this.sync();
    if (name === "value") this.badText = false;
    if (name === "placement" && this.shown) this.position();
    this.render();
  }

  /** A reset also drops typed text that was no date, even when the value attribute does not change. */
  formResetCallback(): void {
    this.badText = false;
    super.formResetCallback();
    this.render();
  }

  get value(): string {
    return this.getAttribute("value") ?? "";
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get open(): boolean {
    return this.hasAttribute("open");
  }
  set open(v: boolean) {
    this.toggleAttribute("open", Boolean(v));
  }

  /** The text field: the first light-DOM <input> child. */
  get input(): HTMLInputElement | null {
    return ([...this.children] as HTMLElement[]).find((c): c is HTMLInputElement => c.localName === "input") ?? null;
  }

  // --- text ------------------------------------------------------------------

  private onInnerEvent = (e: Event): void => {
    if (e.target === this) return;
    e.stopPropagation();
    if (e.type === "change" && e.target === this.input) this.commitText();
  };

  private onInputKeydown = (e: KeyboardEvent): void => {
    if (e.target !== this.input || this.isDisabled()) return;
    if (e.key === "ArrowDown" && e.altKey) {
      e.preventDefault();
      this.open = true;
    }
  };

  /** The typed text became final: parse it into the value, or flag it. */
  private commitText(): void {
    const input = this.input!;
    const text = input.value.trim();
    const iso = text ? (this.isRange() ? this.parseRangeText(text) : parseDateText(text, localeOf(this))) : "";
    if (iso === null) {
      this.badText = true;
      this.change("");
      this.render();
      return;
    }
    this.badText = false;
    if (iso) input.value = iso;
    this.change(iso);
  }

  /** Range mode: typed text as a `start/end` interval in order; null when it is none. */
  private parseRangeText(text: string): string | null {
    const iso = parseIsoRange(text);
    if (iso) return `${iso[0]}/${iso[1]}`;
    const parts = text.split(RANGE_JOIN);
    if (parts.length !== 2) return null;
    const ends = parts.map((p) => parseDateText(p, localeOf(this)));
    if (!ends[0] || !ends[1]) return null;
    const [a, b] = ends.sort();
    return `${a}/${b}`;
  }

  /** A user change to `iso` (an interval in range mode): set it and announce it. No-op if unchanged. */
  private change(iso: string): void {
    const bad = this.badText;
    if (iso === this.value) return;
    this.value = iso;
    this.badText = bad;
    this.render();
    const range = this.isRange() ? parseIsoRange(iso) : null;
    fireValueChange<CalendarChangeDetail>(this, range ? { value: iso, start: range[0], end: range[1] } : { value: iso });
  }

  private isRange(): boolean {
    return this.hasAttribute("range");
  }

  // --- calendar --------------------------------------------------------------

  /**
   * Any pick closes, also of the day already selected (Enter right after opening
   * confirms). In range mode only the second end closes: the calendar commits
   * the interval right after this event, so the close waits a microtask.
   */
  private onPick = (e: CustomEvent<CalendarChangeDetail>): void => {
    e.stopPropagation();
    if (this.isRange()) {
      if (++this.picks < 2) return;
      this.picks = 0;
      queueMicrotask(() => {
        if (!this.shown) return;
        this.badText = false;
        this.change(this.calendar.value);
        this.hide(true);
      });
      return;
    }
    this.badText = false;
    this.change(e.detail.value);
    this.hide(true);
  };

  /** Range mode: the calendar committed an interval (second pick or a drag): take it and close. */
  private onRangeCommit = (e: CustomEvent<CalendarChangeDetail>): void => {
    if (!this.isRange() || !this.shown) return;
    this.picks = 0;
    this.badText = false;
    this.change(e.detail.value);
    this.hide(true);
  };

  private onButtonClick = (e: MouseEvent): void => {
    if (this.isDisabled()) return;
    const was = e.detail > 0 ? (this.openAtPress ?? this.open) : this.open;
    this.openAtPress = null;
    this.open = !was;
  };

  private onPopKeydown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      // Range mode: the calendar's Escape dropped a pending start; the next one closes.
      if (e.defaultPrevented) {
        this.picks = 0;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      this.hide(true);
    }
  };

  /** The browser closed the native popover (light dismiss, Esc): follow it. */
  private onNativeToggle = (e: Event & { newState?: string }): void => {
    if (e.newState === "closed" && this.shown) this.hide(false);
  };

  private onOutside = (e: Event): void => {
    if (e.composedPath().includes(this)) return;
    this.hide(false);
  };

  private onViewport = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.shown) this.position();
    });
  };

  // --- state -----------------------------------------------------------------

  private sync(): void {
    if (this.open && this.isDisabled()) {
      this.removeAttribute("open");
      return;
    }
    if (this.open === this.shown) return;
    if (this.open) this.show();
    else this.hide(false);
  }

  private show(): void {
    this.shown = true;
    this.picks = 0;
    this.passToCalendar();
    // APG: the dialog opens on the selected date (the start of a range), else today.
    const first = this.isRange() ? parseIsoRange(this.value)?.[0] : this.value;
    this.calendar.activeDate = isIso(first) ? first : todayIso();
    this.pop.setAttribute("data-open", "true");
    if (this.pop.hasAttribute("popover") && !this.pop.matches(":popover-open")) {
      try {
        this.pop.showPopover();
      } catch {
        /* not in a document that can show it: data-open still shows it */
      }
    }
    this.button.setAttribute("aria-expanded", "true");
    this.position();
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("scroll", this.onViewport, { capture: true, passive: true });
    window.addEventListener("resize", this.onViewport);
    this.calendar.focus();
    this.emit("talos:open");
  }

  private hide(refocus: boolean): void {
    if (!this.shown) return;
    this.shown = false;
    // A start picked without its end does not survive the close.
    this.calendar.dropPendingStart();
    if (this.open) this.removeAttribute("open");
    this.pop.setAttribute("data-open", "false");
    if (this.pop.hasAttribute("popover") && this.pop.matches(":popover-open")) {
      try {
        this.pop.hidePopover();
      } catch {
        /* already hiding */
      }
    }
    this.button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("scroll", this.onViewport, { capture: true });
    window.removeEventListener("resize", this.onViewport);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (refocus && this.isConnected) this.button.focus();
    this.emit("talos:close");
  }

  private emit(type: "talos:open" | "talos:close"): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { trigger: this.button }, bubbles: true, composed: true }));
  }

  private position(): void {
    if (this.useAnchor && !this.anchorName) this.anchorName = `--${this.id}`;
    const side = placeAnchored(this.pop, this.field, {
      placement: parsePlacement(this.getAttribute("placement")),
      gap: GAP,
      margin: MARGIN,
      css: this.useAnchor,
      name: this.anchorName,
    });
    this.pop.setAttribute("data-side", side);
  }

  /** Hand the calendar the picker's value and rules. */
  private passToCalendar(): void {
    const cal = this.calendar;
    for (const name of PASSED) {
      const v = this.getAttribute(name);
      if (v === null) cal.removeAttribute(name);
      else if (cal.getAttribute(name) !== v) cal.setAttribute(name, v);
    }
    const v = this.value;
    if (this.isRange() ? parseIsoRange(v) : isIso(v)) cal.setAttribute("value", v);
    else cal.removeAttribute("value");
    if (!cal.hasAttribute("locale")) {
      const lang = localeOf(this);
      if (lang) cal.setAttribute("locale", lang);
    }
  }

  // --- render ----------------------------------------------------------------

  protected render(): void {
    const input = this.input;
    const raw = this.getAttribute("value");
    const ranged = this.isRange();
    const range = ranged ? parseIsoRange(raw) : null;
    const value = ranged ? (range ? `${range[0]}/${range[1]}` : null) : isIso(raw) ? raw : null;
    const disabled = this.isDisabled();
    const label = this.getAttribute("label");

    if (input) {
      // Text being typed is left alone unless it reads as another date than the value.
      const typing = (input.getRootNode() as Document | ShadowRoot).activeElement === input;
      if (!this.badText && !typing) input.value = raw ?? "";
      else if (!this.badText && value && (ranged ? this.parseRangeText(input.value) : parseDateText(input.value, localeOf(this))) !== value) input.value = value;
      input.disabled = disabled;
      if (!input.hasAttribute("autocomplete")) input.autocomplete = "off";
      input.placeholder = this.getAttribute("placeholder") ?? (ranged ? "YYYY-MM-DD/YYYY-MM-DD" : "YYYY-MM-DD");
      if (this.hasAttribute("required")) input.setAttribute("aria-required", "true");
      else input.removeAttribute("aria-required");
      const labelled = (input.labels?.length ?? 0) > 0 || input.hasAttribute("aria-labelledby");
      if (label && !labelled) input.setAttribute("aria-label", label);
    }
    this.button.disabled = disabled;
    this.button.setAttribute("aria-label", this.getAttribute("button-label") || (ranged ? "Choose dates" : "Choose date"));
    if (label) this.pop.setAttribute("aria-label", label);
    else this.pop.removeAttribute("aria-label");
    if (disabled && this.shown) this.hide(false);
    if (this.shown) this.passToCalendar();

    this.setFormValue(value);
    const rules = {
      min: this.getAttribute("min"),
      max: this.getAttribute("max"),
      weekdaysOnly: this.hasAttribute("weekdays-only"),
      required: this.hasAttribute("required"),
      locale: localeOf(this),
    };
    const { flags, message } = this.badText
      ? { flags: { badInput: true }, message: ranged ? "Enter a range as YYYY-MM-DD/YYYY-MM-DD." : "Enter a date as YYYY-MM-DD." }
      : ranged ? rangeValidity(raw, rules) : dateValidity(raw, rules);
    const invalid = Object.values(flags).some(Boolean) && !flags.valueMissing;
    if (input) {
      if (invalid) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    this.setValidity(flags, message, input ?? this.button);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-date-picker": TalosDatePicker;
  }
}
