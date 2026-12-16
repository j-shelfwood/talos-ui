/**
 * <talos-cover> — a cover that slides off to uncover the content behind it (a
 * spoiler, a sealed result, a credential under a shutter). The cover is a
 * button: a click, Enter or Space slides it away and moves focus into the
 * content; Escape inside the content slides it back and returns focus to the
 * cover. While covered the content is inert, so nothing behind the shutter can
 * be tabbed to or read out.
 *
 *   <talos-cover>
 *     <span slot="cover">Reveal launch window</span>
 *     <p>T-0 at 14:32:07 UTC</p>
 *   </talos-cover>
 *
 * Attributes (all reactive):
 *   open    uncovered (flag; reflected)
 *   from    {"right" | "left" | "up" | "down"} the edge the cover slides to (default right)
 *   label   the cover's accessible name when the cover slot has no text
 *
 * Property: el.open (boolean, get/set). Events: talos:open, talos:close
 * (composed, bubbling) on a user change. The slide honours motionOff.
 */
import { elementBase } from "./base";
import { upgradeProps } from "./bands";
import { watchChildren } from "./control";

const SLIDE: Record<string, string> = {
  right: "translateX(101%)",
  left: "translateX(-101%)",
  up: "translateY(-101%)",
  down: "translateY(101%)",
};

export class TalosCover extends elementBase() {
  static get observedAttributes() {
    return ["open", "from", "label"];
  }

  private cover: HTMLElement | null = null;
  private content: HTMLElement | null = null;
  private unwatch: (() => void) | null = null;

  connectedCallback(): void {
    upgradeProps(this, ["open"]);
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>
        :host {
          display: block;
          position: relative;
          overflow: hidden;
          --_fg: var(--talos-foreground, hsl(0 0% 100%));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.62));
          --_fill: var(--talos-surface-2, hsl(0 0% 7%));
          --_edge: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_dur: var(--talos-dur-mid, 360ms);
          --_cut: 10px;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        :host([hidden]) { display: none; }
        .content { padding: var(--talos-cover-pad, 1rem); }
        .content:focus { outline: none; }
        .cover {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          gap: 0.5rem;
          padding: 1rem;
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            repeating-linear-gradient(135deg, transparent 0 7px, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.05) 7px 8px);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut), auto;
          background-position: 100% 0, 0 100%, 0 0;
          background-origin: border-box;
          background-repeat: no-repeat, no-repeat, repeat;
          color: var(--_muted);
          font-size: var(--talos-text-xs, 0.75rem);
          letter-spacing: var(--talos-tracking-hud, 0.12em);
          text-transform: uppercase;
          cursor: pointer;
          transform: none;
          transition: var(--talos-still, transform var(--_dur) var(--talos-ease-out, ease), visibility 0s linear 0s);
        }
        .cover:hover { color: var(--_fg); }
        .cover:focus-visible { outline: 2px solid var(--talos-focus-ring, currentColor); outline-offset: -4px; }
        :host([open]) .cover {
          transform: var(--_slide);
          visibility: hidden;
          transition: var(--talos-still, transform var(--_dur) var(--talos-ease-out, ease), visibility 0s linear var(--_dur));
        }
        @media (prefers-reduced-motion: reduce) { .cover, :host([open]) .cover { transition: none; } }
        :host([static]) .cover, :host([static][open]) .cover { transition: none; }
        @media (forced-colors: active) { .cover { border-color: ButtonText; background: Canvas; color: ButtonText; } }
      </style><div class="content" part="content" tabindex="-1"><slot></slot></div><div class="cover" part="cover" role="button" tabindex="0"><slot name="cover"></slot></div>`;
      this.cover = root.querySelector(".cover");
      this.content = root.querySelector(".content");
      this.cover!.addEventListener("click", () => this.change(true));
      this.cover!.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        this.change(true);
      });
      this.content!.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !this.open) return;
        e.preventDefault();
        this.change(false);
      });
    }
    this.unwatch = watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  attributeChangedCallback(): void {
    if (this.cover) this.render();
  }

  get open(): boolean {
    return this.hasAttribute("open");
  }
  set open(v: boolean) {
    this.toggleAttribute("open", Boolean(v));
  }

  /** A user change: set the state, move focus, announce it. */
  private change(open: boolean): void {
    if (this.open === open) return;
    this.open = open;
    (open ? this.content : this.cover)!.focus({ preventScroll: true });
    if (open) this.dispatchEvent(new CustomEvent("talos:open", { bubbles: true, composed: true }));
    else this.dispatchEvent(new CustomEvent("talos:close", { bubbles: true, composed: true }));
  }

  private render(): void {
    const open = this.open;
    this.style.setProperty("--_slide", SLIDE[this.getAttribute("from") ?? ""] ?? SLIDE.right);
    this.cover!.setAttribute("aria-expanded", String(open));
    this.cover!.inert = open;
    this.content!.inert = !open;
    const named = Array.from(this.querySelectorAll('[slot="cover"]')).some((n) => (n.textContent ?? "").trim());
    if (named) this.cover!.removeAttribute("aria-label");
    else this.cover!.setAttribute("aria-label", this.getAttribute("label") ?? "Uncover");
  }
}
