/**
 * <talos-hold> — confirm a serious action by holding the button down. Pressing
 * starts a fill across the button; holding for `duration` fires talos:confirm,
 * letting go earlier cancels and the fill drops back. Space or Enter held down
 * does the same from the keyboard. A plain click or tap does nothing but
 * announce the hint, and the button's native activation (a form submit) is
 * suppressed, so the action can only happen through the hold.
 *
 *   <talos-hold duration="1500" done-label="Burned">
 *     <button class="talos-button">Hold to burn</button>
 *   </talos-hold>
 *
 *   hold.addEventListener("talos:confirm", () => $wire.burn());
 *
 * States, reflected as data-state on the button: idle → holding → done (back to
 * idle after `reset`). The fill is --talos-progress on the host, 0..1. The hint
 * is also the button's accessible description.
 *
 * Attributes:
 *   duration     ms to hold (default 1500)
 *   hint         announced on a click without a hold, and the description (default "Press and hold to confirm")
 *   done-label   label and announcement after the hold (default "Confirmed")
 *   reset        ms before done returns to idle (default 2000; 0 keeps it)
 *
 * Property: el.state ("idle" | "holding" | "done", read-only).
 * Events:   talos:confirm {duration}, talos:cancel {progress} (released early). Composed, bubbling.
 */
import { num } from "./bands";
import { controlOf, labelOf, labelText, setLabel, announce, liveRegion, watchChildren } from "./control";
import { elementBase } from "./base";
import { clamp } from "../util";

export type HoldState = "idle" | "holding" | "done";

const DEFAULT_DURATION_MS = 1500;
const DEFAULT_RESET_MS = 2000;
const DEFAULT_HINT = "Press and hold to confirm";

let seq = 0;

export class TalosHold extends elementBase() {
  static get observedAttributes() {
    return ["duration", "hint", "done-label"];
  }

  private current: HoldState = "idle";
  private idleLabel = "";
  private startedAt = 0;
  private frame = 0;
  private finish: ReturnType<typeof setTimeout> | null = null;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private hintEl: HTMLElement | null = null;
  /** A pointer press ends in a click (keys are prevented and make none); that click must not announce the hint. */
  private pressed = false;
  private unwatch: (() => void) | null = null;

  connectedCallback(): void {
    liveRegion(this);
    this.addEventListener("pointerdown", this.onPointerDown);
    this.addEventListener("pointerup", this.onRelease);
    this.addEventListener("pointerleave", this.onRelease);
    this.addEventListener("pointercancel", this.onRelease);
    this.addEventListener("keydown", this.onKeyDown);
    this.addEventListener("keyup", this.onKeyUp);
    this.addEventListener("focusout", this.onRelease);
    this.addEventListener("click", this.onClick);
    this.addEventListener("contextmenu", this.onContextMenu);
    this.unwatch = watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("pointerdown", this.onPointerDown);
    this.removeEventListener("pointerup", this.onRelease);
    this.removeEventListener("pointerleave", this.onRelease);
    this.removeEventListener("pointercancel", this.onRelease);
    this.removeEventListener("keydown", this.onKeyDown);
    this.removeEventListener("keyup", this.onKeyUp);
    this.removeEventListener("focusout", this.onRelease);
    this.removeEventListener("click", this.onClick);
    this.removeEventListener("contextmenu", this.onContextMenu);
    this.unwatch?.();
    this.unwatch = null;
    this.stop();
    if (this.resetTimer) clearTimeout(this.resetTimer);
    this.resetTimer = null;
    if (this.current !== "done") this.current = "idle";
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get state(): HoldState {
    return this.current;
  }

  private get duration(): number {
    return Math.max(0, num(this, "duration", DEFAULT_DURATION_MS));
  }

  private inButton(e: Event): HTMLButtonElement | null {
    const button = controlOf(this);
    return button && !button.disabled && e.target instanceof Node && button.contains(e.target) ? button : null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || !this.inButton(e)) return;
    this.pressed = true;
    this.begin();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if ((e.key !== " " && e.key !== "Enter") || !this.inButton(e)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.begin();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if ((e.key !== " " && e.key !== "Enter") || !this.inButton(e)) return;
    e.preventDefault();
    this.release();
  };

  private onRelease = (e: Event): void => {
    if (e.type !== "pointerup") this.pressed = false;
    this.release();
  };

  private onClick = (e: MouseEvent): void => {
    if (!this.inButton(e)) return;
    e.preventDefault();
    if (this.pressed) {
      this.pressed = false;
      return;
    }
    if (this.current === "idle") announce(this, this.hint());
  };

  /** A long touch opens the context menu on some platforms; a hold must not. */
  private onContextMenu = (e: Event): void => {
    if (this.current === "holding") e.preventDefault();
  };

  private begin(): void {
    if (this.current !== "idle") return;
    this.render();
    this.current = "holding";
    this.startedAt = performance.now();
    this.paint(0);
    this.render();
    this.finish = setTimeout(() => this.complete(), this.duration);
    const tick = (): void => {
      if (this.current !== "holding") return;
      this.paint((performance.now() - this.startedAt) / (this.duration || 1));
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private release(): void {
    if (this.current !== "holding") return;
    const progress = clamp((performance.now() - this.startedAt) / (this.duration || 1), 0, 1);
    this.stop();
    this.current = "idle";
    this.render();
    this.dispatchEvent(new CustomEvent("talos:cancel", { detail: { progress }, bubbles: true, composed: true }));
  }

  private complete(): void {
    if (this.current !== "holding") return;
    this.stop();
    this.current = "done";
    this.render();
    const text = this.doneLabel();
    announce(this, text);
    this.dispatchEvent(new CustomEvent("talos:confirm", { detail: { duration: this.duration }, bubbles: true, composed: true }));
    const reset = num(this, "reset", DEFAULT_RESET_MS);
    if (reset > 0) {
      this.resetTimer = setTimeout(() => {
        this.resetTimer = null;
        this.current = "idle";
        this.render();
      }, reset);
    }
  }

  private stop(): void {
    if (this.finish) clearTimeout(this.finish);
    this.finish = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.paint(null);
  }

  private paint(fraction: number | null): void {
    if (fraction === null) this.style.removeProperty("--talos-progress");
    else this.style.setProperty("--talos-progress", String(clamp(fraction, 0, 1)));
  }

  private hint(): string {
    return this.getAttribute("hint") ?? DEFAULT_HINT;
  }

  private doneLabel(): string {
    return this.getAttribute("done-label") ?? "Confirmed";
  }

  private render(): void {
    const button = controlOf(this);
    if (!button) return;
    if (button.localName === "button" && !button.hasAttribute("type")) button.setAttribute("type", "button");
    const target = labelOf(button);
    if ((button.dataset.state ?? "idle") !== "done") this.idleLabel = labelText(target);
    const text = this.current === "done" ? this.doneLabel() : this.idleLabel;
    if (labelText(target) !== text) setLabel(target, text);
    button.dataset.state = this.current;
    this.describe(button);
  }

  /** The hint as the button's accessible description, in a hidden sibling it points at. */
  private describe(button: HTMLElement): void {
    if (!this.hintEl || !this.contains(this.hintEl)) {
      this.hintEl = document.createElement("span");
      this.hintEl.id = `talos-hold-hint-${++seq}`;
      this.hintEl.hidden = true;
      this.append(this.hintEl);
    }
    this.hintEl.textContent = this.hint();
    const ids = new Set((button.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean));
    ids.add(this.hintEl.id);
    button.setAttribute("aria-describedby", [...ids].join(" "));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-hold": TalosHold;
  }
}
