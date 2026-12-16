/**
 * <talos-one-time-code> — a code sent to the user (SMS, mail, authenticator),
 * entered in N single-character cells. Typing a character fills the cell and
 * moves on; a paste, or the platform's one-time-code autofill, fills every
 * cell from the focused one; Backspace clears and steps back. The first cell
 * carries `autocomplete="one-time-code"`, so iOS and Android offer the code.
 *
 *   <talos-one-time-code name="code" length="6" label="Verification code"></talos-one-time-code>
 *
 * Keyboard: a character fills and advances; Backspace clears the cell, or the
 * previous one when empty; Delete clears in place; Left / Right / Home / End
 * move between cells. Characters outside the mode are dropped.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the code typed so far                           (reflects)
 *   length        number of cells, 1-12                           (default 6) (range 1..12 step 1)
 *   mode          {"numeric" | "alphanumeric"} accepted characters; alphanumeric
 *                 is upper-cased                             (default numeric)
 *   label         accessible name of the group      (default "One-time code")
 *   cell-label    each cell's name; {n} and {total}
 *                 (default "Character {n} of {total}")
 *   disabled      no input; not submitted (flag)
 *   required      an incomplete code is invalid (flag)
 *   required-message validation message when required and incomplete
 *                 (default "Enter the full code.")
 *   aria-invalid  {"true" | "false"} "true" marks every cell invalid (a wrong code
 *                 from the server)
 *
 * Property: el.value: string; el.focus() focuses the first empty cell.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, complete } — on each user change; talos:complete —
 *           detail = { value } — when the last cell is filled.
 *
 * Form-associated: submits the code (nothing while empty), resets, restores;
 * `required` reports valueMissing while empty and tooShort while incomplete.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { clamp } from "../util";

const MAX_LENGTH = 12;
const DEFAULT_LENGTH = 6;

const STYLE = /* css */ `
  :host {
    --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    --_edge-hover: var(--talos-edge-strong, hsl(0 0% 100% / 0.36));
    --_edge-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.6);
    --_fill: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
    --_fill-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.07);
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    --_dur: var(--talos-dur-fast, 180ms);
    display: inline-block;
    color-scheme: var(--talos-color-scheme, dark);
  }
  :host([hidden]) { display: none; }
  :host([aria-invalid="true"]), :host([data-user-invalid]) {
    --_edge: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.7);
    --_edge-hover: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.85);
    --_edge-focus: hsl(var(--talos-danger-hsl, 0 70% 55%));
  }
  .cells { display: inline-flex; gap: 0.5rem; }
  .cell {
    box-sizing: border-box;
    width: 2.75rem;
    height: 3.25rem;
    padding: 0;
    border: 1px solid var(--_edge);
    border-radius: var(--talos-radius-sm, 2px);
    background: var(--_fill);
    color: var(--_fg);
    caret-color: var(--_fg);
    font-family: var(--talos-font-mono, ui-monospace, monospace);
    font-size: 1.4rem;
    text-align: center;
    outline: none;
    transition: var(--talos-still, border-color var(--_dur) var(--talos-ease-out, ease), background-color var(--_dur) var(--talos-ease-out, ease));
  }
  .cell:hover { border-color: var(--_edge-hover); }
  .cell:focus { border-color: var(--_edge-focus); background: var(--_fill-focus); }
  .cell[data-filled] { border-color: var(--_edge-hover); }
  :host([aria-invalid="true"]) .cell, :host([data-user-invalid]) .cell { border-style: dashed; }
  .cell:disabled { opacity: 0.5; cursor: not-allowed; }
  :host([static]) .cell { transition: none; }
  @media (prefers-reduced-motion: reduce) { .cell { transition: none; } }
  @media (forced-colors: active) {
    .cell { border-color: CanvasText; }
    .cell:focus { outline: 2px solid Highlight; outline-offset: 1px; }
  }
`;

export class TalosOneTimeCode extends FormControl {
  static get observedAttributes() {
    return ["value", "length", "mode", "label", "cell-label", "disabled", "required", "required-message", "aria-invalid"];
  }

