/**
 * <talos-action> — a button that reports its own run. The label moves
 * idle → busy → done | failed, each change after idle is announced through a
 * polite live region, a press while busy is ignored, and done or failed returns
 * to idle on its own. Covers the changing-label and refresh-button patterns;
 * <talos-copy> and <talos-download> extend it.
 *
 *   <talos-action busy-label="Saving" done-label="Saved" failed-label="Save failed">
 *     <button class="talos-button">Save</button>
 *   </talos-action>
 *
 *   action.addEventListener("talos:action", (e) => e.detail.waitUntil(save()));
 *
 *   <talos-action busy-label="Refreshing" done-label="Updated">
 *     <button class="talos-button talos-button--ghost">
 *       <span class="talos-action__icon" aria-hidden="true">↻</span>
 *       <span class="talos-button__label">Refresh</span>
 *     </button>
 *   </talos-action>
 *
 * Button: the child with slot="trigger", else the first <button> inside. Label:
 * its `.talos-button__label` or [data-label] descendant, else the button's own
 * text (put the label in `.talos-button__label` when the button holds an icon).
 *
 * Run: a press dispatches talos:action (cancelable). A listener that calls
 * `detail.waitUntil(promise)` during dispatch puts the element in busy until
 * every promise settles: all fulfilled → done, one rejected → failed.
 * `detail.progress(fraction)` (0..1, null to clear) fills the button and fills
 * `{progress}` in busy-label. Without waitUntil the element stays as it is,
 * for a server that drives it through the `state` attribute.
 *
 * Attributes:
 *   state         idle | busy | done | failed (reflects; absent = idle; set it to drive the element)
 *   busy-label    label while busy; `{progress}` becomes the percent (default: the idle label)
 *   done-label    label after success (default "Done")
 *   failed-label  label after failure (default "Failed")
 *   reset         ms before done or failed returns to idle (default 2000; 0 keeps it)
 *   static        no spin or fill transition (as under reduced motion)
 *
 * Property: el.state (reflects). CSS: --talos-progress (0..1) on the host while a progress is known.
 * Events:   talos:action {waitUntil, progress} (cancelable), talos:done {value},
 *           talos:failed {error}. All composed, bubbling.
 */
import { num, upgradeProps } from "./bands";
import { controlOf, labelOf, announce, liveRegion } from "./control";
import { formatPercent } from "./format";
import { elementBase } from "./base";
import { clamp } from "../util";

export type ActionState = "idle" | "busy" | "done" | "failed";

export interface ActionDetail {
  /** Keep the element busy until `promise` settles. Call it during dispatch. */
  waitUntil(promise: PromiseLike<unknown>): void;
  /** Report progress, 0..1; null clears it. */
  progress(fraction: number | null): void;
}

/** The attributes every action element observes; subclasses spread them into their own list. */
export const ACTION_ATTRS = ["state", "busy-label", "done-label", "failed-label"];

const STATES: ReadonlySet<string> = new Set(["idle", "busy", "done", "failed"]);
const DEFAULT_RESET_MS = 2000;
const DEFAULT_LABEL: Record<ActionState, string> = { idle: "", busy: "", done: "Done", failed: "Failed" };

/** Write `text` into the label element, keeping any element children (icons) of a bare button. */
function setLabel(el: HTMLElement, text: string): void {
  if (el.children.length === 0) {
    el.textContent = text;
    return;
  }
  const nodes = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "");
  if (nodes.length === 0) el.append(text);
  else nodes.forEach((n, i) => (n.textContent = i === 0 ? text : ""));
}

export class TalosAction extends elementBase() {
  static get observedAttributes() {
    return [...ACTION_ATTRS];
  }

  /** The label text at rest, read from the markup while idle. */
  private idleLabel = "";
  /** The text this element last wrote, so a server re-render of the idle label is told apart from it. */
  private written: string | null = null;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private runId = 0;
  private fraction: number | null = null;

  connectedCallback(): void {
    upgradeProps(this, ["state"]);
    liveRegion(this);
    this.addEventListener("click", this.onClick);
    this.render(false);
  }

  disconnectedCallback(): void {
    this.removeEventListener("click", this.onClick);
    this.clearReset();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    this.render(name === "state");
  }

