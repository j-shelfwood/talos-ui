/**
 * <talos-tag-input> — free-entry tags. Text typed into the field becomes a tag
 * on Enter, a comma or blur; a paste splits on commas and new lines. Tags show
 * as chips before the text; a repeated tag is ignored.
 *
 *   <talos-tag-input name="labels" label="Labels" value="ops,nightly"></talos-tag-input>
 *
 * Keyboard: Enter / comma add the typed text; Backspace in an empty field
 * removes the last tag; Left at the start of the field moves onto the chips,
 * Left / Right move between them and back to the field, Backspace / Delete
 * remove the focused chip. Each chip's remove button also removes it by click.
 * Additions and removals are announced through a polite status.
 *
 * Attributes:
 *   name          form field name                                 (optional)
 *   value         the tags, a comma-separated list                (reflects)
 *   label         accessible name of the field                    (optional)
 *   placeholder   text shown while the field is empty             (optional)
 *   max           most tags allowed, 1-100   (default 100) (range 1..100 step 1)
 *   disabled      no editing; not submitted (flag)
 *   required      no tags is invalid (valueMissing) (flag)
 *   remove-label  chip remove button name; {tag} is the tag (default "Remove {tag}")
 *   added-label   announcement after an add; {tag}          (default "{tag} added")
 *   removed-label  announcement after a removal; {tag}    (default "{tag} removed")
 *   required-message  validation message when required and empty
 *                 (default "Add at least one tag.")
 *   aria-invalid  {"true" | "false"} "true" draws the danger edge (server-side validation)
 *
 * Property: el.value: string[] (set a list or a comma string); el.addTag(tag),
 *           el.removeTag(tag) change it without events.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, added?, removed? } — on each user change.
 *
 * Form-associated: one form entry per tag (nothing without tags or `name`),
 * resets to its initial `value`, restores, reports valueMissing for an empty
 * `required` field and draws the danger edge once the user changed it or a
 * submit failed.
 */
import { num, upgradeProps } from "./bands";
import { FIELD_CSS } from "./field";
import { FormControl, fireValueChange } from "./form";
import { clamp } from "../util";

const MAX_TAGS = 100;

const STYLE = /* css */ `
  ${FIELD_CSS}
  :host { display: block; }
  .field { flex-wrap: wrap; gap: 0.35rem; padding: calc(0.375rem - 1px) 1.25rem calc(0.375rem - 1px) calc(0.75rem - 1px); cursor: text; }
  .control { padding: 0.375rem 0.25rem; flex: 1 1 6rem; }
  .chips { display: contents; }
  /* Chips lead visually; the input stays first in the tree for delegatesFocus. */
  .chip {
    order: -1;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    max-width: 100%;
    padding: 0.1rem 0.15rem 0.1rem 0.5rem;
    border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    border-radius: var(--talos-radius-sm, 2px);
    background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06);
    color: var(--_fg);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.7rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
    white-space: nowrap;
    outline: none;
  }
  .chip:focus-visible, .chip:focus { border-color: var(--_edge-focus); background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.14); }
  .text { overflow: hidden; text-overflow: ellipsis; }
  .remove {
    appearance: none;
    border: 0;
    padding: 0 0.3rem;
    background: transparent;
    color: var(--_muted);
    font: inherit;
    line-height: 1;
    cursor: pointer;
  }
  .remove:hover { color: var(--_fg); }
  .remove:disabled { cursor: not-allowed; }
  @media (forced-colors: active) {
    .chip { border-color: ButtonText; }
    .chip:focus { outline: 2px solid Highlight; }
  }
`;

/** A comma list or array as trimmed, non-empty, distinct tags. */
function parseTags(v: string | readonly string[] | null): string[] {
  const list = Array.isArray(v) ? v : String(v ?? "").split(/[,\n]/);
  return [...new Set(list.map((t) => String(t).trim()).filter(Boolean))];
}

export class TalosTagInput extends FormControl {
  static get observedAttributes() {
    return ["name", "value", "label", "placeholder", "max", "disabled", "required", "remove-label", "required-message", "aria-invalid"];
  }

