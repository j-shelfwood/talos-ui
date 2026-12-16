/**
 * <talos-number-pad> — a keypad for entering a quantity by touch: digits 0-9,
 * clear and enter, under a readout of the number so far. Each key press
 * changes the value; Enter announces it as done with `talos:submit`.
 *
 *   <talos-number-pad name="qty" label="Quantity" max="999"></talos-number-pad>
 *
 * Keyboard: the keys are one tab stop (roving); arrows move through the 3 × 4
 * grid, Home / End go to the first / last key, Enter or Space press the focused
 * key. With focus anywhere in the pad, typing a digit enters it, Backspace
 * removes the last digit and Escape clears.
 *
 * A digit that would take the number past `max` or `max-length` is refused;
 * a leading zero is dropped.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the number entered, a whole number ≥ 0          (reflects)
 *   max           largest number accepted   (range 1..999999 step 1)
 *   max-length    most digits, 1-15                              (default 6) (range 1..15 step 1)
 *   label         accessible name of the pad          (default "Number pad")
 *   placeholder   readout text while empty                      (default "0")
 *   locale        BCP 47 tag for the readout's grouping  (default: nearest lang)
 *   clear-label   clear key name                          (default "Clear")
 *   enter-label   enter key name                          (default "Enter")
 *   disabled      no input; not submitted (flag)
 *   required      empty is invalid (valueMissing) (flag)
 *
 * Property: el.value: string — the digits, "" for none; el.valueAsNumber.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value: number | null } — on each key that changes it;
 *           talos:submit — detail = { value: number | null } — on Enter.
 *
 * Form-associated: submits the number (nothing while empty), resets, restores.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { formatNumber } from "./format";
import { clamp } from "../util";

const MAX_DIGITS = 15;
const DEFAULT_DIGITS = 6;
const COLS = 3;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "enter"] as const;
type Key = (typeof KEYS)[number];

const STYLE = /* css */ `
  :host {
    --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    --_edge-hover: var(--talos-edge-strong, hsl(0 0% 100% / 0.36));
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    --_bg: hsl(var(--talos-background-hsl, 0 0% 0%));
    --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.55));
    --_cut: var(--talos-chamfer-btn, 8px);
    --_dur: var(--talos-dur-fast, 180ms);
    display: inline-block;
    color-scheme: var(--talos-color-scheme, dark);
  }
  :host([hidden]) { display: none; }
  .readout {
    display: block;
    box-sizing: border-box;
    margin-bottom: 0.5rem;
    padding: 0.5rem 0.9rem;
    border: 1px solid var(--_edge);
    background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
    color: var(--_fg);
    font-family: var(--talos-font-mono, ui-monospace, monospace);
    font-size: 1.75rem;
    font-variant-numeric: tabular-nums;
    text-align: end;
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
  }
  .readout[data-empty] { color: var(--_muted); }
  .keys { display: grid; grid-template-columns: repeat(${COLS}, minmax(3.5rem, 1fr)); gap: 0.4rem; }
  .key {
    appearance: none;
    min-height: 3.25rem;
    border: 1px solid var(--_edge);
    border-radius: var(--talos-radius-sm, 2px);
    background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
    color: var(--_fg);
    font-family: var(--talos-font-display, system-ui);
    font-size: 1.25rem;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    transition: var(--talos-still, border-color var(--_dur) var(--talos-ease-out, ease), background-color var(--_dur) var(--talos-ease-out, ease));
  }
  .key:hover:not(:disabled) { border-color: var(--_edge-hover); background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.08); }
  .key:active:not(:disabled) { background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.14); }
  .key:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: 2px; }
  .key[data-key="clear"], .key[data-key="enter"] {
    font-size: calc(0.7rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud, 0.12em);
    text-transform: uppercase;
  }
  .key[data-key="clear"] { color: var(--_muted); }
  .key[data-key="enter"] { background: var(--_fg); border-color: var(--_fg); color: var(--_bg); }
  .key[data-key="enter"]:hover:not(:disabled) { background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.85); }
  .key:disabled, .key[aria-disabled="true"] { opacity: 0.45; cursor: not-allowed; }
  :host([static]) .key { transition: none; }
  @media (prefers-reduced-motion: reduce) { .key { transition: none; } }
  @media (forced-colors: active) {
    .readout { border-color: CanvasText; clip-path: none; }
    .key { border-color: ButtonText; color: ButtonText; }
    .key[data-key="enter"] { forced-color-adjust: none; background: ButtonText; color: ButtonFace; }
    .key:focus-visible { outline: 2px solid Highlight; }
  }
`;

