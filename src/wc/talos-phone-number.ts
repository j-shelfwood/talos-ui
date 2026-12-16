/**
 * <talos-phone-number> — a phone number as a country (with its calling code)
 * and a national number, submitted in E.164 form ("+31612345678"). The
 * country is a native select, listed by name in the element's locale; the
 * national number is typed freely. Typing or pasting an international number
 * ("+44 20 7946 0000", "0044...") switches the country to match.
 *
 *   <talos-phone-number name="phone" country="NL" label="Phone"></talos-phone-number>
 *
 * The national number commits on Enter or blur, the country on selection;
 * one trunk prefix 0 is dropped ("06 1234 5678" in NL → +31612345678), except
 * for Italy, San Marino and the Vatican, where the 0 is part of the number.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the number in E.164 form; sets the country too  (reflects)
 *   country       ISO 3166-1 alpha-2 of the selected country
 *                 (default: the locale's region, else US)         (reflects)
 *   countries     comma list of ISO codes to offer, in that order (default: all)
 *   locale        BCP 47 tag for the country names    (default: nearest lang)
 *   label         accessible name of the number field             (optional)
 *   country-label accessible name of the country select   (default "Country")
 *   placeholder   text shown while the number is empty           (optional)
 *   disabled      no editing; not submitted (flag)
 *   required      an empty number is invalid (valueMissing) (flag)
 *   required-message validation message when required and empty
 *                 (default "Enter a phone number.")
 *   invalid-message  validation message for a number too short or too long,
 *                 or from a country not in `countries`
 *                 (default "Enter a valid phone number.")
 *   aria-invalid  {"true" | "false"} "true" draws the danger edge (server-side validation)
 *
 * Property: el.value: string (E.164, "" for none); el.country: string (ISO);
 *           el.national: string (the digits typed, read-only).
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, country } — on a user change of either part.
 *
 * Form-associated: submits the E.164 number (nothing while empty), resets,
 * restores; valueMissing when required and empty, typeMismatch for fewer than
 * 4 national digits or more than 15 in all; the danger edge shows once the
 * user changed it or a submit failed.
 */
import { upgradeProps } from "./bands";
import { FIELD_CSS } from "./field";
import { FormControl, fireValueChange } from "./form";
import { localeOf } from "./format";
import { COUNTRIES, countryOf, E164_MAX, flagOf, fromE164, NATIONAL_MIN, toE164, type Country } from "./phone";

const STYLE = /* css */ `
  ${FIELD_CSS}
  /* The number input is first in the tree, so focus delegation lands on it;
     the country sits before it visually. */
  .cc {
    order: -1;
    position: relative;
    flex: none;
    align-self: stretch;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0 0.6rem 0 calc(0.85rem - 1px);
    border-right: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
    color: var(--_fg);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.75rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    white-space: nowrap;
  }
  .cc::after {
    content: "";
    width: 8px;
    height: 5px;
    background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.5);
    clip-path: polygon(0 0, 50% 70%, 100% 0, 100% 18%, 50% 100%, 0 18%);
  }
  .cc:hover { background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06); }
  .cc:has(select:focus-visible) { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: -3px; }
  .cc select {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
    font: inherit;
  }
  .cc select:disabled { cursor: not-allowed; }
  .control { font-variant-numeric: tabular-nums; }
  @media (forced-colors: active) {
    .cc:has(select:focus-visible) { outline: 2px solid Highlight; }
    .cc::after { background: CanvasText; }
  }
`;

/** The region of a BCP 47 tag ("nl-NL" → NL), or undefined. */
function regionOf(locale: string | undefined): string | undefined {
  if (!locale) return undefined;
  try {
    return new Intl.Locale(locale).maximize().region;
  } catch {
    return undefined;
  }
}

export class TalosPhoneNumber extends FormControl {
  static get observedAttributes() {
    return ["value", "country", "countries", "locale", "label", "country-label", "placeholder", "disabled", "required", "required-message", "invalid-message", "aria-invalid"];
  }

