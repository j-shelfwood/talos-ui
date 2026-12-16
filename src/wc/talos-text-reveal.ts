/**
 * <talos-text-reveal> — prose that appears word by word or line by line as it
 * enters the viewport. Unlike <talos-readout>'s decode (a value changing), this
 * is an entrance for a sentence: each unit fades and rises in on a stagger.
 *
 *   <talos-text-reveal>Every relay reports in under two seconds.</talos-text-reveal>
 *   <talos-text-reveal by="line" step="120">A longer paragraph …</talos-text-reveal>
 *
 * The full text stays one accessible string (a visually hidden copy); the
 * animated units are aria-hidden. With motion off (the `static` attribute,
 * reduced motion or the page switch), or without IntersectionObserver, the
 * text is shown at once. A change to the light-DOM text re-renders it.
 *
 * Attributes (all reactive):
 *   by        {"word" | "line"} the unit revealed in turn (default word)
 *   step      ms between units; absent: 40 by word, 120 by line
 *             (range 0..500 step 10)
 *   duration  ms each unit takes (default --talos-dur-slow) (range 0..2000 step 50)
 *   trigger   {"view" | "load"} start on entering the viewport, or at once (default view)
 *
 * Reflects [data-revealed] once shown. Events: talos:done when the last unit
 * has been scheduled to land (composed, bubbling).
 */
import { elementBase } from "./base";
import { motionOff, num } from "./bands";

export class TalosTextReveal extends elementBase() {
  static get observedAttributes() {
    return ["by", "step", "duration", "trigger"];
  }

  private text: HTMLElement | null = null;
  private sr: HTMLElement | null = null;
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private done: ReturnType<typeof setTimeout> | undefined;

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>
        :host { display: block; --_dur: var(--talos-dur-slow, 600ms); }
        .sr { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        .u {
          display: inline-block;
          opacity: 0;
          transform: translateY(0.35em);
          filter: blur(3px);
          transition: var(--talos-still, opacity var(--_dur) var(--talos-ease-out, ease) calc(var(--_i, 0) * var(--_step)),
                      transform var(--_dur) var(--talos-ease-out, ease) calc(var(--_i, 0) * var(--_step)),
                      filter var(--_dur) var(--talos-ease-out, ease) calc(var(--_i, 0) * var(--_step)));
        }
        :host([data-revealed]) .u { opacity: 1; transform: none; filter: none; }
        @media (prefers-reduced-motion: reduce) { .u { transition: none; } }
        :host([static]) .u { transition: none; }
      </style><span class="sr" part="sr"></span><span part="text" aria-hidden="true"></span>`;
      this.sr = root.querySelector(".sr");
      this.text = root.querySelector('[part="text"]');
    }
    this.mo = new MutationObserver(() => this.render());
    this.mo.observe(this, { childList: true, characterData: true, subtree: true });
    this.render();
    this.arm();
  }

  disconnectedCallback(): void {
    this.io?.disconnect();
    this.io = null;
    this.mo?.disconnect();
    this.mo = null;
    clearTimeout(this.done);
  }

  attributeChangedCallback(): void {
    if (!this.text) return;
    this.render();
    if (this.isConnected && !this.hasAttribute("data-revealed")) this.arm();
  }

  /** Show the text now (the stagger still plays unless motion is off). */
  reveal(): void {
    this.io?.disconnect();
    this.io = null;
    if (this.hasAttribute("data-revealed")) return;
    if (this.getAttribute("by") === "line") this.indexLines();
    this.toggleAttribute("data-revealed", true);
    const units = this.text!.children.length;
    const last = units ? Number((this.text!.lastElementChild as HTMLElement).style.getPropertyValue("--_i") || 0) : 0;
    const wait = motionOff(this) ? 0 : last * this.step() + num(this, "duration", 600);
    clearTimeout(this.done);
    this.done = setTimeout(() => this.dispatchEvent(new CustomEvent("talos:done", { bubbles: true, composed: true })), wait);
  }

  private step(): number {
    return num(this, "step", this.getAttribute("by") === "line" ? 120 : 40);
  }

  private arm(): void {
    this.io?.disconnect();
    this.io = null;
    if (motionOff(this) || this.getAttribute("trigger") === "load" || typeof IntersectionObserver === "undefined") {
      this.reveal();
      return;
    }
    this.io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) this.reveal();
    }, { rootMargin: "0px 0px -10% 0px" });
    this.io.observe(this);
  }

  private render(): void {
    const full = (this.textContent ?? "").replace(/\s+/g, " ").trim();
    this.sr!.textContent = full;
    this.style.setProperty("--_step", `${this.step()}ms`);
    const duration = this.getAttribute("duration");
    if (duration !== null) this.style.setProperty("--_dur", `${num(this, "duration", 600)}ms`);
    else this.style.removeProperty("--_dur");
    const words = full ? full.split(" ") : [];
    this.text!.replaceChildren(
      ...words.flatMap((w, i) => {
        const u = document.createElement("span");
        u.className = "u";
        u.setAttribute("part", "unit");
        u.textContent = w;
        u.style.setProperty("--_i", String(i));
        return i < words.length - 1 ? [u, " "] : [u];
      }),
    );
    if (this.hasAttribute("data-revealed") && this.getAttribute("by") === "line") this.indexLines();
  }

  /** By line: every word on the same rendered line shares one stagger index. */
  private indexLines(): void {
    let line = -1;
    let top = Number.NaN;
    for (const u of Array.from(this.text!.children) as HTMLElement[]) {
      if (u.offsetTop !== top) {
        top = u.offsetTop;
        line++;
      }
      u.style.setProperty("--_i", String(line));
    }
  }
}
