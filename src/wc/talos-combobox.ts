/**
 * <talos-combobox> — a form-associated select with a listbox popup (WAI-ARIA
 * APG Combobox). Options are light-DOM `<option value>` children, optionally
 * grouped in `<optgroup label>`, so a server-rendered list (and a Livewire
 * morph of it) is the source of truth; the shadow listbox is rebuilt whenever
 * they change.
 *
 *   <talos-combobox name="status" label="Status" placeholder="Pick one">
 *     <option value="open">Open</option>
 *     <optgroup label="Closed"><option value="done">Done</option></optgroup>
 *   </talos-combobox>
 *
 * Modes: select-only by default (type-ahead jumps to an option); `searchable`
 * makes the field an editable filter input; `multiple` keeps the listbox open
 * on select and shows the selection as chips.
 *
 * Keyboard (APG): Down / Alt+Down open; Up / Down move; Home / End move to the
 * first / last option (select-only; in searchable mode they move the caret);
 * Enter selects (and closes in single mode; Space too in select-only mode);
 * Alt+Up selects and closes; Esc closes, and a second Esc clears the filter in
 * searchable mode; Backspace removes the last chip in multiple mode (in
 * searchable mode only while the filter is empty); Tab closes.
 *
 * Attributes:
 *   name         form field name                                (optional)
 *   value        the selected value; in multiple mode a comma-separated list.
 *                Absent: the `<option selected>` children.          (reflects)
 *   placeholder  text shown while nothing is selected           (optional)
 *   disabled     not focusable, not submitted (flag)
 *   required     an empty selection is invalid (valueMissing) (flag)
 *   multiple     select any number of options (flag)
 *   searchable   the field is an editable filter input (flag)
 *   label        accessible name of the field and the listbox   (optional)
 *   empty-label  text when the filter matches nothing           (default "No matches")
 *
 * Property: el.value: string, or string[] in multiple mode. Setting it (a
 *           string, a comma list or an array) reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user selection; talos:open, talos:close — detail = { value }.
 *
 * Form-associated: submits `name=value` (one entry per value in multiple mode),
 * resets to its initial `value` attribute (or the `<option selected>` children),
 * restores a saved state, and a disabled <fieldset>/<form> disables it.
 *
 * Validity: `required` with nothing selected reports valueMissing; after a user
 * change or a failed submit the field draws the dashed danger edge, as does
 * `aria-invalid="true"` on the host.
 */
import { motionOff, upgradeProps } from "./bands";
import { placeAnchored, releaseAnchor, supportsAnchor } from "./anchor";
import { FormControl, fireValueChange } from "./form";

const GAP = 4;
const MARGIN = 8;
/** Type-ahead buffer lifetime. */
const TYPEAHEAD_MS = 500;

/** One light-DOM option, as the listbox renders it. */
export interface ComboboxOption {
  value: string;
  label: string;
  disabled: boolean;
  /** The `<optgroup label>` it sits in, or null. */
  group: string | null;
  /** The light-DOM `selected` attribute: the default selection. */
  defaultSelected: boolean;
}

let seq = 0;

const supportsPopover = (): boolean =>
  typeof HTMLElement !== "undefined" && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === "function";

