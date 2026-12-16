/**
 * <talos-edit-in-place> — text that becomes an input when activated, to rename
 * something without a form. At rest it is a button showing the value; a click,
 * Enter or Space swaps in a text field with the value selected. Enter or blur
 * commits, Esc reverts; either way focus returns to the button.
 *
 *   <talos-edit-in-place name="title" label="Run name" value="Nightly backup"></talos-edit-in-place>
 *
 * A commit that leaves the text unchanged fires nothing; a blank commit on a
 * `required` element reverts.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the text                                        (reflects)
 *   label         what is being edited; names the field and the button
 *   placeholder   shown when the value is empty     (default "Untitled")
 *   edit-label    the button's action word              (default "Edit")
 *   maxlength     longest text accepted                           (optional)
 *   disabled      not editable; not submitted (flag)
 *   required      a blank commit reverts (flag)
 *   editing       the field is open; set it to open, remove it to cancel (reflects)
 *
 * Property: el.value: string; el.editing: boolean; el.edit() opens the field.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, previous } — on a commit that changed the text.
 *
 * Form-associated: submits the text, resets to the initial `value`, restores,
 * and a disabled fieldset or form disables it.
 */
import { num, upgradeProps } from "./bands";
import { FIELD_CSS } from "./field";
import { FormControl, fireValueChange } from "./form";

const STYLE = /* css */ `
  ${FIELD_CSS}
  :host { display: inline-block; max-width: 100%; }
  .display {
    appearance: none;
    display: inline-flex;
    align-items: baseline;
    gap: 0.5rem;
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    padding: 0.2rem 0.35rem;
    border: 0;
    border-bottom: 1px dashed transparent;
    background: transparent;
    color: var(--_fg);
    font: inherit;
    text-align: start;
    cursor: text;
    transition: var(--talos-still, border-color var(--_dur) var(--talos-ease-out, ease), background-color var(--_dur) var(--talos-ease-out, ease));
  }
  .display:hover { border-bottom-color: var(--_edge-hover); background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04); }
  .display:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: 2px; }
  .display:disabled { cursor: default; border-bottom-color: transparent; background: transparent; }
  .display[data-empty] .text { color: var(--_muted); font-style: italic; }
  .text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .field { min-height: 0; }
  /* Same inset as the button, so the text does not jump when the field opens. */
  .control { padding: calc(0.2rem - 1px) calc(0.35rem - 1px); }
  :host(:not([editing])) .field, :host([editing]) .display { display: none; }
  :host([static]) .display { transition: none; }
  @media (prefers-reduced-motion: reduce) { .display { transition: none; } }
  @media (forced-colors: active) {
    .display:hover { border-bottom-color: CanvasText; }
    .display:focus-visible { outline: 2px solid Highlight; }
  }
`;

export class TalosEditInPlace extends FormControl {
  static get observedAttributes() {
    return ["value", "label", "placeholder", "edit-label", "maxlength", "disabled", "required", "editing"];
  }

  private root: ShadowRoot;
  private display: HTMLButtonElement;
  private text: HTMLElement;
  private hint: HTMLElement;
  private input: HTMLInputElement;
  /** Set while a commit or cancel closes the field, so its blur commits nothing. */
  private closing = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <button class="display" part="display" type="button"><span class="text" part="text"></span><span class="sr"></span></button>
      <div class="field" part="field"><input class="control" part="input" autocomplete="off"></div>`;
    this.display = this.root.querySelector(".display")!;
    this.text = this.root.querySelector(".text")!;
    this.hint = this.root.querySelector(".sr")!;
    this.input = this.root.querySelector("input")!;
    this.display.addEventListener("click", () => this.edit());
    this.input.addEventListener("input", (e) => e.stopPropagation());
    this.input.addEventListener("change", (e) => e.stopPropagation());
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.close(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.close(false);
      }
    });
    this.input.addEventListener("blur", () => {
      if (!this.closing && this.editing) this.close(true, false);
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "editing"]);
    this.render();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected) return;
    if (name === "editing" && (old === null) !== (value === null)) {
      if (value !== null) this.open();
      else this.render();
      return;
    }
    this.render();
  }

  get value(): string { return this.getAttribute("value") ?? ""; }
  set value(v: string) { this.setAttribute("value", v == null ? "" : String(v)); }

  get editing(): boolean { return this.hasAttribute("editing"); }
  set editing(v: boolean) { this.toggleAttribute("editing", Boolean(v)); }

  /** Open the field with the text selected. */
  edit(): void {
    if (this.isDisabled()) return;
    if (this.editing) this.input.focus();
    else this.editing = true;
  }

  private open(): void {
    if (this.isDisabled()) {
      this.removeAttribute("editing");
      return;
    }
    this.input.value = this.value;
    this.render();
    this.input.focus();
    this.input.select();
  }

  /** Close the field, committing its text or not; focus goes back to the button unless it left. */
  private close(commit: boolean, refocus = true): void {
    const previous = this.value;
    const next = this.input.value;
    const blankRequired = this.hasAttribute("required") && next.trim() === "";
    this.closing = true;
    this.removeAttribute("editing");
    if (refocus) this.display.focus();
    this.closing = false;
    if (!commit || blankRequired || next === previous) return;
    this.value = next;
    fireValueChange(this, { value: next, previous });
  }

  protected render(): void {
    const disabled = this.isDisabled();
    if (disabled && this.editing) {
      this.closing = true;
      this.removeAttribute("editing");
      this.closing = false;
      return;
    }
    const value = this.value;
    const label = this.getAttribute("label");
    this.text.textContent = value || (this.getAttribute("placeholder") ?? "Untitled");
    this.display.toggleAttribute("data-empty", !value);
    this.hint.textContent = `, ${this.getAttribute("edit-label") ?? "Edit"}${label ? ` ${label}` : ""}`;
    this.display.disabled = disabled;
    if (label) this.input.setAttribute("aria-label", label);
    else this.input.removeAttribute("aria-label");
    const max = num(this, "maxlength", NaN);
    if (Number.isFinite(max) && max >= 0) this.input.maxLength = Math.round(max);
    else this.input.removeAttribute("maxlength");
    this.input.required = this.hasAttribute("required");
    this.toggleAttribute("data-form-disabled", this.formDisabled);
    this.setFormValue(disabled ? null : value);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-edit-in-place": TalosEditInPlace;
  }
}