export class TalosNumberPad extends FormControl {
  static get observedAttributes() {
    return ["value", "max", "max-length", "label", "placeholder", "locale", "clear-label", "enter-label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private readout: HTMLOutputElement;
  private keys: HTMLButtonElement[];
  private active = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <output class="readout" part="readout" aria-live="polite"></output>
      <div class="keys" part="keys" role="group">${KEYS.map((k) => `<button class="key" part="key" type="button" data-key="${k}">${/\d/.test(k) ? k : ""}</button>`).join("")}</div>`;
    this.readout = this.root.querySelector("output")!;
    this.keys = [...this.root.querySelectorAll<HTMLButtonElement>(".key")];
    const group = this.root.querySelector(".keys")!;
    group.addEventListener("click", (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>(".key");
      if (!btn || this.isDisabled()) return;
      this.active = this.keys.indexOf(btn);
      this.press(btn.dataset.key as Key);
    });
    this.root.addEventListener("keydown", this.onKeydown as EventListener);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "valueAsNumber"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    return (this.getAttribute("value") ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, this.maxLength);
  }
  set value(v: string) {
    if (v == null || String(v) === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get valueAsNumber(): number {
    const v = this.value;
    return v === "" ? NaN : Number(v);
  }
  set valueAsNumber(n: number) {
    this.value = Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : "";
  }

  private get maxLength(): number {
    return Math.round(clamp(num(this, "max-length", DEFAULT_DIGITS), 1, MAX_DIGITS));
  }

  /** Apply one key: a digit appends, clear empties, enter submits. */
  private press(key: Key | "backspace"): void {
    const cur = this.value;
    if (key === "enter") {
      const n = this.valueAsNumber;
      this.dispatchEvent(new CustomEvent("talos:submit", { detail: { value: Number.isFinite(n) ? n : null }, bubbles: true, composed: true }));
      return;
    }
    let next = cur;
    if (key === "clear") next = "";
    else if (key === "backspace") next = cur.slice(0, -1);
    else {
      const candidate = (cur === "0" ? "" : cur) + key;
      const max = num(this, "max", Infinity);
      if (candidate.length > this.maxLength || Number(candidate) > max) return;
      next = candidate;
    }
    if (next === cur) return;
    this.value = next;
    fireValueChange(this, { value: next === "" ? null : Number(next) });
  }

  private focusKey(i: number): void {
    this.active = clamp(i, 0, this.keys.length - 1);
    this.render();
    this.keys[this.active].focus();
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.ctrlKey || e.metaKey || e.altKey) return;
    const onKey = this.keys.includes(e.target as HTMLButtonElement);
    const i = onKey ? this.keys.indexOf(e.target as HTMLButtonElement) : this.active;
    if (/^\d$/.test(e.key)) this.press(e.key as Key);
    else if (e.key === "Backspace") this.press("backspace");
    else if (e.key === "Escape") this.press("clear");
    else if (e.key === "ArrowRight") this.focusKey(i + 1);
    else if (e.key === "ArrowLeft") this.focusKey(i - 1);
    else if (e.key === "ArrowDown") this.focusKey(i + COLS < this.keys.length ? i + COLS : i);
    else if (e.key === "ArrowUp") this.focusKey(i - COLS >= 0 ? i - COLS : i);
    else if (e.key === "Home") this.focusKey(0);
    else if (e.key === "End") this.focusKey(this.keys.length - 1);
    else return;
    e.preventDefault();
  };

  protected render(): void {
    const value = this.value;
    const disabled = this.isDisabled();
    const n = this.valueAsNumber;
    this.readout.textContent = value === "" ? this.getAttribute("placeholder") ?? "0" : formatNumber(this, n, { precision: 0 });
    this.readout.toggleAttribute("data-empty", value === "");
    const max = num(this, "max", Infinity);
    for (const [i, btn] of this.keys.entries()) {
      const key = btn.dataset.key as Key;
      btn.tabIndex = i === this.active ? 0 : -1;
      btn.disabled = disabled;
      if (key === "clear") {
        btn.textContent = "C";
        btn.setAttribute("aria-label", this.getAttribute("clear-label") ?? "Clear");
      } else if (key === "enter") {
        btn.textContent = "↵";
        btn.setAttribute("aria-label", this.getAttribute("enter-label") ?? "Enter");
      } else {
        // A digit that cannot be added reads as unavailable, not hidden.
        const candidate = (value === "0" ? "" : value) + key;
        btn.setAttribute("aria-disabled", String(candidate.length > this.maxLength || Number(candidate) > max));
      }
    }
    const group = this.root.querySelector(".keys")!;
    group.setAttribute("aria-label", this.getAttribute("label") ?? "Number pad");
    this.readout.setAttribute("aria-label", this.getAttribute("label") ?? "Number pad");
    this.toggleAttribute("data-form-disabled", this.formDisabled);
    const missing = this.hasAttribute("required") && value === "";
    this.setFormValue(disabled || value === "" ? null : value);
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Enter a number." : "", this.keys[0]);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-number-pad": TalosNumberPad;
  }
}