const STYLE = /* css */ `
  :host {
    --_edge-rest: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    --_edge-hover: var(--talos-edge-strong, hsl(0 0% 100% / 0.36));
    --_edge-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.6);
    --_fill-rest: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
    --_fill-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.07);
    --_edge: var(--_edge-rest);
    --_fill: var(--_fill-rest);
    --_cut: var(--talos-chamfer-btn, 8px);
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.55));
    --_dur: var(--talos-dur-fast, 180ms);
    display: block;
    color-scheme: var(--talos-color-scheme, dark);
    font-family: var(--talos-font-body, system-ui, sans-serif);
    font-size: var(--talos-text-base, 1rem);
  }
  :host(:hover) { --_edge: var(--_edge-hover); }
  :host(:focus-within) { --_edge: var(--_edge-focus); --_fill: var(--_fill-focus); }
  :host([aria-invalid="true"]), :host([data-user-invalid]) {
    --_edge-rest: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.7);
    --_edge-hover: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.85);
    --_edge-focus: hsl(var(--talos-danger-hsl, 0 70% 55%));
    --_fill-rest: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.06);
    --_fill-focus: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.1);
  }
  .field {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    min-height: calc(1.5em + 1.5rem);
    padding: calc(0.375rem - 1px) 2.5rem calc(0.375rem - 1px) calc(1rem - 1px);
    position: relative;
    border: 1px solid var(--_edge);
    background-color: var(--_fill);
    /* The chamfer engine (talos.css) does not reach a shadow root: the field
       cuts its bottom-right corner itself, the 1px diagonal is a gradient. */
    background-image: linear-gradient(to top left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
    background-size: var(--_cut) var(--_cut);
    background-position: 100% 100%;
    background-origin: border-box;
    background-repeat: no-repeat;
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
    cursor: pointer;
    transition: background-color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease);
  }
  :host([aria-invalid="true"]) .field, :host([data-user-invalid]) .field { border-style: dashed; }
  :host([disabled]) .field, :host([data-form-disabled]) .field { opacity: 0.5; cursor: not-allowed; }
  .control {
    flex: 1 1 4rem;
    min-width: 0;
    box-sizing: border-box;
    padding: 0.375rem 0;
    border: 0;
    background: transparent;
    font: inherit;
    font-weight: 300;
    line-height: 1.5;
    letter-spacing: normal;
    text-transform: none;
    color: var(--_fg);
    caret-color: var(--_fg);
    outline: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  input.control::placeholder, .control[data-empty] { color: var(--_muted); }
  .control:disabled { cursor: not-allowed; }
  .chevron {
    position: absolute;
    right: 1rem;
    top: 50%;
    width: 10px;
    height: 6px;
    margin-top: -3px;
    pointer-events: none;
    background: currentColor;
    color: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.5);
    clip-path: polygon(0 0, 50% 70%, 100% 0, 100% 18%, 50% 100%, 0 18%);
    transition: transform var(--_dur) var(--talos-ease-out, ease);
  }
  :host([data-open]) .chevron { transform: rotate(180deg); }
  /* Chips come after the control in tree order (focus delegation) but lead visually. */
  .chips { display: contents; }
  .chip {
    order: -1;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    max-width: 100%;
    padding: 0.1rem 0.25rem 0.1rem 0.5rem;
    border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    border-radius: var(--talos-radius-sm, 2px);
    background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06);
    color: var(--_fg);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.7rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
    white-space: nowrap;
  }
  .chip-remove {
    appearance: none;
    border: 0;
    padding: 0 0.2rem;
    background: transparent;
    color: var(--_muted);
    font: inherit;
    line-height: 1;
    cursor: pointer;
  }
  .chip-remove:hover { color: var(--_fg); }
  .listbox {
    position: fixed;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    min-width: var(--_width, 12rem);
    max-width: calc(100vw - ${2 * MARGIN}px);
    max-height: min(var(--talos-combobox-height, 18rem), calc(100vh - ${2 * MARGIN}px));
    overflow: auto;
    padding: 0.25rem 0;
    border: 1px solid var(--talos-edge-strong, hsl(0 0% 100% / 0.36));
    background: var(--talos-hud-fill, hsl(0 0% 5%));
    color: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
    z-index: var(--talos-z-popover, 1150);
    font-size: var(--talos-text-sm, 0.875rem);
  }
  .listbox:not(.open) { display: none; }
  .group-label {
    padding: 0.5rem 0.75rem 0.25rem;
    color: var(--_muted);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.65rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0.75rem;
    cursor: pointer;
  }
  .option::before {
    content: "";
    flex: none;
    width: 0.8em;
    text-align: center;
    color: var(--_fg);
  }
  /* Selection reads without colour: a check glyph, not only a fill. */
  .option[aria-selected="true"]::before { content: "✓"; }
  .option[aria-selected="true"] { color: var(--_fg); }
  .option.active { background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.1); color: var(--_fg); }
  .option[aria-disabled="true"] { opacity: 0.45; cursor: not-allowed; }
  .option[hidden], .group[hidden], .empty[hidden] { display: none; }
  .empty { padding: 0.4rem 0.75rem; color: var(--_muted); }
  :host([static]) .field, :host([static]) .chevron { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .field, .chevron { transition: none; }
  }
  @media (forced-colors: active) {
    .field { border-color: CanvasText; background-image: none; clip-path: none; }
    :host(:focus-within) .field { outline: 2px solid Highlight; outline-offset: 1px; }
    .listbox { border-color: CanvasText; }
    .option.active { forced-color-adjust: none; background: Highlight; color: HighlightText; }
    .chip { border-color: ButtonText; }
    .chevron { background: CanvasText; }
  }
`;

