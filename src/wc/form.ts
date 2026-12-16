/**
 * The form-associated element contract, shared by every value-bearing talos
 * element (toggle, and the menu, combobox and calendar that follow it).
 *
 * `FormControl` is the base class: inside a <form> the element submits
 * `name=value` through ElementInternals, resets to the `value` attribute it
 * had at first connect, restores a saved state, and a disabled <fieldset> or
 * form disables it like its own `disabled` attribute. Engines without
 * ElementInternals (and SSR, where the base is an empty class) skip all of it.
 *
 * A subclass implements `value` and `render()`, calls `super.connectedCallback()`
 * first, reports its submitted value through `setFormValue()` on each render,
 * gates interaction on `isDisabled()`, and announces a user change with
 * `fireValueChange()`.
 *
 * Attributes (read by FormControl):
 *   name      the form field name the value submits under
 *   disabled  disables the control; a disabled <fieldset> or form does too (flag)
 */
import { elementBase } from "./base";

export abstract class FormControl extends elementBase() {
  static formAssociated = true;

  /** Null where the engine has no ElementInternals. */
  protected readonly internals: ElementInternals | null;
  /** Disabled by an ancestor <fieldset disabled> or form. */
  protected formDisabled = false;
  /** The `value` attribute at first connect, restored by a form reset. */
  private initialValue: string | null | undefined;

  constructor() {
    super();
    this.internals = typeof this.attachInternals === "function" ? this.attachInternals() : null;
  }

  /**
   * A string, a list for an element that holds several values, or a number
   * (null when unset) for a numeric control. A restored form state arrives as
   * the string the element saved, so a setter accepts that too.
   */
  abstract get value(): string | string[] | number | null;
  abstract set value(v: string | string[] | number | null);

  /** Re-render after a form-driven state change (disabled ancestor). */
  protected abstract render(): void;

  connectedCallback(): void {
    if (this.initialValue === undefined) this.initialValue = this.getAttribute("value");
  }

  formResetCallback(): void {
    if (this.initialValue == null) this.removeAttribute("value");
    else this.setAttribute("value", this.initialValue);
  }

  formStateRestoreCallback(state: unknown): void {
    if (typeof state === "string") this.value = state;
  }

  formDisabledCallback(disabled: boolean): void {
    this.formDisabled = disabled;
    this.render();
  }

  get name(): string { return this.getAttribute("name") ?? ""; }
  set name(v: string) { this.setAttribute("name", v); }

  get disabled(): boolean { return this.hasAttribute("disabled"); }
  set disabled(v: boolean) { this.toggleAttribute("disabled", v); }

  /** The owning form, as on a native control; null without one or without ElementInternals. */
  get form(): HTMLFormElement | null { return this.internals?.form ?? null; }
  /** The native constraint-validation surface, read from ElementInternals. */
  get validity(): ValidityState | undefined { return this.internals?.validity; }
  get validationMessage(): string { return this.internals?.validationMessage ?? ""; }
  get willValidate(): boolean { return this.internals?.willValidate ?? false; }
  checkValidity(): boolean { return this.internals?.checkValidity?.() ?? true; }
  reportValidity(): boolean { return this.internals?.reportValidity?.() ?? true; }

  /** Own `disabled` attribute or a disabled form ancestor. */
  protected isDisabled(): boolean { return this.disabled || this.formDisabled; }

  /**
   * The value this element submits; null submits nothing, a FormData submits
   * each of its entries. `state` is what a restore hands back, when it differs.
   */
  protected setFormValue(value: string | FormData | null, state?: string): void {
    if (state === undefined) this.internals?.setFormValue(value);
    else this.internals?.setFormValue(value, state);
  }

  /**
   * Mark the control valid (no flags) or invalid; the form's own validation
   * (submit, checkValidity) reads it. `anchor` is the shadow element the
   * browser points its message at.
   */
  protected setValidity(flags: ValidityStateFlags = {}, message = "", anchor?: HTMLElement): void {
    if (!this.internals?.setValidity) return;
    if (Object.values(flags).some(Boolean)) this.internals.setValidity(flags, message, anchor);
    else this.internals.setValidity({});
  }
}

/**
 * Announce a user-made value change: bubbling native `input` and `change`
 * (what Livewire `wire:model` and Alpine `x-model` listen for before reading
 * `.value`), then the composed `talos:change` with `detail`.
 */
export function fireValueChange<T extends object>(el: HTMLElement, detail: T): void {
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new CustomEvent("talos:change", { detail, bubbles: true, composed: true }));
}
