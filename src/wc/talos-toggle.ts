/**
 * <talos-toggle> — a segmented control where the SELECTION is state. A row of
 * mutually-exclusive options; the active segment is the current value of a live
 * setting (mode, range, channel), not a decorative tab. Changing it emits a
 * `talos:change` event and reflects `value`, so it both shows and drives state.
 *
 *   - POSITION   the lit segment IS the current value — read it to know the mode.
 *   - LIVE       set `value` (attribute or property) and the active segment
 *                follows; click a segment and `value` updates + `talos:change`
 *                fires. Two-way, like a real control.
 *   - HONEST     no motion carries meaning; the active segment is fully legible
 *                in a static frame (filled background + foreground text). Nothing
 *                to lose under reduced-motion.
 *
 * Options come from the `options` attribute (comma-separated) or, for label≠value
 * pairs, `value:Label` tokens — e.g. options="1h:1 Hour,1d:1 Day,1w:1 Week".
 *
 * With `multiple` it is a toggle group: each segment is a toggle button
 * (`aria-pressed`) in a `role="group"`, any number may be on (none included),
 * and `value` is the comma-separated list of the pressed options in option
 * order. Arrow keys, Home and End move focus without changing anything;
 * Enter, Space and a click flip the focused segment.
 *
 * Attributes:
 *   options      comma-separated list; each "value" or "value:Label"  (required)
 *   value        the selected option value            (default: first option);
 *                with `multiple`, a comma-separated list   (default: none)
 *   multiple     toggle group: any number of options on  (flag)
 *   label        accessible group label               (optional)
 *   disabled     no selection by click or keyboard; segments dimmed (flag)
 *   name         form field name                       (optional)
 *
 * Property: el.value (string) — get/set; setting reflects to the attribute.
 *           el.values (string[]) — the pressed options as a list (multiple).
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on user selection; with `multiple` detail = { value, values }.
 *
 * Form-associated: inside a <form> it submits `name=value` (with `multiple`,
 * one `name=option` entry per pressed option, nothing when none), resets to its
 * initial `value` attribute, and a disabled <fieldset>/<form> disables it like
 * its own `disabled` attribute. Engines without ElementInternals skip this.
 */
import { upgradeProps } from "./bands";
import { parseToggleOptions } from "./parse";
import { FormControl, fireValueChange } from "./form";

export interface ToggleOption {
  value: string;
  label: string;
}

export class TalosToggle extends FormControl {
  static get observedAttributes() {
    return ["options", "value", "label", "disabled", "multiple"];
  }

