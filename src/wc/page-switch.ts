/**
 * The shared shape of a switch for a page-wide setting (`<talos-theme-toggle>`,
 * `<talos-motion-switch>`): a `role="switch"` button in a shadow root with a
 * constant visible label (the accessible name, WCAG 2.5.3), an ON/OFF track
 * and an optional state icon. The setting lives on <html>, not in the element,
 * so every switch on the page follows a change made anywhere; a subclass
 * names how to read, write and watch it.
 */
import { elementBase } from "./base";
import { ICONS, type IconName } from "../icons";
import { CHAMFER_DECLS } from "./render";

const CSS = `
  :host {
    display: inline-flex;
    --_fg: var(--talos-foreground, hsl(0 0% 100%));
    --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.62));
    --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
    --_on: var(--talos-accent, hsl(140 70% 45%));
    --_ring: var(--talos-focus-ring, currentColor);
    --_dur: var(--talos-dur-fast, 180ms);
  }
  :host([hidden]) { display: none; }
  button {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2rem;
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--_edge);
    background-color: transparent;
    color: var(--_muted);
    font: inherit;
    font-size: var(--talos-text-xs, 0.75rem);
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
    cursor: pointer;
    --_cut: 6px;${CHAMFER_DECLS}
    transition: var(--talos-still, color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease));
  }
  button:hover:not(:disabled) { color: var(--_fg); border-color: var(--_edge-strong); }
  button:focus-visible { outline: 2px solid var(--_ring); outline-offset: -3px; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  svg { inline-size: 1em; block-size: 1em; flex: none; }
  svg:not([data-on]) { display: none; }
  .track {
    position: relative;
    display: inline-block;
    inline-size: 1.75rem;
    block-size: 0.75rem;
    border: 1px solid currentColor;
  }
  .track::after {
    content: "";
    position: absolute;
    inset-block: 1px;
    inset-inline-start: 1px;
    inline-size: calc(50% - 2px);
    background: currentColor;
    transition: var(--talos-still, transform var(--_dur) var(--talos-ease-out, ease));
  }
  [aria-checked="true"] { color: var(--_fg); }
  [aria-checked="true"] .track { color: var(--_on); }
  [aria-checked="true"] .track::after { transform: translateX(calc(100% + 2px)); }
  .state { min-inline-size: 3ch; font-variant-numeric: tabular-nums; }
  @media (prefers-reduced-motion: reduce) { button, .track::after { transition: none; } }
  :host([static]) button, :host([static]) .track::after { transition: none; }
  @media (forced-colors: active) {
    button { border-color: ButtonText; color: ButtonText; }
    [aria-checked="true"] .track::after { background: Highlight; }
  }
`;

export abstract class PageSwitch extends elementBase() {
  static get observedAttributes() {
    return ["label"];
  }

  private button: HTMLButtonElement | null = null;
  private unwatch: (() => void) | null = null;

  /** Visible label and accessible name when no `label` attribute is set. */
  protected abstract readonly defaultLabel: string;
  /** Whether the setting is on now. */
  protected abstract isOn(): boolean;
  /** Turn the setting on or off. */
  protected abstract turn(on: boolean): void;
  /** Subscribe to changes of the setting; returns the unsubscribe. */
  protected abstract watch(onChange: () => void): () => void;
  /** Why the switch cannot change the setting now, or null when it can. */
  protected heldBy(): string | null {
    return null;
  }
  /** Icon shown for each state, if any. */
  protected icons(): { on: IconName; off: IconName } | null {
    return null;
  }

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const icons = this.icons();
      const svg = (name: IconName, state: string) =>
        `<svg part="icon" data-state="${state}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>${CSS}</style><button type="button" role="switch" part="button">${
        icons ? svg(icons.on, "on") + svg(icons.off, "off") : ""
      }<span part="label"></span><span class="track" part="track" aria-hidden="true"></span><span class="state" part="state" aria-hidden="true"></span></button>`;
      this.button = root.querySelector("button");
      this.button!.addEventListener("click", () => {
        if (!this.heldBy()) this.turn(!this.isOn());
      });
    }
    this.unwatch = this.watch(() => this.sync());
    this.sync();
  }

  disconnectedCallback(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  attributeChangedCallback(): void {
    if (this.button) this.sync();
  }

  /** Whether the switch shows the setting as on. */
  get checked(): boolean {
    return this.isOn();
  }

  private sync(): void {
    const b = this.button!;
    const on = this.isOn();
    const held = this.heldBy();
    b.setAttribute("aria-checked", String(on));
    b.disabled = held !== null;
    if (held) b.title = held;
    else b.removeAttribute("title");
    b.querySelector('[part="label"]')!.textContent = this.getAttribute("label") ?? this.defaultLabel;
    b.querySelector('[part="state"]')!.textContent = on ? "On" : "Off";
    for (const icon of b.querySelectorAll("svg")) icon.toggleAttribute("data-on", icon.dataset.state === (on ? "on" : "off"));
  }
}