export class TalosCombobox extends FormControl {
  static get observedAttributes() {
    return ["name", "value", "placeholder", "disabled", "required", "multiple", "searchable", "label", "empty-label", "aria-invalid"];
  }

  private root: ShadowRoot;
  private field: HTMLElement;
  private chips: HTMLElement;
  private listbox: HTMLElement;
  private empty: HTMLElement;
  /** The combobox element: an <input> when searchable, else a focusable <div>. */
  private control!: HTMLElement;
  private options: ComboboxOption[] = [];
  /** The shadow option element per entry of `options`. */
  private optionEls: HTMLElement[] = [];
  /** Index into `options` of the visually focused option, or -1. */
  private active = -1;
  private shown = false;
  /** Whether the filter text is the user's (true) or the selection's label (false). */
  private filtering = false;
  private typeahead = "";
  private typeaheadAt = 0;
  /** A required-empty error is shown only after the user changed it or a submit failed. */
  private touched = false;
  private openAtPress: boolean | null = null;
  private observer: MutationObserver | null = null;
  private useAnchor = false;
  private anchorName = "";
  private frame = 0;
  private readonly uid = ++seq;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="field" part="field"><span class="chips" part="chips"></span><span class="chevron" part="chevron" aria-hidden="true"></span></div>
      <div class="listbox" part="listbox" role="listbox" id="listbox"></div>`;
    this.field = this.root.querySelector(".field")!;
    this.chips = this.root.querySelector(".chips")!;
    this.listbox = this.root.querySelector(".listbox")!;
    this.empty = document.createElement("div");
    this.empty.className = "empty";
    this.empty.setAttribute("part", "empty");
    this.empty.setAttribute("role", "presentation");
    this.field.addEventListener("pointerdown", this.onFieldPress);
    this.field.addEventListener("click", this.onFieldClick);
    this.chips.addEventListener("click", this.onChipClick);
    // Pressing an option or a chip must not move focus off the combobox.
    this.listbox.addEventListener("pointerdown", (e) => e.preventDefault());
    this.listbox.addEventListener("mousedown", (e) => e.preventDefault());
    this.chips.addEventListener("mousedown", (e) => e.preventDefault());
    this.listbox.addEventListener("click", this.onOptionClick);
    this.listbox.addEventListener("pointermove", this.onOptionHover);
    this.listbox.addEventListener("toggle", this.onNativeToggle as EventListener);
    this.addEventListener("focusout", this.onFocusOut);
    this.addEventListener("invalid", () => {
      this.touched = true;
      this.render();
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "required", "multiple", "value"]);
    this.useAnchor = supportsAnchor();
    if (supportsPopover()) this.listbox.setAttribute("popover", "auto");
    this.observer = new MutationObserver(() => {
      this.readOptions();
      this.render();
    });
    this.observer.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["value", "label", "disabled", "selected"],
    });
    this.readOptions();
    this.render();
  }

  disconnectedCallback(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.shown) this.close();
    releaseAnchor(this.field, this.anchorName);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    if (name === "searchable") this.filtering = false;
    if ((name === "disabled" && value !== null) || name === "multiple") this.close();
    this.render();
  }

  formResetCallback(): void {
    this.touched = false;
    this.filtering = false;
    super.formResetCallback();
    this.render();
  }

  // --- public API ------------------------------------------------------------

  get value(): string | string[] {
    const selected = this.selection();
    return this.multiple ? selected : (selected[0] ?? "");
  }
  set value(v: string | string[]) {
    const list = Array.isArray(v) ? v.map(String) : v == null ? [] : this.parse(String(v));
    this.setAttribute("value", this.multiple ? list.join(",") : (list[0] ?? ""));
  }

  get multiple(): boolean { return this.hasAttribute("multiple"); }
  set multiple(v: boolean) { this.toggleAttribute("multiple", Boolean(v)); }

  get required(): boolean { return this.hasAttribute("required"); }
  set required(v: boolean) { this.toggleAttribute("required", Boolean(v)); }

  /** Whether the listbox is shown. */
  get open(): boolean { return this.shown; }

  /** The options as read from the light DOM. */
  get optionList(): readonly ComboboxOption[] { return this.options; }

  // --- model -----------------------------------------------------------------

  /** Split a `value` attribute: the whole string in single mode, a comma list in multiple mode. */
  private parse(raw: string): string[] {
    if (!this.multiple) return raw === "" ? [] : [raw];
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }

  /** The selected values: the `value` attribute, else the `<option selected>` defaults. */
  private selection(): string[] {
    const attr = this.getAttribute("value");
    if (attr !== null) return this.parse(attr);
    const defaults = this.options.filter((o) => o.defaultSelected).map((o) => o.value);
    return this.multiple ? defaults : defaults.slice(0, 1);
  }

  private labelOf(value: string): string {
    return this.options.find((o) => o.value === value)?.label ?? value;
  }

  private readOptions(): void {
    this.options = [...this.querySelectorAll("option")].map((o) => {
      const group = o.parentElement?.tagName === "OPTGROUP" ? o.parentElement : null;
      const label = o.getAttribute("label") ?? (o.textContent ?? "").trim();
      return {
        value: o.getAttribute("value") ?? label,
        label,
        disabled: o.hasAttribute("disabled") || Boolean(group?.hasAttribute("disabled")),
        group: group ? (group.getAttribute("label") ?? "") : null,
        defaultSelected: o.hasAttribute("selected"),
      };
    });
    this.buildListbox();
  }

  private buildListbox(): void {
    const nodes: HTMLElement[] = [];
    this.optionEls = [];
    let groupEl: HTMLElement | null = null;
    let groupName: string | null = null;
    this.options.forEach((o, i) => {
      if (o.group !== groupName || (o.group !== null && !groupEl)) {
        groupName = o.group;
        groupEl = null;
        if (o.group !== null) {
          groupEl = document.createElement("div");
          groupEl.className = "group";
          groupEl.setAttribute("role", "group");
          groupEl.setAttribute("part", "group");
          const head = document.createElement("div");
          head.className = "group-label";
          head.id = `g-${i}`;
          head.setAttribute("part", "group-label");
          head.setAttribute("role", "presentation");
          head.textContent = o.group;
          groupEl.setAttribute("aria-labelledby", head.id);
          groupEl.append(head);
          nodes.push(groupEl);
        }
      }
      const el = document.createElement("div");
      el.className = "option";
      el.id = `o-${i}`;
      el.setAttribute("role", "option");
      el.setAttribute("part", "option");
      el.dataset.index = String(i);
      el.textContent = o.label;
      if (o.disabled) el.setAttribute("aria-disabled", "true");
      this.optionEls.push(el);
      if (groupEl) groupEl.append(el);
      else nodes.push(el);
    });
    this.listbox.replaceChildren(...nodes, this.empty);
    if (this.active >= this.options.length) this.active = -1;
  }

  /** The filter text, while the user is typing one. */
  private get filter(): string {
    return this.filtering && this.control instanceof HTMLInputElement ? this.control.value.trim().toLowerCase() : "";
  }

  private passesFilter(i: number): boolean {
    const f = this.filter;
    return !f || this.options[i].label.toLowerCase().includes(f);
  }

  /** Indices of options that are shown and can be chosen. */
  private navigable(): number[] {
    const out: number[] = [];
    this.options.forEach((o, i) => {
      if (!o.disabled && this.passesFilter(i)) out.push(i);
    });
    return out;
  }

  // --- rendering -------------------------------------------------------------

  /** Build the combobox element for the current mode (select-only div or searchable input). */
  private ensureControl(): void {
    const searchable = this.hasAttribute("searchable");
    if (this.control && (this.control instanceof HTMLInputElement) === searchable) return;
    const old = this.control;
    let el: HTMLElement;
    if (searchable) {
      const input = document.createElement("input");
      input.type = "text";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-autocomplete", "list");
      // The filter's own input events are internal: only a selection is the host's input.
      input.addEventListener("input", (e) => {
        e.stopPropagation();
        this.onFilterInput();
      });
      input.addEventListener("change", (e) => e.stopPropagation());
      el = input;
    } else {
      el = document.createElement("div");
    }
    el.className = "control";
    el.id = "control";
    el.setAttribute("part", "control");
    el.setAttribute("role", "combobox");
    el.setAttribute("aria-controls", "listbox");
    el.setAttribute("aria-haspopup", "listbox");
    el.addEventListener("keydown", this.onKeydown);
    if (old) old.replaceWith(el);
    // First in tree order: delegatesFocus hands focus to the first focusable descendant.
    else this.field.prepend(el);
    this.control = el;
  }

  protected render(): void {
    this.ensureControl();
    const selected = this.selection();
    const disabled = this.isDisabled();
    const multiple = this.multiple;
    const placeholder = this.getAttribute("placeholder") ?? "";
    const label = this.getAttribute("label");

    // Form value: one entry per value; the state is the attribute form, for restore.
    // FormData entries carry their own name, so a nameless multiple submits nothing.
    if (disabled || !selected.length || (multiple && !this.name)) this.setFormValue(null);
    else if (multiple && typeof FormData === "function") {
      const fd = new FormData();
      for (const v of selected) fd.append(this.name, v);
      this.setFormValue(fd, selected.join(","));
    } else this.setFormValue(selected.join(","));
    this.renderValidity();

    this.toggleAttribute("data-form-disabled", this.formDisabled);

    const c = this.control;
    if (label) c.setAttribute("aria-label", label);
    else c.removeAttribute("aria-label");
    if (label) this.listbox.setAttribute("aria-label", label);
    else this.listbox.removeAttribute("aria-label");
    c.setAttribute("aria-expanded", String(this.shown));
    if (this.required) c.setAttribute("aria-required", "true");
    else c.removeAttribute("aria-required");
    if (this.getAttribute("aria-invalid") === "true" || this.hasAttribute("data-user-invalid")) c.setAttribute("aria-invalid", "true");
    else c.removeAttribute("aria-invalid");
    if (multiple) this.listbox.setAttribute("aria-multiselectable", "true");
    else this.listbox.removeAttribute("aria-multiselectable");

    const text = multiple ? "" : selected.length ? this.labelOf(selected[0]) : "";
    if (c instanceof HTMLInputElement) {
      c.disabled = disabled;
      c.placeholder = multiple && selected.length ? "" : placeholder;
      if (!this.filtering) c.value = text;
    } else {
      c.tabIndex = disabled ? -1 : 0;
      if (disabled) c.setAttribute("aria-disabled", "true");
      else c.removeAttribute("aria-disabled");
      const shown = text || (multiple && selected.length ? "" : placeholder);
      c.textContent = shown;
      c.toggleAttribute("data-empty", !text);
    }

    this.chips.replaceChildren(
      ...(multiple
        ? selected.map((v) => {
            const chip = document.createElement("span");
            chip.className = "chip";
            chip.setAttribute("part", "chip");
            chip.dataset.value = v;
            chip.append(this.labelOf(v));
            const x = document.createElement("button");
            x.type = "button";
            x.className = "chip-remove";
            x.setAttribute("part", "chip-remove");
            x.tabIndex = -1;
            x.disabled = disabled;
            x.setAttribute("aria-label", `Remove ${this.labelOf(v)}`);
            x.textContent = "×";
            chip.append(x);
            return chip;
          })
        : []),
    );

    this.renderOptions(selected);
  }

  private renderOptions(selected = this.selection()): void {
    const set = new Set(selected);
    let visible = 0;
    this.optionEls.forEach((el, i) => {
      const show = this.passesFilter(i);
      el.hidden = !show;
      if (show) visible++;
      el.setAttribute("aria-selected", String(set.has(this.options[i].value)));
      el.classList.toggle("active", i === this.active);
    });
    for (const g of this.listbox.querySelectorAll<HTMLElement>(".group")) {
      g.hidden = !g.querySelector(".option:not([hidden])");
    }
    this.empty.hidden = visible > 0;
    this.empty.textContent = this.getAttribute("empty-label") ?? "No matches";
    const activeEl = this.optionEls[this.active];
    if (this.shown && activeEl && !activeEl.hidden) {
      this.control.setAttribute("aria-activedescendant", activeEl.id);
      activeEl.scrollIntoView?.({ block: "nearest" });
    } else this.control.removeAttribute("aria-activedescendant");
  }

  private renderValidity(): void {
    const missing = this.required && !this.isDisabled() && this.selection().length === 0;
    this.setValidity(missing ? { valueMissing: true } : {}, "Select an option.", this.control);
    this.toggleAttribute("data-user-invalid", missing && this.touched);
  }

  // --- open / close ----------------------------------------------------------

  /** Show the listbox; `to` picks the active option ("selected" falls back to the first, "none" leaves it to type-ahead). */
  private show(to: "selected" | "first" | "last" | "keep" | "none" = "selected"): void {
    if (this.isDisabled()) return;
    if (this.shown && this.listbox.hasAttribute("popover") && !this.listbox.matches(":popover-open")) {
      // Light dismiss hid it on this press; its toggle event is still queued.
      try {
        this.listbox.showPopover();
      } catch {
        /* not in a document that can show it */
      }
    }
    if (!this.shown) {
      this.shown = true;
      this.listbox.classList.add("open");
      this.setAttribute("data-open", "");
      if (this.listbox.hasAttribute("popover") && !this.listbox.matches(":popover-open")) {
        try {
          this.listbox.showPopover();
        } catch {
          /* not in a document that can show it: the .open class still shows it */
        }
      }
      this.position();
      document.addEventListener("pointerdown", this.onOutside, true);
      document.addEventListener("scroll", this.onViewport, { capture: true, passive: true });
      window.addEventListener("resize", this.onViewport);
      if (!motionOff(this) && typeof this.listbox.animate === "function") {
        this.listbox.animate([{ opacity: 0, transform: "translateY(-2px)" }, { opacity: 1, transform: "none" }], { duration: 140, easing: "cubic-bezier(0, 0, 0.2, 1)" });
      }
      this.control.setAttribute("aria-expanded", "true");
      this.emit("talos:open");
    }
    const nav = this.navigable();
    if (to === "first") this.active = nav[0] ?? -1;
    else if (to === "last") this.active = nav[nav.length - 1] ?? -1;
    else if (to === "none") this.active = -1;
    else if (to === "selected") {
      const sel = this.selection();
      const i = this.options.findIndex((o, j) => sel.includes(o.value) && nav.includes(j));
      this.active = i >= 0 ? i : (nav[0] ?? -1);
    } else if (!nav.includes(this.active)) this.active = nav[0] ?? -1;
    this.renderOptions();
  }

  private close(): void {
    if (!this.shown) return;
    this.shown = false;
    this.listbox.classList.remove("open");
    this.removeAttribute("data-open");
    if (this.listbox.hasAttribute("popover") && this.listbox.matches(":popover-open")) {
      try {
        this.listbox.hidePopover();
      } catch {
        /* already hiding */
      }
    }
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("scroll", this.onViewport, { capture: true });
    window.removeEventListener("resize", this.onViewport);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.active = -1;
    this.control.setAttribute("aria-expanded", "false");
    this.renderOptions();
    this.emit("talos:close");
  }

  private emit(type: "talos:open" | "talos:close"): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { value: this.value }, bubbles: true, composed: true }));
  }

  private position(): void {
    if (this.useAnchor && !this.anchorName) this.anchorName = `--talos-combobox-${this.uid}`;
    this.listbox.style.setProperty("--_width", `${Math.round(this.field.getBoundingClientRect().width)}px`);
    placeAnchored(this.listbox, this.field, { placement: "bottom-start", gap: GAP, margin: MARGIN, css: this.useAnchor, name: this.anchorName });
  }

  private onViewport = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.shown) this.position();
    });
  };

  /** The browser closed the native popover (light dismiss, Esc): follow it. */
  private onNativeToggle = (e: Event & { newState?: string }): void => {
    if (e.newState === "closed" && this.shown && !this.listbox.matches(":popover-open")) this.close();
  };

  private onOutside = (e: Event): void => {
    if (!e.composedPath().includes(this)) this.close();
  };

  private onFocusOut = (e: FocusEvent): void => {
    const to = e.relatedTarget as Node | null;
    if (to && (this.contains(to) || this.root.contains(to))) return;
    this.close();
    if (this.filtering) {
      this.filtering = false;
      this.render();
    }
  };

  // --- selection -------------------------------------------------------------

  /** Commit option `i`: replace (single) or toggle (multiple), then announce. */
  private choose(i: number): void {
    const o = this.options[i];
    if (!o || o.disabled || this.isDisabled()) return;
    const before = this.selection();
    let next: string[];
    if (this.multiple) next = before.includes(o.value) ? before.filter((v) => v !== o.value) : [...before, o.value];
    else next = [o.value];
    if (!this.multiple) {
      this.filtering = false;
      this.close();
    }
    this.commit(before, next);
  }

  private commit(before: string[], next: string[]): void {
    const changed = before.length !== next.length || before.some((v, k) => v !== next[k]);
    this.touched = true;
    if (changed) this.value = next;
    else this.render();
    if (changed) fireValueChange(this, { value: this.value });
  }

  private removeValue(value: string): void {
    if (this.isDisabled()) return;
    const before = this.selection();
    this.commit(before, before.filter((v) => v !== value));
  }

  private move(delta: number): void {
    const nav = this.navigable();
    if (!nav.length) return;
    const at = nav.indexOf(this.active);
    const k = at < 0 ? (delta > 0 ? 0 : nav.length - 1) : Math.max(0, Math.min(nav.length - 1, at + delta));
    this.active = nav[k];
    this.renderOptions();
  }

  /** Select-only type-ahead: jump to the next option whose label starts with the typed text. */
  private typeAhead(ch: string): void {
    const now = Date.now();
    this.typeahead = now - this.typeaheadAt > TYPEAHEAD_MS ? ch : this.typeahead + ch;
    this.typeaheadAt = now;
    const q = this.typeahead.toLowerCase();
    const nav = this.navigable();
    if (!nav.length) return;
    // A repeated single letter cycles through the options with that initial.
    const repeat = q.length > 1 && [...q].every((c) => c === q[0]);
    const needle = repeat ? q[0] : q;
    const start = nav.indexOf(this.active);
    const from = repeat || q.length === 1 ? start + 1 : Math.max(0, start);
    for (let k = 0; k < nav.length; k++) {
      const i = nav[(from + k) % nav.length];
      if (this.options[i].label.toLowerCase().startsWith(needle)) {
        this.active = i;
        break;
      }
    }
    this.renderOptions();
  }

  // --- input handlers --------------------------------------------------------

  private onFilterInput(): void {
    this.filtering = true;
    if (!this.shown) this.show("first");
    else {
      const nav = this.navigable();
      this.active = nav[0] ?? -1;
      this.renderOptions();
    }
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled()) return;
    const searchable = this.control instanceof HTMLInputElement;
    const open = this.shown;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    switch (e.key) {
      case "ArrowDown":
        handled();
        if (!open) this.show(e.altKey ? "keep" : "selected");
        else if (!e.altKey) this.move(1);
        return;
      case "ArrowUp":
        handled();
        if (!open) this.show("selected");
        else if (e.altKey) {
          if (this.active >= 0) this.choose(this.active);
          this.close();
        } else this.move(-1);
        return;
      case "Home":
      case "End":
        if (searchable) return;
        handled();
        this.show(e.key === "Home" ? "first" : "last");
        return;
      case "PageDown":
      case "PageUp":
        if (!open) return;
        handled();
        this.move(e.key === "PageDown" ? 10 : -10);
        return;
      case "Enter":
        if (!open) {
          if (searchable) return;
          handled();
          this.show("selected");
          return;
        }
        handled();
        if (this.active >= 0) this.choose(this.active);
        else if (!this.multiple) this.close();
        return;
      case " ":
        if (searchable) return;
        handled();
        if (!open) this.show("selected");
        else if (this.active >= 0) this.choose(this.active);
        return;
      case "Escape":
        if (open) {
          handled();
          this.close();
        } else if (searchable && this.filtering) {
          handled();
          this.filtering = false;
          (this.control as HTMLInputElement).value = "";
          this.render();
        }
        return;
      case "Tab":
        this.close();
        return;
      case "Backspace": {
        if (!this.multiple) return;
        if (searchable && (this.control as HTMLInputElement).value !== "") return;
        const sel = this.selection();
        if (!sel.length) return;
        handled();
        this.removeValue(sel[sel.length - 1]);
        return;
      }
      default:
        if (!searchable && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          handled();
          if (!open) this.show("none");
          this.typeAhead(e.key);
        }
    }
  };

  private onFieldPress = (): void => {
    this.openAtPress = this.shown;
  };

  private onFieldClick = (e: MouseEvent): void => {
    if (this.isDisabled() || (e.target as HTMLElement).closest(".chip-remove")) return;
    const was = this.openAtPress ?? this.shown;
    this.openAtPress = null;
    this.control.focus({ preventScroll: true });
    // A click into the filter input keeps the listbox open; elsewhere it toggles.
    if (was && !(this.control instanceof HTMLInputElement && e.target === this.control)) this.close();
    else this.show("selected");
  };

  private onChipClick = (e: MouseEvent): void => {
    const x = (e.target as HTMLElement).closest<HTMLElement>(".chip-remove");
    const v = x?.closest<HTMLElement>(".chip")?.dataset.value;
    if (v == null) return;
    e.stopPropagation();
    this.removeValue(v);
    this.control.focus({ preventScroll: true });
  };

  private onOptionClick = (e: MouseEvent): void => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".option");
    if (!el?.dataset.index) return;
    const i = Number(el.dataset.index);
    this.active = i;
    this.choose(i);
    this.control.focus({ preventScroll: true });
  };

  private onOptionHover = (e: PointerEvent): void => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".option");
    if (!el?.dataset.index || el.getAttribute("aria-disabled") === "true") return;
    const i = Number(el.dataset.index);
    if (i === this.active) return;
    this.active = i;
    this.renderOptions();
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-combobox": TalosCombobox;
  }
}