  private root: ShadowRoot;
  private group!: HTMLElement;
  /** The options string and mode the current buttons were built from. */
  private built: string | null = null;
  /** Multiple mode: the segment index holding the roving tabindex. */
  private focusIndex = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_fg: var(--talos-foreground, hsl(0 0% 100%));
          --_muted: var(--talos-muted-foreground, hsl(0 0% 60%));
          --_on-bg: var(--talos-foreground, hsl(0 0% 100%));
          --_on-fg: var(--talos-background, hsl(0 0% 0%));
          display: inline-block;
        }
        .group {
          display: inline-flex;
          border: 1px solid var(--_edge);
          /* dense content control → the documented radius-sm geometry, not chamfer */
          border-radius: var(--talos-radius-sm, 2px);
          overflow: hidden;
        }
        button {
          appearance: none;
          border: 0;
          background: transparent;
          color: var(--_muted);
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          padding: 0.4rem 0.85rem;
          cursor: pointer;
          transition: var(--talos-still, color var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease),
                      background var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease));
        }
        button + button { border-left: 1px solid var(--_edge); }
        button:hover { color: var(--_fg); }
        button[aria-checked="true"], button[aria-pressed="true"] {
          background: var(--_on-bg);
          color: var(--_on-fg);
        }
        button:focus-visible {
          outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          outline-offset: -2px;
        }
        /* The selected segment is filled with the foreground colour, so a
           foreground ring on it is invisible: invert it there. */
        button[aria-checked="true"]:focus-visible, button[aria-pressed="true"]:focus-visible { outline-color: var(--_on-fg); }
        button:disabled { cursor: not-allowed; opacity: 0.45; }
        button:disabled:hover { color: var(--_muted); }
        button[aria-checked="true"]:disabled:hover, button[aria-pressed="true"]:disabled:hover { color: var(--_on-fg); }
        @media (forced-colors: active) {
          .group { border-color: ButtonText; }
          button { color: ButtonText; }
          button[aria-checked="true"], button[aria-pressed="true"] { forced-color-adjust: none; background: Highlight; color: HighlightText; }
          button:disabled { color: GrayText; }
        }
      </style>
      <div class="group" part="group" role="radiogroup"></div>`;
    this.group = this.root.querySelector(".group")!;
    this.group.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (btn?.dataset.value == null || this.isDisabled()) return;
      if (this.multiple) this.flip(btn.dataset.value);
      else this.select(btn.dataset.value);
    });
    this.group.addEventListener("keydown", this.onKeydown);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "multiple", "value", "values"]);
    this.render();
  }

  attributeChangedCallback(): void {
    // Before connect the attributes may still be arriving (parser order):
    // rendering here would default `value` before its own attribute is set.
    if (this.isConnected) this.render();
  }

  get value(): string {
    if (this.multiple) return this.values.join(",");
    return this.getAttribute("value") ?? this.parseOptions()[0]?.value ?? "";
  }
  set value(v: string) { this.setAttribute("value", v); }

  get multiple(): boolean { return this.hasAttribute("multiple"); }
  set multiple(v: boolean) { this.toggleAttribute("multiple", v); }

  /** The pressed options in option order (multiple), or the one selected value. */
  get values(): string[] {
    if (!this.multiple) return this.value ? [this.value] : [];
    const on = new Set((this.getAttribute("value") ?? "").split(",").map((s) => s.trim()));
    return this.parseOptions().filter((o) => on.has(o.value)).map((o) => o.value);
  }
  set values(list: string[]) {
    this.setAttribute("value", (list ?? []).join(","));
  }

  private parseOptions(): ToggleOption[] {
    return parseToggleOptions(this.getAttribute("options") ?? "");
  }

  private focusValue(value: string): void {
    this.group
      .querySelector<HTMLButtonElement>(`button[data-value="${CSS.escape(value)}"]`)
      ?.focus();
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled()) return;
    const options = this.parseOptions();
    if (!options.length) return;
    if (this.multiple) return this.onGroupKeydown(e, options);
    const currentIndex = Math.max(0, options.findIndex((o) => o.value === this.value));
    let nextIndex = currentIndex;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % options.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = (currentIndex - 1 + options.length) % options.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = options.length - 1;
        break;
      case "Enter":
      case " ": {
        const btn = (e.target as HTMLElement).closest("button");
        if (!btn?.dataset.value) return;
        e.preventDefault();
        this.select(btn.dataset.value, true);
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    this.select(options[nextIndex].value, true);
  }

  /** Multiple mode: arrows move focus only (toolbar pattern); Enter/Space flip. */
  private onGroupKeydown(e: KeyboardEvent, options: ToggleOption[]): void {
    const last = options.length - 1;
    const i = Math.min(this.focusIndex, last);
    let to: number;
    switch (e.key) {
      case "ArrowRight": case "ArrowDown": to = i === last ? 0 : i + 1; break;
      case "ArrowLeft": case "ArrowUp": to = i === 0 ? last : i - 1; break;
      case "Home": to = 0; break;
      case "End": to = last; break;
      case "Enter":
      case " ":
        e.preventDefault();
        this.flip(options[i].value);
        return;
      default:
        return;
    }
    e.preventDefault();
    this.focusIndex = to;
    this.render();
    this.focusValue(options[to].value);
  }

  /** Multiple mode: press or release one option and announce the new set. */
  private flip(value: string): void {
    const options = this.parseOptions();
    const on = new Set(this.values);
    if (on.has(value)) on.delete(value);
    else on.add(value);
    this.focusIndex = Math.max(0, options.findIndex((o) => o.value === value));
    const values = options.filter((o) => on.has(o.value)).map((o) => o.value);
    this.values = values;
    this.focusValue(value);
    fireValueChange(this, { value: values.join(","), values });
  }

  /** User selection: update value + announce. No-op if unchanged. */
  private select(value: string, focus = false): void {
    if (value === this.value) {
      if (focus) this.focusValue(value);
      return;
    }
    this.value = value; // reflects → triggers a synchronous render
    if (focus) this.focusValue(value);
    fireValueChange(this, { value });
  }

  protected render(): void {
    const options = this.parseOptions();
    if (!options.length) {
      this.group.replaceChildren();
      this.built = null;
      this.setFormValue(null);
      return;
    }

    if (this.multiple) return this.renderGroup(options);

    const attrValue = this.getAttribute("value");
    const current = options.some((o) => o.value === attrValue)
      ? attrValue!
      : options[0].value;
    if (current !== attrValue) {
      this.setAttribute("value", current);
      return;
    }
    this.setFormValue(current);

    // Rebuild the buttons only when the option list changes. A value change
    // updates the existing buttons in place, so the colour transition runs and
    // focus stays on the focused segment.
    this.build(options);
    const disabled = this.isDisabled();
    for (const btn of this.group.querySelectorAll<HTMLButtonElement>("button")) {
      const selected = btn.dataset.value === current;
      btn.setAttribute("aria-checked", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
      btn.disabled = disabled;
    }
    this.labelGroup(disabled);
  }

  /** Multiple mode: aria-pressed per segment, one roving tab stop, one form entry per pressed option. */
  private renderGroup(options: ToggleOption[]): void {
    this.build(options);
    const on = new Set(this.values);
    const disabled = this.isDisabled();
    this.focusIndex = Math.min(this.focusIndex, options.length - 1);
    this.group.querySelectorAll<HTMLButtonElement>("button").forEach((btn, i) => {
      btn.setAttribute("aria-pressed", String(on.has(btn.dataset.value!)));
      btn.tabIndex = i === this.focusIndex ? 0 : -1;
      btn.disabled = disabled;
    });
    if (on.size && typeof FormData === "function") {
      const data = new FormData();
      for (const v of this.values) data.append(this.name, v);
      this.setFormValue(data, this.value);
    } else this.setFormValue(null);
    this.labelGroup(disabled);
  }

  /** Build the segment buttons when the option list or the mode changed. */
  private build(options: ToggleOption[]): void {
    const multiple = this.multiple;
    const key = `${multiple}|${this.getAttribute("options") ?? ""}`;
    if (key === this.built) return;
    this.built = key;
    this.group.setAttribute("role", multiple ? "group" : "radiogroup");
    this.group.replaceChildren(
      ...options.map((o) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("part", "segment");
        if (!multiple) btn.setAttribute("role", "radio");
        btn.dataset.value = o.value;
        btn.textContent = o.label;
        return btn;
      }),
    );
  }

  private labelGroup(disabled: boolean): void {
    if (disabled) this.group.setAttribute("aria-disabled", "true");
    else this.group.removeAttribute("aria-disabled");
    const lbl = this.getAttribute("label");
    if (lbl) this.group.setAttribute("aria-label", lbl);
    else this.group.removeAttribute("aria-label");
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-toggle": TalosToggle;
  }
}
