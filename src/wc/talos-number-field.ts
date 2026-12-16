/**
 * <talos-number-field> — a number you type or nudge (WAI-ARIA APG Spinbutton).
 * A text input with a decrement and an increment button on either side; the
 * buttons step once on press and repeat while held. The typed text is read in
 * the element's locale and committed on Enter or blur, clamped to [min, max];
 * a nudge also snaps to the step grid that starts at `min` (else 0).
 *
 *   <talos-number-field name="qty" label="Quantity" min="0" max="99" value="1"></talos-number-field>
 *
 * Keyboard (APG): Up / Down step; Page Up / Page Down step ten times; Home /
 * End go to `min` / `max` when set; Enter commits the typed text; Esc reverts
 * it. The buttons are out of the tab order, as the pattern asks.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the number, a plain decimal ("12.5"); absent or blank is (range min..max step 1)
 *                 no value                                        (reflects)
 *   min / max     bounds; absent is unbounded   (range -1000..1000 step 1)
 *   step          nudge size, > 0     (default 1) (range 0.01..100 step 0.01)
 *   precision     fraction digits shown and kept    (default: the step's digits)
 *   locale        BCP 47 tag for display and typed text  (default: nearest lang)
 *   label         accessible name of the input                    (optional)
 *   placeholder   text shown while empty                          (optional)
 *   disabled      no typing or stepping; not submitted (flag)
 *   readonly      shown and submitted, not editable (flag)
 *   required      an empty value is invalid (valueMissing) (flag)
 *   decrement-label  decrement button name                 (default "Decrease")
 *   increment-label  increment button name                 (default "Increase")
 *   required-message validation message when required and empty
 *                 (default "Enter a number.")
 *   aria-invalid  {"true" | "false"} "true" draws the danger edge (server-side validation)
 *
 * Property: el.value: string — the raw number, "" for none. el.valueAsNumber:
 *           number — NaN for none. stepUp(n = 1) / stepDown(n = 1).
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value: number | null } — on a user commit or nudge.
 *
 * Form-associated: submits the raw number (nothing while empty), resets to the
 * initial `value`, restores, reports valueMissing for an empty `required` field
 * and draws the dashed danger edge once the user changed it or a submit failed.
 */
import { num, upgradeProps } from "./bands";
import { FIELD_BUTTON_CSS, FIELD_CSS } from "./field";
import { FormControl, fireValueChange } from "./form";
import { formatNumber, parseNumber, roundTo } from "./format";
import { clamp } from "../util";

/** Hold a stepper button this long before it repeats. */
const REPEAT_DELAY_MS = 400;
/** Interval between repeated steps while held. */
const REPEAT_MS = 60;
/** Page Up / Page Down step multiplier (APG "large step"). */
const PAGE_STEPS = 10;
const MAX_DECIMALS = 10;

const STYLE = /* css */ `
  ${FIELD_CSS}
  ${FIELD_BUTTON_CSS}
  .control { text-align: center; font-variant-numeric: tabular-nums; }
  :host([data-affix]) .control { text-align: end; }
  .btn[part~="decrement"] { border-right: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.1)); }
  .btn[part~="increment"] { border-left: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.1)); padding-right: calc(0.6rem + var(--_cut) / 3); }
  .btn[hidden], .affix[hidden] { display: none; }
  /* The input comes first in the tree so delegatesFocus lands on it; the
     buttons and affixes are placed around it visually. */
  .btn[part~="decrement"] { order: -2; }
  .lead { order: -1; padding-right: 0; }
  .trail { order: 1; padding-left: 0; }
  .btn[part~="increment"] { order: 2; }
`;

/** Fraction digits of a finite number as written ("0.25" → 2). */
function decimalsOf(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const [mant, exp] = String(n).split("e");
  const frac = (mant.split(".")[1] ?? "").length;
  return Math.max(0, Math.min(MAX_DECIMALS, frac - Number(exp ?? 0)));
}

export class TalosNumberField extends FormControl {
  static get observedAttributes() {
    return ["value", "min", "max", "step", "precision", "locale", "label", "placeholder", "disabled", "readonly", "required", "decrement-label", "increment-label", "required-message", "aria-invalid"];
  }

