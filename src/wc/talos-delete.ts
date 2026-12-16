/**
 * <talos-delete> — delete with a way back. A press does not delete: it opens an
 * undo window, the button turns into "Undo 5s" counting down, and only when the
 * window runs out does the element fire talos:commit, the moment to delete for
 * real. A second press inside the window undoes. The countdown holds while a
 * pointer comes back over the button or keyboard focus is on it (WCAG 2.2.1).
 *
 *   <talos-delete window="5000">
 *     <button class="talos-button talos-button--ghost">Delete run</button>
 *   </talos-delete>
 *
 *   del.addEventListener("talos:delete", () => row.classList.add("is-deleting"));
 *   del.addEventListener("talos:undo", () => row.classList.remove("is-deleting"));
 *   del.addEventListener("talos:commit", () => row.remove());   // or $wire.delete(id)
 *
 * States, reflected as data-state on the button: idle → pending (the window) →
 * done (committed; further presses do nothing), or pending → idle on undo. Each
 * change is announced through a polite live region. Removing the element while
 * pending cancels the window without a commit: nothing was deleted.
 *
 * Attributes:
 *   window          undo window in ms (default 5000) (range 1000..30000 step 500)
 *   undo-label      the button label during the window; {seconds} is the time left (default "Undo {seconds}s")
 *   pending-label   announced when the window opens (default "Deleted. Press undo to restore.")
 *   restored-label  announced on undo (default "Restored")
 *   done-label      label and announcement after the commit (default "Deleted")
 *   locale          number locale for {seconds}
 *
 * Property: el.state ("idle" | "pending" | "done", read-only); el.undo(), el.commit().
 * Events:   talos:delete (cancelable; cancel to refuse the press), talos:undo,
 *           talos:commit. All composed, bubbling, detail {}.
 */
import { num } from "./bands";
import { controlOf, labelOf, labelText, setLabel, announce, liveRegion, watchChildren } from "./control";
import { formatNumber } from "./format";
import { PausableTimer } from "./timer";
import { elementBase } from "./base";

export type DeleteState = "idle" | "pending" | "done";

const DEFAULT_WINDOW_MS = 5000;
/** How often the label's seconds and the fill are redrawn during the window. */
const TICK_MS = 250;

export class TalosDelete extends elementBase() {
  static get observedAttributes() {
    return ["window", "undo-label", "done-label"];
  }

  private current: DeleteState = "idle";
  private idleLabel = "";
  private ticker: ReturnType<typeof setInterval> | null = null;
  private total = DEFAULT_WINDOW_MS;
  private timer = new PausableTimer(() => this.commit());
  private unwatch: (() => void) | null = null;

  connectedCallback(): void {
    liveRegion(this);
    this.addEventListener("click", this.onClick);
    this.addEventListener("pointerenter", this.hold);
    this.addEventListener("pointerleave", this.release);
    this.addEventListener("focusin", this.hold);
    this.addEventListener("focusout", this.release);
    this.unwatch = watchChildren(this, () => this.render());
    this.render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("click", this.onClick);
    this.removeEventListener("pointerenter", this.hold);
    this.removeEventListener("pointerleave", this.release);
    this.removeEventListener("focusin", this.hold);
    this.removeEventListener("focusout", this.release);
    this.unwatch?.();
    this.unwatch = null;
    if (this.current === "pending") {
      this.timer.cancel();
      this.stopTicker();
      this.current = "idle";
    }
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get state(): DeleteState {
    return this.current;
  }

  /** Close the window without deleting. No-op unless pending. */
  undo(): void {
    if (this.current !== "pending") return;
    this.timer.cancel();
    this.stopTicker();
    this.current = "idle";
    this.render();
    announce(this, this.getAttribute("restored-label") ?? "Restored");
    this.emit("talos:undo");
  }

  /** End the window now and fire talos:commit. No-op unless pending. */
  commit(): void {
    if (this.current !== "pending") return;
    this.timer.cancel();
    this.stopTicker();
    this.current = "done";
    this.render();
    announce(this, this.doneLabel());
    this.emit("talos:commit");
  }

  private start(): void {
    if (!this.emit("talos:delete", true)) return;
    this.render();
    this.total = Math.max(0, num(this, "window", DEFAULT_WINDOW_MS));
    this.current = "pending";
    this.timer.start(this.total);
    this.ticker = setInterval(() => this.render(), TICK_MS);
    this.render();
    announce(this, this.getAttribute("pending-label") ?? "Deleted. Press undo to restore.");
  }

  private onClick = (e: MouseEvent): void => {
    const button = controlOf(this);
    if (!button || !(e.target instanceof Node) || !button.contains(e.target) || button.disabled) return;
    e.preventDefault();
    if (this.current === "idle") this.start();
    else if (this.current === "pending") this.undo();
  };

  /**
   * Hold the window while the user comes back to it: a pointer entering the
   * button (not the one that just pressed it, which is already inside) or
   * keyboard focus landing on it. Mouse focus left behind by the press does not hold it.
   */
  private hold = (e: Event): void => {
    if (e.type === "focusin" && !(e.target instanceof Element && e.target.matches(":focus-visible"))) return;
    this.timer.pause();
  };
  private release = (e: Event): void => {
    const next = (e as FocusEvent).relatedTarget;
    if (e.type === "focusout" && next instanceof Node && this.contains(next)) return;
    if (e.type === "pointerleave" && this.contains(document.activeElement) && document.activeElement!.matches(":focus-visible")) return;
    this.timer.resume();
  };

  private doneLabel(): string {
    return this.getAttribute("done-label") ?? "Deleted";
  }

  private render(): void {
    const button = controlOf(this);
    if (!button) return;
    const target = labelOf(button);
    if (this.current === "idle" && (button.dataset.state ?? "idle") === "idle") this.idleLabel = labelText(target);
    let text = this.idleLabel;
    if (this.current === "pending") {
      const left = this.timer.remaining;
      const seconds = formatNumber(this, Math.ceil(left / 1000), { precision: 0 });
      text = (this.getAttribute("undo-label") ?? "Undo {seconds}s").replace("{seconds}", seconds);
      this.style.setProperty("--talos-progress", String(this.total > 0 ? left / this.total : 0));
    } else {
      this.style.removeProperty("--talos-progress");
      if (this.current === "done") text = this.doneLabel();
    }
    if (labelText(target) !== text) setLabel(target, text);
    button.dataset.state = this.current;
  }

  private stopTicker(): void {
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
  }

  private emit(type: string, cancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent(type, { detail: {}, bubbles: true, composed: true, cancelable }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-delete": TalosDelete;
  }
}
