/**
 * <talos-pin> — pin an item to keep it. A toggle button (`aria-pressed`) with a
 * pin mark: hollow and tilted when loose, filled and upright when pinned. The
 * state reads in a static frame (fill + edge), so nothing is lost under reduced
 * motion.
 *
 *   <talos-pin name="pinned" value="run-42" label="Pin nightly backup"></talos-pin>
 *   <talos-pin pinned label="Pin">Pinned</talos-pin>       (visible text in the slot)
 *
 * Attributes:
 *   pinned     the item is pinned (flag, reflects)
 *   label      accessible name of the button; without it the slot text names
 *              it, and with neither the name is "Pin"
 *   name       form field name
 *   value      submitted while pinned (default "on"), as a checkbox does
 *   disabled   no toggling (flag)
 *   static     no colour or tilt transition (as under reduced motion)
 *
 * Property: el.pinned (boolean, reflects); el.value (string).
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { pinned, value } — fired on a user toggle (click, Enter, Space).
 * Parts:    button, mark.
 *
 * Form-associated: submits `name=value` while pinned and nothing otherwise,
 * resets to the `pinned` it had at first connect, and a disabled fieldset
 * disables it.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { watchChildren } from "./control";

export interface PinChangeDetail {
  pinned: boolean;
  value: string;
}

export class TalosPin extends FormControl {
  static get observedAttributes() {
    return ["pinned", "label", "disabled", "value"];
  }

  private root: ShadowRoot;
  private button: HTMLButtonElement;
  /** The `pinned` flag at first connect, restored by a form reset. */
  private initialPinned: boolean | undefined;
  private unwatch: (() => void) | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.5));
          --_dur: var(--talos-dur-fast, 180ms);
          display: inline-block;
          vertical-align: middle;
        }
        :host([hidden]) { display: none; }
        button {
          appearance: none;
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          min-width: 2rem;
          min-height: 2rem;
          justify-content: center;
          padding: 0 0.45rem;
          border: 1px solid transparent;
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_muted);
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          cursor: pointer;
          transition: var(--talos-still, color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease));
        }
        button:hover:not(:disabled) { color: var(--_fg); border-color: var(--_edge); }
        button:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: 1px; }
        button[aria-pressed="true"] { color: var(--_fg); border-color: var(--_edge-strong); }
        button:disabled { cursor: not-allowed; opacity: 0.45; }
        svg { flex: none; width: 14px; height: 14px; transform: rotate(45deg); transition: var(--talos-still, transform var(--_dur) var(--talos-ease-out, ease)); }
        button[aria-pressed="true"] svg { transform: none; }
        .head { fill: none; }
        button[aria-pressed="true"] .head { fill: currentColor; }
        slot { display: contents; }
        @media (prefers-reduced-motion: reduce) { button, svg { transition: none; } }
        :host([static]) button, :host([static]) svg { transition: none; }
        @media (forced-colors: active) {
          button { color: ButtonText; }
          button[aria-pressed="true"] { border-color: Highlight; color: Highlight; }
          button:disabled { color: GrayText; }
        }
      </style>
      <button type="button" part="button" aria-pressed="false">
        <svg part="mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path class="head" d="M5 1.5h6l-1 4.5 2.5 2.5h-9L6 6z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M8 8.5V15" stroke="currentColor" stroke-width="1.2"/>
        </svg>
        <slot></slot>
      </button>`;
    this.button = this.root.querySelector("button")!;
    this.button.addEventListener("click", this.onClick);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["pinned", "name", "disabled", "value"]);
    if (this.initialPinned === undefined) this.initialPinned = this.pinned;
    // Slot text that lands after connect (a streaming parse, a morph) takes over the name.
    this.unwatch ??= watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get pinned(): boolean {
    return this.hasAttribute("pinned");
  }
  set pinned(v: boolean) {
    this.toggleAttribute("pinned", Boolean(v));
  }

  get value(): string {
    return this.getAttribute("value") ?? "on";
  }
  set value(v: string) {
    this.setAttribute("value", String(v ?? ""));
  }

  formResetCallback(): void {
    this.pinned = this.initialPinned ?? false;
  }

  formStateRestoreCallback(state: unknown): void {
    if (typeof state === "string") this.pinned = state === "pinned";
  }

  /** Flip the pin as a user press does, and announce it. */
  toggle(): void {
    if (this.isDisabled()) return;
    this.pinned = !this.pinned;
    fireValueChange<PinChangeDetail>(this, { pinned: this.pinned, value: this.value });
  }

  private onClick = (): void => this.toggle();

  protected render(): void {
    const pinned = this.pinned;
    this.button.setAttribute("aria-pressed", String(pinned));
    const label = this.getAttribute("label") || (this.textContent?.trim() ? null : "Pin");
    if (label) this.button.setAttribute("aria-label", label);
    else this.button.removeAttribute("aria-label");
    this.button.disabled = this.isDisabled();
    this.setFormValue(pinned ? this.value : null, pinned ? "pinned" : "");
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-pin": TalosPin;
  }
}