  get state(): ActionState {
    const raw = this.getAttribute("state") ?? "idle";
    return (STATES.has(raw) ? raw : "idle") as ActionState;
  }
  set state(v: ActionState) {
    if (v === "idle" || !STATES.has(v)) this.removeAttribute("state");
    else this.setAttribute("state", v);
  }

  /**
   * Run the action as a press would: dispatch talos:action and, unless a
   * listener cancels it, the element's own work. Ignored while busy.
   */
  run(): void {
    if (this.state === "busy") return;
    const waits: PromiseLike<unknown>[] = [];
    const detail: ActionDetail = {
      waitUntil: (p) => void waits.push(p),
      progress: (f) => this.setProgress(f),
    };
    const go = this.dispatchEvent(new CustomEvent("talos:action", { detail, bubbles: true, composed: true, cancelable: true }));
    if (go) {
      const own = this.perform(detail);
      if (own) waits.push(own);
    }
    if (waits.length) void this.track(Promise.all(waits));
  }

  /** The element's own work for a press (copy, download); null when the listeners do the work. */
  protected perform(_detail: ActionDetail): Promise<unknown> | null {
    return null;
  }

  /** The default label of a state when its attribute is absent; subclasses name their own. */
  protected defaultLabel(state: ActionState): string {
    return DEFAULT_LABEL[state];
  }

  /** A string for talos:done's `value` from what the work resolved to. */
  protected doneValue(results: unknown[]): unknown {
    return results.length === 1 ? results[0] : results;
  }

  private async track(p: Promise<unknown[]>): Promise<void> {
    const id = ++this.runId;
    this.state = "busy";
    try {
      const results = await p;
      if (id !== this.runId) return;
      this.state = "done";
      this.emit("talos:done", { value: this.doneValue(results) });
    } catch (error) {
      if (id !== this.runId) return;
      this.state = "failed";
      this.emit("talos:failed", { error });
    }
  }

  private emit(type: string, detail: Record<string, unknown>): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  private onClick = (e: MouseEvent): void => {
    const button = controlOf(this);
    if (!button || !(e.target instanceof Node) || !button.contains(e.target) || button.disabled) return;
    if (this.state === "busy") {
      e.preventDefault();
      return;
    }
    this.run();
  };

  private setProgress(f: number | null): void {
    this.fraction = f === null || !Number.isFinite(f) ? null : clamp(f, 0, 1);
    if (this.fraction === null) this.style.removeProperty("--talos-progress");
    else this.style.setProperty("--talos-progress", String(this.fraction));
    if (this.state === "busy") this.render(false);
  }

  private labelFor(state: ActionState): string {
    const attr = state === "idle" ? null : this.getAttribute(`${state}-label`);
    const text = attr ?? (this.defaultLabel(state) || this.idleLabel);
    const pct = this.fraction === null ? "" : formatPercent(this, this.fraction);
    return text.replace("{progress}", pct).replace(/\s+/g, " ").trim();
  }

  private render(stateChanged: boolean): void {
    const button = controlOf(this);
    if (!button) return;
    const target = labelOf(button);
    const state = this.state;
    const current = (target.textContent ?? "").replace(/\s+/g, " ").trim();
    if (state === "idle" && current !== this.written) this.idleLabel = current;
    else if (!this.idleLabel) this.idleLabel = current;
    const text = state === "idle" ? this.idleLabel : this.labelFor(state);
    if (text !== current) setLabel(target, text);
    this.written = text;
    button.setAttribute("data-state", state);
    if (state !== "busy" && this.fraction !== null) {
      this.fraction = null;
      this.style.removeProperty("--talos-progress");
    }
    if (!stateChanged) return;
    if (state !== "idle") announce(this, text);
    this.clearReset();
    const reset = num(this, "reset", DEFAULT_RESET_MS);
    if ((state === "done" || state === "failed") && reset > 0) {
      this.resetTimer = setTimeout(() => {
        this.resetTimer = null;
        this.state = "idle";
      }, reset);
    }
  }

  private clearReset(): void {
    if (this.resetTimer !== null) clearTimeout(this.resetTimer);
    this.resetTimer = null;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-action": TalosAction;
  }
}
