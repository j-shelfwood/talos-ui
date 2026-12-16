/**
 * <talos-money-input> — an amount of money. The field shows the amount grouped
 * and to the currency's minor unit in the element's locale ("1,234.50"), with
 * the currency symbol on the side the locale writes it; the form submits the
 * raw number ("1234.5"). Typing, committing and the keyboard are those of
 * <talos-number-field>: Up / Down nudge by `step` (default 1), Enter commits,
 * Esc reverts; the stepper buttons show only when `step` is set.
 *
 *   <talos-money-input name="price" currency="EUR" locale="nl" label="Price" min="0"></talos-money-input>
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the number, a plain decimal ("12.5"); absent or blank is
 *                 no value                                        (reflects)
 *   min / max     bounds; absent is unbounded   (range -100000..100000 step 1)
 *   step          nudge size, > 0; set, it shows the stepper buttons
 *                 (default 1) (range 0.01..1000 step 0.01)
 *   precision     fraction digits     (default: the currency's minor unit)
 *   locale        BCP 47 tag for display, symbol side and typed text
 *                 (default: nearest lang)
 *   currency      ISO 4217 code                                   (default EUR)
 *   label         accessible name of the input                    (optional)
 *   placeholder   text shown while empty                          (optional)
 *   disabled      no typing or stepping; not submitted (flag)
 *   readonly      shown and submitted, not editable (flag)
 *   required      an empty value is invalid (valueMissing) (flag)
 *   decrement-label  decrement button name                 (default "Decrease")
 *   increment-label  increment button name                 (default "Increase")
 *   required-message validation message when required and empty
 *                 (default "Enter a number.")
 *   aria-invalid  "true" draws the danger edge (server-side validation)
 *
 * Property: el.value: string — the raw amount, "" for none; el.valueAsNumber.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value: number | null } — on a user commit or nudge.
 *
 * Form-associated as <talos-number-field>.
 */
import { num } from "./bands";
import { currencyParts, formatNumber } from "./format";
import { TalosNumberField } from "./talos-number-field";

export class TalosMoneyInput extends TalosNumberField {
  static get observedAttributes() {
    return ["value", "min", "max", "step", "precision", "locale", "currency", "label", "placeholder", "disabled", "readonly", "required", "decrement-label", "increment-label", "required-message", "aria-invalid"];
  }

  protected decimals(): number {
    const p = num(this, "precision", NaN);
    return Number.isFinite(p) ? super.decimals() : currencyParts(this).digits;
  }

  /** Amounts always group thousands, as on a price tag ("1.234,50"). */
  protected display(v: number): string {
    return formatNumber(this, v, { precision: this.decimals(), grouping: true });
  }

  /** A pasted amount may carry the symbol or the ISO code ("$1,234.50", "EUR 12"). */
  protected parse(text: string): number {
    const { symbol } = currencyParts(this);
    return super.parse(text.split(symbol).join("").replace(/\p{L}/gu, ""));
  }

  protected showStepper(): boolean {
    return this.getAttribute("step") !== null;
  }

  protected affixes(): [string, string] {
    const { symbol, leading } = currencyParts(this);
    return leading ? [symbol, ""] : ["", symbol];
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-money-input": TalosMoneyInput;
  }
}