  protected root: ShadowRoot;
  protected input: HTMLInputElement;
  protected dec: HTMLButtonElement;
  protected inc: HTMLButtonElement;
  protected lead: HTMLElement;
  protected trail: HTMLElement;
  /** The user has typed since the last commit: a render keeps their text. */
  private draft = false;
  /** A required-empty error shows only after the user changed it or a submit failed. */
  private touched = false;
  private repeat = 0;
  /** The press that started a hold already stepped; its click must not step again. */
  private pressed = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="field" part="field">
        <input class="control" part="input" role="spinbutton" inputmode="decimal" autocomplete="off" spellcheck="false">
        <button class="btn" part="decrement" type="button" tabindex="-1">−</button>
        <span class="affix lead" part="affix" hidden></span>
        <span class="affix trail" part="affix" hidden></span>
        <button class="btn" part="increment" type="button" tabindex="-1">+</button>
      </div>`;
    this.input = this.root.querySelector("input")!;
    [this.dec, this.inc] = [...this.root.querySelectorAll<HTMLButtonElement>(".btn")];
    [this.lead, this.trail] = [...this.root.querySelectorAll<HTMLElement>(".affix")];
    this.input.addEventListener("input", (e) => {
      e.stopPropagation();
      this.draft = true;
    });
    this.input.addEventListener("change", (e) => {
      e.stopPropagation();
      this.commitText();
    });
    this.input.addEventListener("keydown", this.onKeydown);
    for (const [btn, dir] of [[this.dec, -1], [this.inc, 1]] as const) {
      btn.addEventListener("pointerdown", (e) => this.onPress(e, dir));
      btn.addEventListener("click", () => {
        if (!this.pressed) this.nudge(dir);
        this.pressed = false;
      });
      btn.addEventListener("pointerup", () => this.stopRepeat());
      for (const type of ["pointercancel", "pointerleave"]) {
        btn.addEventListener(type, () => {
          this.stopRepeat();
          this.pressed = false;
        });
      }
    }
    this.addEventListener("invalid", () => {
      this.touched = true;
      this.render();
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "valueAsNumber"]);
    this.render();
  }

  disconnectedCallback(): void {
    this.stopRepeat();
  }

  attributeChangedCallback(name: string): void {
    if (name === "value") this.draft = false;
    if (this.isConnected) this.render();
  }

  formResetCallback(): void {
    this.touched = false;
    super.formResetCallback();
  }

  get value(): string {
    const v = this.valueAsNumber;
    return Number.isFinite(v) ? String(v) : "";
  }
  set value(v: string) {
    if (v == null || String(v).trim() === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get valueAsNumber(): number {
    return num(this, "value", NaN);
  }
  set valueAsNumber(v: number) {
    if (Number.isFinite(v)) this.setAttribute("value", String(v));
    else this.removeAttribute("value");
  }

  stepUp(n = 1): void { this.step(n, false); }
  stepDown(n = 1): void { this.step(-n, false); }

  protected get min(): number { return num(this, "min", -Infinity); }
  protected get max(): number { return num(this, "max", Infinity); }
  protected get stepSize(): number {
    const s = num(this, "step", 1);
    return s > 0 ? s : 1;
  }

  /** Fraction digits shown and kept: `precision`, else the step's and min's. */
  protected decimals(): number {
    const p = num(this, "precision", NaN);
    if (Number.isFinite(p)) return Math.max(0, Math.min(MAX_DECIMALS, Math.round(p)));
    return Math.max(decimalsOf(this.stepSize), decimalsOf(this.min));
  }

  /** The stepper buttons are drawn; the money input hides them unless `step` is set. */
  protected showStepper(): boolean { return true; }

  /** Text before and after the number inside the field (a currency symbol). */
  protected affixes(): [string, string] { return ["", ""]; }

  /** The display text of a number. */
  protected display(v: number): string {
    const d = this.decimals();
    return formatNumber(this, v, { precision: d });
  }

  /** Typed text to a number in the element's locale; NaN when unreadable. */
  protected parse(text: string): number {
    return parseNumber(this, text);
  }

  /** `v` limited to the bounds and rounded to the kept digits. */
  protected fit(v: number): number {
    return roundTo(clamp(v, this.min, this.max), this.decimals());
  }

  private snap(v: number): number {
    const step = this.stepSize;
    const base = Number.isFinite(this.min) ? this.min : 0;
    const snapped = base + Math.round(roundTo((v - base) / step, MAX_DECIMALS)) * step;
    return this.fit(snapped);
  }

  private step(n: number, user: boolean): void {
    const cur = this.valueAsNumber;
    const start = Number.isFinite(cur) ? cur : clamp(0, this.min, this.max);
    const next = this.snap(Number.isFinite(cur) ? start + n * this.stepSize : start);
    if (user) this.commit(next);
    else this.valueAsNumber = next;
  }

  private nudge(dir: number): void {
    if (this.isDisabled() || this.hasAttribute("readonly")) return;
    if (this.draft) this.commitText();
    this.step(dir, true);
  }

  private onPress = (e: PointerEvent, dir: number): void => {
    if (e.button !== 0 || this.isDisabled() || this.hasAttribute("readonly")) return;
    e.preventDefault();
    this.input.focus();
    this.pressed = true;
    this.nudge(dir);
    this.stopRepeat();
    const tick = (delay: number) => {
      this.repeat = window.setTimeout(() => {
        this.nudge(dir);
        tick(REPEAT_MS);
      }, delay);
    };
    tick(REPEAT_DELAY_MS);
  };

  private stopRepeat(): void {
    clearTimeout(this.repeat);
    this.repeat = 0;
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled()) return;
    const ro = this.hasAttribute("readonly");
    switch (e.key) {
      case "ArrowUp": if (!ro) this.nudge(1); break;
      case "ArrowDown": if (!ro) this.nudge(-1); break;
      case "PageUp": if (!ro) this.nudge(PAGE_STEPS); break;
      case "PageDown": if (!ro) this.nudge(-PAGE_STEPS); break;
      case "Home":
        if (ro || !Number.isFinite(this.min)) return;
        this.commit(this.fit(this.min));
        break;
      case "End":
        if (ro || !Number.isFinite(this.max)) return;
        this.commit(this.fit(this.max));
        break;
      case "Enter":
        if (this.draft) this.commitText();
        return;
      case "Escape":
        if (!this.draft) return;
        this.draft = false;
        this.render();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  /** Read the typed text: blank clears, unreadable reverts, a number is fitted. */
  private commitText(): void {
    if (!this.draft) return;
    this.draft = false;
    const text = this.input.value;
    if (text.trim() === "") {
      this.commit(NaN);
      return;
    }
    const v = this.parse(text);
    if (Number.isFinite(v)) this.commit(this.fit(v));
    else this.render();
  }

  /** A user change: reflect, then announce if the number changed. */
  private commit(v: number): void {
    this.touched = true;
    const before = this.valueAsNumber;
    const same = Number.isFinite(v) ? v === before : !Number.isFinite(before);
    if (same) {
      this.render();
      return;
    }
    this.valueAsNumber = v;
    fireValueChange(this, { value: Number.isFinite(v) ? v : null });
  }

  protected render(): void {
    const v = this.valueAsNumber;
    const has = Number.isFinite(v);
    const disabled = this.isDisabled();
    const ro = this.hasAttribute("readonly");
    const { input } = this;

    if (!this.draft) input.value = has ? this.display(v) : "";
    input.disabled = disabled;
    input.readOnly = ro;
    input.placeholder = this.getAttribute("placeholder") ?? "";
    const label = this.getAttribute("label");
    if (label) input.setAttribute("aria-label", label);
    else input.removeAttribute("aria-label");
    const { min, max } = this;
    for (const [attr, n] of [["aria-valuemin", min], ["aria-valuemax", max], ["aria-valuenow", v]] as const) {
      if (Number.isFinite(n)) input.setAttribute(attr, String(n));
      else input.removeAttribute(attr);
    }
    if (has) input.setAttribute("aria-valuetext", [this.affixes()[0], this.display(v), this.affixes()[1]].filter(Boolean).join(" "));
    else input.removeAttribute("aria-valuetext");
    input.toggleAttribute("aria-required", this.hasAttribute("required"));

    const stepper = this.showStepper();
    this.dec.hidden = this.inc.hidden = !stepper;
    this.dec.setAttribute("aria-label", this.getAttribute("decrement-label") ?? "Decrease");
    this.inc.setAttribute("aria-label", this.getAttribute("increment-label") ?? "Increase");
    this.dec.disabled = disabled || ro || (has && v <= min);
    this.inc.disabled = disabled || ro || (has && v >= max);
    if (this.dec.disabled || this.inc.disabled) this.stopRepeat();

    const [before, after] = this.affixes();
    this.lead.textContent = before;
    this.lead.hidden = !before;
    this.trail.textContent = after;
    this.trail.hidden = !after;
    this.toggleAttribute("data-affix", Boolean(before || after));
    this.toggleAttribute("data-form-disabled", this.formDisabled);

    const missing = this.hasAttribute("required") && !has;
    this.setFormValue(has ? String(v) : null);
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? this.getAttribute("required-message") ?? "Enter a number." : "", input);
    const invalid = missing && this.touched;
    input.setAttribute("aria-invalid", String(invalid || this.getAttribute("aria-invalid") === "true"));
    this.toggleAttribute("data-user-invalid", invalid);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-number-field": TalosNumberField;
  }
}