  private root: ShadowRoot;
  private group: HTMLElement;
  private cells: HTMLInputElement[] = [];
  /** An incomplete code draws the danger edge only after a failed submit. */
  private touched = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style><div class="cells" part="cells" role="group"></div>`;
    this.group = this.root.querySelector(".cells")!;
    this.group.addEventListener("input", this.onInput);
    this.group.addEventListener("change", (e) => e.stopPropagation());
    this.group.addEventListener("keydown", this.onKeydown);
    this.group.addEventListener("paste", this.onPaste);
    this.group.addEventListener("focusin", this.onFocusIn);
    this.addEventListener("invalid", () => {
      this.touched = true;
      this.render();
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  formResetCallback(): void {
    this.touched = false;
    super.formResetCallback();
  }

  get value(): string {
    return this.clean(this.getAttribute("value") ?? "").slice(0, this.length);
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get length(): number {
    return Math.round(clamp(num(this, "length", DEFAULT_LENGTH), 1, MAX_LENGTH));
  }

  /** Focus the first empty cell, or the last one when the code is full. */
  focus(options?: FocusOptions): void {
    (this.cells[Math.min(this.value.length, this.length - 1)] ?? this.cells[0])?.focus(options);
  }

  private get numeric(): boolean {
    return this.getAttribute("mode") !== "alphanumeric";
  }

  /** `text` with every character outside the mode dropped (alphanumeric upper-cased). */
  private clean(text: string): string {
    return this.numeric ? text.replace(/\D/g, "") : text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  /** Write `chars` from cell `i` on (truncated to the cells), focus the cell after. */
  private fill(i: number, chars: string): void {
    const v = this.value;
    const at = Math.min(i, v.length);
    this.commit((v.slice(0, at) + chars + v.slice(at + chars.length)).slice(0, this.length), at + chars.length);
  }

  /** Remove the character in cell `i`; later ones move up a cell. */
  private deleteCell(i: number, focusAt: number): void {
    const v = this.value;
    this.commit(v.slice(0, i) + v.slice(i + 1), focusAt);
  }

  /** A user change to `next`: reflect, focus, announce. */
  private commit(next: string, focusAt: number): void {
    const changed = next !== this.value;
    this.value = next;
    this.render();
    this.cells[clamp(focusAt, 0, this.length - 1)]?.focus();
    if (!changed) return;
    const complete = next.length === this.length;
    fireValueChange(this, { value: next, complete });
    if (complete) this.dispatchEvent(new CustomEvent("talos:complete", { detail: { value: next }, bubbles: true, composed: true }));
  }

  private indexOf(target: EventTarget | null): number {
    return this.cells.indexOf(target as HTMLInputElement);
  }

  private onInput = (e: Event): void => {
    e.stopPropagation();
    const i = this.indexOf(e.target);
    if (i < 0) return;
    const raw = this.cells[i].value;
    const old = this.value[i];
    // One key on a filled cell leaves two characters: keep the new one.
    // More (the first cell's autofill) fill onward.
    const typed = old !== undefined && raw.length === 2 && raw.includes(old) ? this.clean(raw[0] === old ? raw[1] : raw[0]) : this.clean(raw);
    if (!typed) {
      this.render();
      return;
    }
    this.fill(i, typed);
  };

  private onPaste = (e: ClipboardEvent): void => {
    const i = this.indexOf(e.target);
    if (i < 0 || this.isDisabled()) return;
    e.preventDefault();
    const chars = this.clean(e.clipboardData?.getData("text") ?? "");
    if (chars) this.fill(chars.length >= this.length ? 0 : i, chars);
  };

  /** A cell past the first empty one is not reachable: focus moves to the empty one. */
  private onFocusIn = (e: FocusEvent): void => {
    const i = this.indexOf(e.target);
    const first = Math.min(this.value.length, this.length - 1);
    if (i > first) this.cells[first].focus();
    else this.cells[i]?.select();
  };

  private onKeydown = (e: KeyboardEvent): void => {
    const i = this.indexOf(e.target);
    if (i < 0 || this.isDisabled()) return;
    const len = this.value.length;
    switch (e.key) {
      case "Backspace":
        if (i < len) this.deleteCell(i, i);
        else if (i > 0) this.deleteCell(i - 1, i - 1);
        break;
      case "Delete":
        if (i < len) this.deleteCell(i, i);
        break;
      case "ArrowLeft": this.cells[Math.max(0, i - 1)].focus(); break;
      case "ArrowRight": this.cells[Math.min(len, i + 1, this.length - 1)].focus(); break;
      case "Home": this.cells[0].focus(); break;
      case "End": this.cells[Math.min(len, this.length - 1)].focus(); break;
      default:
        return;
    }
    e.preventDefault();
  };

  protected render(): void {
    const n = this.length;
    if (this.cells.length !== n) {
      this.cells = Array.from({ length: n }, (_, i) => {
        const c = document.createElement("input");
        c.className = "cell";
        c.setAttribute("part", "cell");
        c.autocomplete = i === 0 ? "one-time-code" : "off";
        c.spellcheck = false;
        return c;
      });
      this.group.replaceChildren(...this.cells);
    }
    const value = this.value;
    const disabled = this.isDisabled();
    const tmpl = this.getAttribute("cell-label") ?? "Character {n} of {total}";
    const invalidAttr = this.getAttribute("aria-invalid") === "true";
    this.cells.forEach((c, i) => {
      const ch = value[i] ?? "";
      if (c.value !== ch) c.value = ch;
      c.toggleAttribute("data-filled", Boolean(ch));
      c.inputMode = this.numeric ? "numeric" : "text";
      c.setAttribute("autocapitalize", this.numeric ? "off" : "characters");
      // The first cell takes the whole code from autofill; the rest one character.
      c.maxLength = i === 0 ? n : 2;
      c.disabled = disabled;
      // Only the next cell to fill is in the tab order (and any filled one before it).
      c.tabIndex = i <= value.length ? 0 : -1;
      c.setAttribute("aria-label", tmpl.replace("{n}", String(i + 1)).replace("{total}", String(n)));
    });
    this.group.setAttribute("aria-label", this.getAttribute("label") ?? "One-time code");
    this.toggleAttribute("data-form-disabled", this.formDisabled);

    const required = this.hasAttribute("required");
    const flags: ValidityStateFlags = required && !value ? { valueMissing: true } : required && value.length < n ? { tooShort: true } : {};
    this.setFormValue(value || null);
    this.setValidity(flags, Object.keys(flags).length ? this.getAttribute("required-message") ?? "Enter the full code." : "", this.cells[Math.min(value.length, n - 1)]);
    const invalid = (Object.keys(flags).length > 0 && this.touched) || invalidAttr;
    this.cells.forEach((c) => c.setAttribute("aria-invalid", String(invalid)));
    this.toggleAttribute("data-user-invalid", invalid && !invalidAttr);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-one-time-code": TalosOneTimeCode;
  }
}
