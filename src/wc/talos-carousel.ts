/**
 * <talos-carousel> — browse items sideways: a horizontal scroll-snap track of
 * slides with previous / next buttons and a position indicator, on the
 * WAI-ARIA APG carousel pattern. It never moves by itself unless `autoplay`
 * is set, and then it has a rotation button, pauses while hovered or focused,
 * and holds still under reduced motion or `static`.
 *
 *   <talos-carousel label="Ground stations">
 *     <article>…</article>
 *     <article>…</article>
 *   </talos-carousel>
 *
 * Each element child is one slide (`role="group"`, `aria-roledescription="slide"`,
 * named "n of N" unless it carries its own aria-label). Swiping or scrolling
 * the track snaps to a slide; the position follows wherever the track rests.
 * Keys (focus on the track): Left/Right previous / next, Home/End first / last.
 *
 * Attributes:
 *   index       the current slide, 0-based (reflects)
 *   label       accessible name of the carousel             (default "Carousel")
 *   per-view    slides visible at once; the index then stops at
 *               count − per-view, the last position the track can rest on
 *               (default 1) (range 1..6 step 1)
 *   loop        previous / next wrap at the ends
 *   autoplay    rotate every N ms (bare attribute: 5000); wraps at the end (range 1000..15000 step 500)
 *   static      no smooth scroll and no rotation (also under reduced motion
 *               and the page-wide motion switch)
 *
 * Methods:  goTo(index), next(), prev(), play(), pause().
 * Property: .index, .count (read-only), .playing (read-only).
 * Events:   talos:change { index } when the current slide changes (bubbling, composed).
 * Parts:    carousel, controls, prev, next, position, ticks, rotation, track.
 */
import { motionOff, num, watchPageMotion } from "./bands";
import { elementBase } from "./base";
import { MEDIA_BUTTON_CSS } from "./media";
import { clamp } from "../util";

const DEFAULT_INTERVAL = 5000;
/** Most tick marks drawn in the position indicator; past it the text alone shows the position. */
export const MAX_TICKS = 24;

export class TalosCarousel extends elementBase() {
  static get observedAttributes() {
    return ["index", "label", "per-view", "loop", "autoplay", "static"];
  }

