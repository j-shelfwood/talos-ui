/**
 * <talos-sound-toggle> — the one on/off switch for talos interface sounds
 * (`@j_shelfwood/talos-ui/sound`). A toggle button (`aria-pressed`) bound to
 * the page's sound kit: pressing it turns every cue on or off, the choice
 * persists, and every toggle on the page follows a change made anywhere.
 * Turning sound on plays toggle-on, so the press itself confirms that audio
 * works; the press is also the user gesture that unlocks audio.
 *
 *   <talos-sound-toggle></talos-sound-toggle>
 *   <talos-sound-toggle label="Interface sounds"></talos-sound-toggle>
 *
 * The level glyph is lit when on, dim and struck through when off, and the
 * state word (On / Off) is printed next to the label, so the state reads
 * without colour.
 *
 * Attributes:
 *   label     visible label and accessible name (default "Sound")
 *   disabled  no toggling; dimmed (flag)
 *
 * Property: el.enabled (boolean): the kit's on/off; setting it turns sound on or off.
 * Events:   talos:change {enabled} on a press. Composed, bubbling.
 */
import { upgradeProps } from "./bands";
import { elementBase } from "./base";
import { sound } from "../sound/index";

export class TalosSoundToggle extends elementBase() {
  static get observedAttributes() {
    return ["label", "disabled"];
  }

  private root: ShadowRoot;
  private button: HTMLButtonElement;
  private unsubscribe: (() => void) | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_fg: var(--talos-foreground, hsl(0 0% 100%));
          --_muted: var(--talos-muted-foreground, hsl(0 0% 60%));
          display: inline-block;
        }
        button {
          appearance: none;
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          border: 1px solid var(--_edge);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_muted);
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          padding: 0.4rem 0.75rem;
          cursor: pointer;
          transition: var(--talos-still, color var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease),
                      border-color var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease));
        }
        button:hover { color: var(--_fg); }
        button[aria-pressed="true"] { color: var(--_fg); border-color: var(--_fg); }
        button:focus-visible {
          outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          outline-offset: 2px;
        }
        button:disabled { cursor: not-allowed; opacity: 0.45; }
        svg { width: 1em; height: 1em; flex: none; overflow: visible; }
        .bar { fill: currentColor; opacity: 0.35; }
        .slash { stroke: currentColor; stroke-width: 1.5; }
        button[aria-pressed="true"] .bar { opacity: 1; }
        button[aria-pressed="true"] .slash { display: none; }
        [part="state"] { font-variant-numeric: tabular-nums; min-width: 3ch; }
        @media (forced-colors: active) {
          button { color: ButtonText; border-color: ButtonText; }
          button[aria-pressed="true"] { forced-color-adjust: none; background: Highlight; color: HighlightText; }
        }
      </style>
      <button type="button" part="button" aria-pressed="false">
        <svg part="glyph" viewBox="0 0 16 16" aria-hidden="true">
          <rect class="bar" x="1" y="10" width="3" height="5"/>
          <rect class="bar" x="6.5" y="6" width="3" height="9"/>
          <rect class="bar" x="12" y="2" width="3" height="13"/>
          <line class="slash" x1="1" y1="1" x2="15" y2="15"/>
        </svg>
        <span part="label"></span>
        <span part="state" aria-hidden="true"></span>
      </button>`;
    this.button = this.root.querySelector("button")!;
    this.button.addEventListener("click", () => this.press());
  }

  /** The kit's global on/off. */
  get enabled(): boolean {
    return sound.enabled;
  }
  set enabled(on: boolean) {
    sound.enabled = on;
  }

  connectedCallback(): void {
    upgradeProps(this, ["enabled"]);
    this.unsubscribe ??= sound.subscribe(() => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  attributeChangedCallback(): void {
    this.render();
  }

  private press(): void {
    if (this.hasAttribute("disabled")) return;
    const on = !sound.enabled;
    sound.enabled = on;
    if (on) {
      sound.unlock();
      sound.play("toggle-on");
    }
    this.dispatchEvent(new CustomEvent("talos:change", { detail: { enabled: on }, bubbles: true, composed: true }));
  }

  private render(): void {
    const on = sound.enabled;
    const label = this.getAttribute("label") || "Sound";
    this.button.setAttribute("aria-pressed", String(on));
    this.button.disabled = this.hasAttribute("disabled");
    this.root.querySelector('[part="label"]')!.textContent = label;
    this.root.querySelector('[part="state"]')!.textContent = on ? "On" : "Off";
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-sound-toggle": TalosSoundToggle;
  }
}