  private root: ShadowRoot;
  private field: HTMLElement;
  private chips: HTMLElement;
  private input: HTMLInputElement;
  private status: HTMLElement;
  private touched = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="field" part="field">
        <input class="control" part="input" autocomplete="off" spellcheck="false" enterkeyhint="enter">
        <div class="chips" role="list"></div>
      </div>
      <div class="sr" role="status"></div>`;
    this.field = this.root.querySelector(".field")!;
    this.chips = this.root.querySelector(".chips")!;
    this.input = this.root.querySelector("input")!;
    this.status = this.root.querySelector("[role=status]")!;
    this.input.addEventListener("input", this.onInput);
    this.input.addEventListener("change", (e) => e.stopPropagation());
    this.input.addEventListener("keydown", this.onInputKey);
    this.input.addEventListener("paste", this.onPaste);
    this.input.addEventListener("blur", () => this.commitText());
    this.chips.addEventListener("keydown", this.onChipKey);
    this.chips.addEventListener("click", (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>(".remove");
      const tag = btn?.closest<HTMLElement>(".chip")?.dataset.tag;
      if (tag !== undefined && !this.isDisabled()) this.userRemove(tag);
    });
    this.field.addEventListener("pointerdown", (e) => {
      if (e.target === this.field) {
        e.preventDefault();
        this.input.focus();
      }
    });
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
    this.input.value = "";
    super.formResetCallback();
  }

  get value(): string[] {
    return parseTags(this.getAttribute("value")).slice(0, this.max);
  }
  set value(v: string | string[]) {
    const tags = parseTags(v);
    if (tags.length) this.setAttribute("value", tags.join(","));
    else this.removeAttribute("value");
  }

  get max(): number {
    return Math.round(clamp(num(this, "max", MAX_TAGS), 1, MAX_TAGS));
  }

  /** Add a tag (no events). False when blank, repeated or over `max`. */
  addTag(tag: string): boolean {
    const t = parseTags([tag.replace(/,/g, " ")])[0];
    const tags = this.value;
    if (!t || tags.includes(t) || tags.length >= this.max) return false;
    this.value = [...tags, t];
    return true;
  }

  /** Remove a tag (no events). False when it is not there. */
  removeTag(tag: string): boolean {
    const tags = this.value;
    if (!tags.includes(tag)) return false;
    this.value = tags.filter((t) => t !== tag);
    return true;
  }

  private announce(key: "added-label" | "removed-label", tag: string): void {
    const tmpl = this.getAttribute(key) ?? (key === "added-label" ? "{tag} added" : "{tag} removed");
    this.status.textContent = tmpl.replace("{tag}", tag);
  }

  /** Add each of `texts` the user entered; announce the ones that were new. */
  private userAdd(texts: string[]): void {
    const added = texts.map((t) => t.trim()).filter((t) => this.addTag(t));
    if (!added.length) return;
    this.touched = true;
    this.announce("added-label", added.join(", "));
    fireValueChange(this, { value: this.value, added });
  }

  /** Remove `tag`; focus then goes to the chip of `focusTag`, else the field. */
  private userRemove(tag: string, focusTag?: string): void {
    if (!this.removeTag(tag)) return;
    this.touched = true;
    this.announce("removed-label", tag);
    (this.chipEls().find((c) => c.dataset.tag === focusTag) ?? this.input).focus();
    fireValueChange(this, { value: this.value, removed: [tag] });
  }

  private commitText(): void {
    const text = this.input.value;
    if (!text.trim()) return;
    this.input.value = "";
    this.userAdd(text.split(/[,\n]/));
  }

  private onInput = (e: Event): void => {
    e.stopPropagation();
    // A comma typed (or a soft keyboard's comma) ends the tag.
    if (this.input.value.includes(",")) this.commitText();
  };

  private onPaste = (e: ClipboardEvent): void => {
    const text = e.clipboardData?.getData("text") ?? "";
    if (!/[,\n]/.test(text) || this.isDisabled()) return;
    e.preventDefault();
    const parts = (this.input.value + text).split(/[,\n]/);
    // The text after the last separator stays in the field, still being typed.
    this.input.value = parts.pop()!.trimStart();
    this.userAdd(parts);
  };

  private chipEls(): HTMLElement[] {
    return [...this.chips.querySelectorAll<HTMLElement>(".chip")];
  }

  private onInputKey = (e: KeyboardEvent): void => {
    if (this.isDisabled()) return;
    const atStart = this.input.selectionStart === 0 && this.input.selectionEnd === 0;
    if (e.key === "Enter") {
      if (!this.input.value.trim()) return;
      e.preventDefault();
      this.commitText();
    } else if (e.key === "Backspace" && this.input.value === "") {
      const last = this.value.at(-1);
      if (last === undefined) return;
      e.preventDefault();
      this.userRemove(last);
    } else if (e.key === "ArrowLeft" && atStart) {
      const chips = this.chipEls();
      if (!chips.length) return;
      e.preventDefault();
      chips.at(-1)!.focus();
    }
  };

  private onChipKey = (e: KeyboardEvent): void => {
    const chip = (e.target as Element).closest<HTMLElement>(".chip");
    if (!chip || this.isDisabled()) return;
    const chips = this.chipEls();
    const i = chips.indexOf(chip);
    switch (e.key) {
      case "ArrowLeft": chips[Math.max(0, i - 1)].focus(); break;
      case "ArrowRight": (chips[i + 1] ?? this.input).focus(); break;
      case "Home": chips[0].focus(); break;
      case "End": this.input.focus(); break;
      case "Backspace":
      case "Delete":
        this.userRemove(chip.dataset.tag!, (chips[i + 1] ?? (e.key === "Backspace" ? chips[i - 1] : undefined))?.dataset.tag);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  protected render(): void {
    const tags = this.value;
    const disabled = this.isDisabled();
    const removeTmpl = this.getAttribute("remove-label") ?? "Remove {tag}";
    const focused = this.root.activeElement as HTMLElement | null;
    const focusedTag = focused?.closest<HTMLElement>(".chip")?.dataset.tag;
    this.chips.replaceChildren(
      ...tags.map((tag) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.setAttribute("part", "tag");
        chip.setAttribute("role", "listitem");
        chip.tabIndex = -1;
        chip.dataset.tag = tag;
        const text = document.createElement("span");
        text.className = "text";
        text.textContent = tag;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "remove";
        btn.setAttribute("part", "remove");
        btn.tabIndex = -1;
        btn.disabled = disabled;
        btn.setAttribute("aria-label", removeTmpl.replace("{tag}", tag));
        btn.textContent = "×";
        chip.append(text, btn);
        return chip;
      }),
    );
    if (focusedTag !== undefined) this.chipEls().find((c) => c.dataset.tag === focusedTag)?.focus();
    this.chips.setAttribute("aria-label", this.getAttribute("label") ?? "Tags");

    const { input } = this;
    input.disabled = disabled;
    input.placeholder = tags.length ? "" : this.getAttribute("placeholder") ?? "";
    const label = this.getAttribute("label");
    if (label) input.setAttribute("aria-label", label);
    else input.removeAttribute("aria-label");
    const full = tags.length >= this.max;
    input.readOnly = full;
    this.toggleAttribute("data-form-disabled", this.formDisabled);

    if (disabled || !tags.length || !this.name || typeof FormData !== "function") this.setFormValue(null);
    else {
      const fd = new FormData();
      for (const t of tags) fd.append(this.name, t);
      this.setFormValue(fd, tags.join(","));
    }
    const missing = this.hasAttribute("required") && !tags.length;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? this.getAttribute("required-message") ?? "Add at least one tag." : "", input);
    const invalid = missing && this.touched;
    input.setAttribute("aria-invalid", String(invalid || this.getAttribute("aria-invalid") === "true"));
    this.toggleAttribute("data-user-invalid", invalid);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-tag-input": TalosTagInput;
  }
}