  private root: ShadowRoot;
  private section: HTMLElement;
  private track: HTMLElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private position: HTMLElement;
  private ticks: HTMLElement;
  private rotation: HTMLButtonElement;
  private timer: ReturnType<typeof setInterval> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private userPaused = false;
  private hovered = false;
  private focused = false;
  private unwatchMotion: (() => void) | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: block; font-family: var(--talos-font-display, system-ui); }
        :host([hidden]) { display: none; }
        .track {
          --_gap: var(--talos-space-3, 0.75rem);
          --_n: 1;
          display: flex;
          gap: var(--_gap);
          overflow-x: auto;
          overscroll-behavior-x: contain;
          scroll-snap-type: x mandatory;
          scrollbar-width: none;
          outline: none;
        }
        .track::-webkit-scrollbar { display: none; }
        .track:focus-visible { box-shadow: 0 0 0 1px var(--talos-focus-ring, #fff); }
        ::slotted(*) {
          flex: 0 0 calc((100% - (var(--_n) - 1) * var(--_gap)) / var(--_n));
          min-width: 0;
          box-sizing: border-box;
          scroll-snap-align: start;
          scroll-snap-stop: always;
        }
        .controls {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin-top: 0.5rem;
        }
        .position {
          font-variant-numeric: tabular-nums;
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          color: var(--talos-text-secondary, hsl(0 0% 62%));
          min-width: 3.5em;
          text-align: center;
        }
        .ticks { display: flex; gap: 3px; flex: 1; align-items: center; }
        .tick { flex: 1; max-width: 1.5rem; height: 2px; background: var(--talos-edge-default, hsl(0 0% 100% / 0.36)); }
        .tick[data-current] { background: var(--talos-foreground, #fff); height: 4px; }
        .rotation[hidden] { display: none; }
        [part="prev"], [part="next"] { font-size: 1rem; }
        ${MEDIA_BUTTON_CSS}
        @media (forced-colors: active) {
          .tick { background: GrayText; }
          .tick[data-current] { background: Highlight; }
          .track:focus-visible { outline: 2px solid Highlight; }
        }
      </style>
      <section part="carousel" aria-roledescription="carousel">
        <div class="track" part="track" tabindex="0"><slot></slot></div>
        <div class="controls" part="controls">
          <button class="btn rotation" part="rotation" type="button" hidden></button>
          <button class="btn" part="prev" type="button" aria-label="Previous slide">&#x25C2;</button>
          <span class="position" part="position"></span>
          <button class="btn" part="next" type="button" aria-label="Next slide">&#x25B8;</button>
          <span class="ticks" part="ticks" aria-hidden="true"></span>
        </div>
      </section>`;
    const $ = <T extends Element>(s: string) => this.root.querySelector<T>(s)!;
    this.section = $("section");
    this.track = $(".track");
    this.prevBtn = $('[part="prev"]');
    this.nextBtn = $('[part="next"]');
    this.position = $(".position");
    this.ticks = $(".ticks");
    this.rotation = $(".rotation");
    this.prevBtn.addEventListener("click", () => this.prev());
    this.nextBtn.addEventListener("click", () => this.next());
    this.rotation.addEventListener("click", () => (this.playing ? this.pause() : this.play()));
    this.track.addEventListener("keydown", this.onKeydown);
    this.track.addEventListener("scroll", this.onScroll, { passive: true });
    this.track.addEventListener("scrollend", this.settle);
    this.root.querySelector("slot")!.addEventListener("slotchange", () => {
      this.render();
      this.syncRotation();
    });
    this.addEventListener("pointerenter", () => this.suspend("hovered", true));
    this.addEventListener("pointerleave", () => this.suspend("hovered", false));
    this.addEventListener("focusin", () => this.suspend("focused", true));
    this.addEventListener("focusout", (e) => {
      if (!this.contains(e.relatedTarget as Node) && !this.root.contains(e.relatedTarget as Node)) this.suspend("focused", false);
    });
  }

  connectedCallback(): void {
    this.unwatchMotion = watchPageMotion(() => this.syncRotation());
    this.render();
    this.syncRotation();
  }

  disconnectedCallback(): void {
    this.unwatchMotion?.();
    this.stopTimer();
    if (this.settleTimer) clearTimeout(this.settleTimer);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected) return;
    if (name === "autoplay" || name === "static") {
      this.syncRotation();
      return this.render();
    }
    this.render();
    if (name === "index" && old !== value) this.scrollToIndex();
  }

  private slides(): HTMLElement[] {
    return [...this.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.hasAttribute("slot"));
  }

  get count(): number {
    return this.slides().length;
  }

  /** Slides visible at once, at most the number of slides. */
  private perView(): number {
    return Math.max(1, Math.min(this.count, Math.trunc(num(this, "per-view", 1))));
  }

  /** The last index the track can rest on: with several slides in view, the end stops short of the last slide. */
  private last(): number {
    return Math.max(0, this.count - this.perView());
  }

  get index(): number {
    return this.count ? clamp(Math.trunc(num(this, "index", 0)), 0, this.last()) : 0;
  }
  set index(v: number) {
    this.setAttribute("index", String(v));
  }

  /** Whether the carousel is rotating now (autoplay on, not paused, not suspended, motion allowed). */
  get playing(): boolean {
    return this.timer !== null;
  }

  goTo(i: number): void {
    const n = this.count;
    if (!n) return;
    const next = clamp(Math.trunc(i), 0, this.last());
    if (next === this.index) return this.scrollToIndex();
    this.index = next;
    this.dispatchEvent(new CustomEvent("talos:change", { detail: { index: next }, bubbles: true, composed: true }));
  }

  next(): void {
    const i = this.index + 1;
    this.goTo(i > this.last() && (this.hasAttribute("loop") || this.playing) ? 0 : i);
  }

  prev(): void {
    const i = this.index - 1;
    this.goTo(i < 0 && this.hasAttribute("loop") ? this.last() : i);
  }

  /** Start rotation (with `autoplay` set and motion allowed). */
  play(): void {
    this.userPaused = false;
    this.syncRotation();
  }

  /** Stop rotation until play() or the rotation button. */
  pause(): void {
    this.userPaused = true;
    this.syncRotation();
  }

  private interval(): number {
    const raw = this.getAttribute("autoplay");
    const ms = parseFloat(raw ?? "");
    return Number.isFinite(ms) && ms >= 1000 ? ms : DEFAULT_INTERVAL;
  }

  private suspend(what: "hovered" | "focused", on: boolean): void {
    this[what] = on;
    this.syncRotation();
  }

  private syncRotation(): void {
    const want = this.isConnected && this.hasAttribute("autoplay") && !motionOff(this) && !this.userPaused && !this.hovered && !this.focused && this.count > 1;
    if (want && !this.timer) this.timer = setInterval(() => this.next(), this.interval());
    if (!want) this.stopTimer();
    this.renderRotation();
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case "ArrowRight": this.next(); break;
      case "ArrowLeft": this.prev(); break;
      case "Home": this.goTo(0); break;
      case "End": this.goTo(this.last()); break;
      default: return;
    }
    e.preventDefault();
  };

  /** A slide's left edge in the track's scroll coordinates. */
  private slideLeft(slide: HTMLElement): number {
    return slide.getBoundingClientRect().left - this.track.getBoundingClientRect().left + this.track.scrollLeft;
  }

  private scrollToIndex(): void {
    const slide = this.slides()[this.index];
    if (!slide) return;
    const left = this.slideLeft(slide);
    if (Math.abs(left - this.track.scrollLeft) < 1) return;
    this.track.scrollTo?.({ left, behavior: motionOff(this) ? "instant" : "smooth" });
  }

  private onScroll = (): void => {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(this.settle, 120);
  };

  /** The track came to rest: the slide nearest its start is the current one. */
  private settle = (): void => {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    const slides = this.slides();
    if (!slides.length) return;
    const at = this.track.scrollLeft;
    let best = 0;
    slides.forEach((s, i) => {
      if (Math.abs(this.slideLeft(s) - at) < Math.abs(this.slideLeft(slides[best]) - at)) best = i;
    });
    if (best === this.index) return;
    this.setAttribute("index", String(best));
    this.dispatchEvent(new CustomEvent("talos:change", { detail: { index: best }, bubbles: true, composed: true }));
  };

  private renderRotation(): void {
    const auto = this.hasAttribute("autoplay");
    this.rotation.hidden = !auto;
    const on = this.playing || (auto && !this.userPaused && !motionOff(this) && (this.hovered || this.focused));
    this.rotation.textContent = on ? "Pause" : "Play";
    this.rotation.setAttribute("aria-label", on ? "Stop slide rotation" : "Start slide rotation");
    // APG: announce slide changes only while the user drives them.
    this.track.setAttribute("aria-live", this.playing ? "off" : "polite");
  }

  private render(): void {
    const slides = this.slides();
    const n = slides.length;
    const i = this.index;
    const p = this.perView();
    const shown = (k: number) => k >= i && k < i + p;
    this.section.setAttribute("aria-label", this.getAttribute("label") ?? "Carousel");
    this.track.style.setProperty("--_n", String(Math.max(1, Math.trunc(num(this, "per-view", 1)))));
    slides.forEach((s, k) => {
      s.setAttribute("role", "group");
      s.setAttribute("aria-roledescription", "slide");
      if (!s.hasAttribute("aria-label") || s.dataset.talosSlide === "auto") {
        s.setAttribute("aria-label", `${k + 1} of ${n}`);
        s.dataset.talosSlide = "auto";
      }
      s.toggleAttribute("data-current", shown(k));
    });
    const loop = this.hasAttribute("loop");
    this.prevBtn.disabled = n < 2 || (!loop && i <= 0);
    this.nextBtn.disabled = n < 2 || (!loop && i >= this.last());
    this.position.textContent = n ? `${p > 1 ? `${i + 1}–${i + p}` : i + 1} / ${n}` : "—";
    const ticks = n <= MAX_TICKS ? n : 0;
    if (this.ticks.childElementCount !== ticks) {
      this.ticks.replaceChildren(...Array.from({ length: ticks }, () => Object.assign(document.createElement("span"), { className: "tick" })));
    }
    [...this.ticks.children].forEach((t, k) => t.toggleAttribute("data-current", shown(k)));
    this.renderRotation();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-carousel": TalosCarousel;
  }
}
