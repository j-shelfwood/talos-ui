/**
 * <talos-back-to-top> — a jump back to the top of the page. Hidden until the
 * page has scrolled past `threshold`; a press scrolls to the top (instantly
 * when motion is off) and moves focus to the top target, so keyboard and
 * screen-reader users land where sighted users look.
 *
 *   <talos-back-to-top target="main"></talos-back-to-top>
 *   <talos-back-to-top>Back to top</talos-back-to-top>   (slotted label)
 *
 * Focus goes to the element with id `target`, else <main>, else <body>; a
 * target that is not focusable gets tabindex="-1" (removed again on blur).
 *
 * Attributes (all reactive):
 *   threshold  scroll distance in px before it shows (default: one viewport height)
 *   target     id of the element that receives focus
 *   label      accessible name when there is no slotted text (default "Back to top")
 *
 * Reflects [data-shown] on the host while visible. Events: talos:select
 * { target } after the jump (composed, bubbling).
 */
import { elementBase } from "./base";
import { motionOff, num } from "./bands";
import { ICONS } from "../icons";
import { watchChildren } from "./control";
import { CHAMFER_DECLS } from "./render";

export class TalosBackToTop extends elementBase() {
  static get observedAttributes() {
    return ["threshold", "label"];
  }

  private button: HTMLButtonElement | null = null;
  private frame = 0;
  private unwatch: (() => void) | null = null;

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>
        :host {
          position: fixed;
          inset-block-end: var(--talos-back-to-top-offset, 1.5rem);
          inset-inline-end: var(--talos-back-to-top-offset, 1.5rem);
          z-index: var(--talos-z-sticky, 1100);
          --_fg: var(--talos-foreground, hsl(0 0% 100%));
          --_fill: var(--talos-surface-raised, hsl(0 0% 6% / 0.92));
          --_edge: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
        }
        :host(:not([data-shown])) { visibility: hidden; opacity: 0; pointer-events: none; }
        :host { transition: var(--talos-still, opacity var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease), visibility var(--talos-dur-fast, 180ms)); }
        button {
          appearance: none;
          display: inline-flex;
          align-items: center;
          gap: 0.5rem;
          min-block-size: 2.5rem;
          min-inline-size: 2.5rem;
          justify-content: center;
          padding: 0.5rem 0.75rem;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          color: var(--_fg);
          font: inherit;
          font-size: var(--talos-text-xs, 0.75rem);
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-transform: uppercase;
          cursor: pointer;
          --_cut: 8px;${CHAMFER_DECLS}
        }
        button:focus-visible { outline: 2px solid var(--talos-focus-ring, currentColor); outline-offset: -4px; }
        svg { inline-size: 1.1em; block-size: 1.1em; flex: none; }
        ::slotted(*) { pointer-events: none; }
        @media (prefers-reduced-motion: reduce) { :host { transition: none; } }
        :host([static]) { transition: none; }
        @media (forced-colors: active) { button { border-color: ButtonText; } }
      </style><button type="button" part="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><path d="${ICONS["arrow-up"]}"/></svg><slot></slot></button>`;
      this.button = root.querySelector("button");
      this.button!.addEventListener("click", () => this.jump());
    }
    window.addEventListener("scroll", this.onScroll, { passive: true });
    this.unwatch = watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    window.removeEventListener("scroll", this.onScroll);
    this.unwatch?.();
    this.unwatch = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  attributeChangedCallback(): void {
    if (this.button) this.render();
  }

  /** Scroll to the top and move focus to the top target. */
  jump(): void {
    window.scrollTo({ top: 0, behavior: motionOff(this) ? "auto" : "smooth" });
    const target = this.topTarget();
    if (!target.matches("a[href], button, input, select, textarea, [tabindex]")) {
      target.setAttribute("tabindex", "-1");
      target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    }
    target.focus({ preventScroll: true });
    this.dispatchEvent(new CustomEvent("talos:select", { bubbles: true, composed: true, detail: { target } }));
  }

  private topTarget(): HTMLElement {
    const id = this.getAttribute("target");
    return (id ? document.getElementById(id) : null) ?? document.querySelector<HTMLElement>("main, [role='main']") ?? document.body;
  }

  private onScroll = (): void => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  };

  private render(): void {
    const threshold = num(this, "threshold", window.innerHeight || 600);
    this.toggleAttribute("data-shown", window.scrollY > threshold);
    const hasText = (this.textContent ?? "").trim() !== "";
    if (hasText) this.button!.removeAttribute("aria-label");
    else this.button!.setAttribute("aria-label", this.getAttribute("label") ?? "Back to top");
  }
}