  private root: ShadowRoot;
  private select: HTMLSelectElement;
  private ccText: HTMLElement;
  private input: HTMLInputElement;
  /** The option list was built for this countries/locale pair. */
  private built = "";
  /** The user typed since the last commit: a render keeps their text. */
  private draft = false;
  private touched = false;
  /** An international number from a country not offered: shown, not submitted, invalid. */
  private foreign: string | null = null;
  /** The `country` attribute at first connect, restored by a form reset. */
  private initialCountry: string | null | undefined;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="field" part="field">
        <input class="control" part="input" type="tel" inputmode="tel" autocomplete="tel-national">
        <label class="cc" part="country"><span class="cc-text"></span><select></select></label>
      </div>`;
    this.select = this.root.querySelector("select")!;
    this.ccText = this.root.querySelector(".cc-text")!;
    this.input = this.root.querySelector("input")!;
    this.select.addEventListener("input", (e) => e.stopPropagation());
    this.select.addEventListener("change", (e) => {
      e.stopPropagation();
      this.commit(countryOf(this.select.value) ?? this.currentCountry(), this.draft ? this.input.value : this.national);
    });
    this.input.addEventListener("input", this.onInput);
    this.input.addEventListener("change", (e) => {
      e.stopPropagation();
      this.commitText();
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && this.draft) this.commitText();
    });
    this.addEventListener("invalid", () => {
      this.touched = true;
      this.render();
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "country"]);
    if (this.initialCountry === undefined) this.initialCountry = this.getAttribute("country");
    this.render();
  }

  attributeChangedCallback(name: string): void {
    if (name === "value") {
      this.draft = false;
      this.foreign = null;
    }
    if (this.isConnected) this.render();
  }

  formResetCallback(): void {
    this.touched = false;
    this.draft = false;
    this.foreign = null;
    if (this.initialCountry == null) this.removeAttribute("country");
    else this.setAttribute("country", this.initialCountry);
    super.formResetCallback();
  }

  get value(): string {
    const v = this.getAttribute("value") ?? "";
    const parsed = fromE164(v, this.getAttribute("country"));
    return parsed ? toE164(parsed.country, parsed.national) : "";
  }
  set value(v: string) {
    if (v == null || String(v).trim() === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get country(): string { return this.currentCountry().iso; }
  set country(iso: string) { this.setAttribute("country", String(iso).toUpperCase()); }

  /** The national digits of the current value. */
  get national(): string {
    const parsed = fromE164(this.getAttribute("value") ?? "", this.getAttribute("country"));
    return parsed?.national ?? "";
  }

  private offered(): Country[] {
    const list = (this.getAttribute("countries") ?? "").split(",").map((c) => countryOf(c)).filter((c): c is Country => Boolean(c));
    return list.length ? list : [...COUNTRIES];
  }

  /** The country attribute, else the value's country, else the locale's region, else US. */
  private currentCountry(): Country {
    const offered = this.offered();
    const inList = (c: Country | undefined) => (c && offered.some((o) => o.iso === c.iso) ? c : undefined);
    const fromValue = fromE164(this.getAttribute("value") ?? "", this.getAttribute("country"))?.country;
    return (
      inList(fromValue) ??
      inList(countryOf(this.getAttribute("country"))) ??
      inList(countryOf(regionOf(localeOf(this)))) ??
      inList(countryOf("US")) ??
      offered[0]
    );
  }

  private onInput = (e: Event): void => {
    e.stopPropagation();
    this.draft = true;
    this.foreign = null;
    // An international number typed or pasted switches the country at once.
    const intl = fromE164(this.input.value, this.country);
    if (intl && this.offered().some((c) => c.iso === intl.country.iso) && intl.country.iso !== this.select.value) {
      this.select.value = intl.country.iso;
      this.renderCountryText(intl.country);
    }
  };

  private commitText(): void {
    this.draft = false;
    const text = this.input.value;
    const intl = fromE164(text, this.country);
    if (intl && !this.offered().some((c) => c.iso === intl.country.iso)) {
      // Never re-code a foreign number into the selected country: refuse it.
      const had = this.value;
      this.touched = true;
      this.value = "";
      this.foreign = text;
      this.render();
      if (had) fireValueChange(this, { value: "", country: this.country });
      return;
    }
    this.commit(intl ? intl.country : countryOf(this.select.value) ?? this.currentCountry(), intl ? intl.national : text);
  }

  /** A user change: reflect both parts, announce when the E.164 number or country changed. */
  private commit(country: Country, national: string): void {
    this.touched = true;
    const before = [this.value, this.country].join();
    const next = toE164(country, national);
    this.draft = false;
    this.setAttribute("country", country.iso);
    this.value = next;
    this.render();
    if ([this.value, this.country].join() !== before) fireValueChange(this, { value: this.value, country: this.country });
  }

  private renderCountryText(c: Country): void {
    this.ccText.textContent = `${flagOf(c.iso)} +${c.dial}`;
  }

  private buildOptions(): void {
    const locale = localeOf(this);
    const key = `${this.getAttribute("countries") ?? ""}|${locale ?? ""}`;
    if (key === this.built) return;
    this.built = key;
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(locale ? [locale] : undefined, { type: "region" });
    } catch {
      names = null;
    }
    const nameOf = (iso: string) => {
      try {
        return names?.of(iso) ?? iso;
      } catch {
        return iso;
      }
    };
    const list = this.offered().map((c) => ({ c, name: nameOf(c.iso) }));
    if (!this.getAttribute("countries")) list.sort((a, b) => a.name.localeCompare(b.name, locale));
    this.select.replaceChildren(
      ...list.map(({ c, name }) => {
        const o = document.createElement("option");
        o.value = c.iso;
        o.textContent = `${name} (+${c.dial})`;
        return o;
      }),
    );
  }

  protected render(): void {
    this.buildOptions();
    const country = this.currentCountry();
    const disabled = this.isDisabled();
    this.select.value = country.iso;
    this.renderCountryText(country);
    this.select.disabled = disabled;
    this.select.setAttribute("aria-label", this.getAttribute("country-label") ?? "Country");
    const national = this.national;
    if (this.foreign !== null) this.input.value = this.foreign;
    else if (!this.draft) this.input.value = national;
    this.input.disabled = disabled;
    this.input.placeholder = this.getAttribute("placeholder") ?? "";
    const label = this.getAttribute("label");
    if (label) this.input.setAttribute("aria-label", label);
    else this.input.removeAttribute("aria-label");
    this.input.toggleAttribute("aria-required", this.hasAttribute("required"));
    this.toggleAttribute("data-form-disabled", this.formDisabled);

    const value = this.value;
    const digits = value.replace(/\D/g, "");
    const bad = this.foreign !== null || (Boolean(value) && (national.length < NATIONAL_MIN || digits.length > E164_MAX));
    const missing = !value && !bad && this.hasAttribute("required");
    this.setFormValue(disabled || !value ? null : value);
    if (missing) this.setValidity({ valueMissing: true }, this.getAttribute("required-message") ?? "Enter a phone number.", this.input);
    else if (bad) this.setValidity({ typeMismatch: true }, this.getAttribute("invalid-message") ?? "Enter a valid phone number.", this.input);
    else this.setValidity({});
    const invalid = (missing || bad) && this.touched;
    this.input.setAttribute("aria-invalid", String(invalid || this.getAttribute("aria-invalid") === "true"));
    this.toggleAttribute("data-user-invalid", invalid);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-phone-number": TalosPhoneNumber;
  }
}
