/**
 * <talos-private> — figures masked until the user asks: balances, keys, salaries
 * on a screen others can see. Every `.talos-private__value` inside shows a mask
 * of dots until revealed; the reveal button shows them while held (`mode="hold"`,
 * default) or toggles them (`mode="toggle"`). The mask is CSS: the value keeps
 * its box (no layout shift), is hidden from assistive tech, and reads "hidden".
 * It is a guard against looking, not a secret: the value is in the DOM.
 *
 *   <talos-private>
 *     <span class="talos-private__value">€ 12.340,00</span>
 *     <button class="talos-button talos-button--ghost talos-button--xs" data-reveal>Hold to show</button>
 *   </talos-private>
 *
 *   <talos-private mode="toggle">
 *     <talos-stat class="talos-private__value" value="12340" format="currency"></talos-stat>
 *     <button class="talos-button talos-button--xs" data-reveal>Show</button>
 *   </talos-private>
 *
 * Reveal button: the [data-reveal] descendant, else the first <button>. Hold:
 * pointer down or Space/Enter down shows, release, leave or blur hides again.
 * Toggle: a press flips it and the button carries aria-pressed. Both set
 * aria-controls on the button to the values.
 *
 * Attributes:
 *   revealed    present while the figures show (reflects; set it to reveal from code)
 *   mode        {"hold" | "toggle"} reveal while held, or toggle on press (default hold)
 *
 * Property: el.revealed (boolean, reflects).
 * Events:   talos:change {revealed} on every change from the button. Composed, bubbling.
 */
import { upgradeProps } from "./bands";
import { watchChildren } from "./control";
import { elementBase } from "./base";

let seq = 0;

export class TalosPrivate extends elementBase() {
  static get observedAttributes() {
    return ["revealed", "mode"];
  }

  private unwatch: (() => void) | null = null;

  connectedCallback(): void {
    upgradeProps(this, ["revealed"]);
    this.addEventListener("pointerdown", this.onDown);
    this.addEventListener("pointerup", this.onUp);
    this.addEventListener("pointerleave", this.onUp);
    this.addEventListener("pointercancel", this.onUp);
    this.addEventListener("keydown", this.onKeyDown);
    this.addEventListener("keyup", this.onKeyUp);
    this.addEventListener("focusout", this.onUp);
    this.addEventListener("click", this.onClick);
    this.unwatch = watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("pointerdown", this.onDown);
    this.removeEventListener("pointerup", this.onUp);
    this.removeEventListener("pointerleave", this.onUp);
    this.removeEventListener("pointercancel", this.onUp);
    this.removeEventListener("keydown", this.onKeyDown);
    this.removeEventListener("keyup", this.onKeyUp);
    this.removeEventListener("focusout", this.onUp);
    this.removeEventListener("click", this.onClick);
    this.unwatch?.();
    this.unwatch = null;
  }

  attributeChangedCallback(_name: string, old: string | null, value: string | null): void {
    if (this.isConnected && old !== value) this.render();
  }

  get revealed(): boolean {
    return this.hasAttribute("revealed");
  }
  set revealed(v: boolean) {
    this.toggleAttribute("revealed", Boolean(v));
  }

  private get toggleMode(): boolean {
    return this.getAttribute("mode") === "toggle";
  }

  private button(): HTMLButtonElement | null {
    return this.querySelector<HTMLButtonElement>("button[data-reveal]") ?? this.querySelector("button");
  }

  private onButton(e: Event): boolean {
    const b = this.button();
    return Boolean(b && !b.disabled && e.target instanceof Node && b.contains(e.target));
  }

  private set(v: boolean): void {
    if (v === this.revealed) return;
    this.revealed = v;
    this.dispatchEvent(new CustomEvent("talos:change", { detail: { revealed: v }, bubbles: true, composed: true }));
  }

  private onDown = (e: PointerEvent): void => {
    if (this.toggleMode || e.button !== 0 || !this.onButton(e)) return;
    this.set(true);
  };

  private onUp = (): void => {
    if (!this.toggleMode) this.set(false);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.toggleMode || (e.key !== " " && e.key !== "Enter") || !this.onButton(e)) return;
    e.preventDefault();
    this.set(true);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.toggleMode || (e.key !== " " && e.key !== "Enter") || !this.onButton(e)) return;
    e.preventDefault();
    this.set(false);
  };

  private onClick = (e: MouseEvent): void => {
    if (!this.onButton(e)) return;
    e.preventDefault();
    if (this.toggleMode) this.set(!this.revealed);
  };

  private render(): void {
    const b = this.button();
    if (!b) return;
    if (!b.hasAttribute("type")) b.setAttribute("type", "button");
    if (this.toggleMode) b.setAttribute("aria-pressed", String(this.revealed));
    else b.removeAttribute("aria-pressed");
    const ids: string[] = [];
    for (const v of this.querySelectorAll<HTMLElement>(".talos-private__value")) {
      if (!v.id) v.id = `talos-private-${++seq}`;
      ids.push(v.id);
    }
    if (ids.length) b.setAttribute("aria-controls", ids.join(" "));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-private": TalosPrivate;
  }
}
