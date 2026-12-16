/**
 * <talos-load-more> — a button that loads the next page of a list. A press
 * dispatches `talos:action`; the listener appends the items and hands the
 * promise to `detail.waitUntil`. While it runs the button reads busy-label
 * ("Loading"); when it settles focus moves to the first new item and the
 * number of new items is announced. Built on <talos-action>.
 *
 *   <ul id="runs" class="talos-list">…</ul>
 *   <talos-load-more for="runs"><button class="talos-button">Load more</button></talos-load-more>
 *
 *   more.addEventListener("talos:action", (e) => e.detail.waitUntil(fetchPage().then(append)));
 *
 * Auto mode (`auto`): the button loads by itself each time it scrolls into
 * view (IntersectionObserver), for an endless feed. Focus then stays where the
 * reader is; only the announcement is made. The button stays, so keyboard and
 * screen-reader users can still load on demand.
 *
 * Set `complete` when there is nothing more to load: the element hides
 * (talos-list.css) and auto mode stops.
 *
 * Attributes:
 *   for           id of the list the items are appended to (default: the previous sibling)
 *   auto          load on scroll into view (flag)
 *   margin        auto mode: how far before the viewport edge it loads (rootMargin, default "200px")
 *   complete      nothing more to load (flag)
 *   added-label   announced after a load, `{count}` filled (default "{count} more loaded")
 *   busy-label    label while loading                (default "Loading")
 *   done-label    label after the last page loads    (default: the idle label)
 *   failed-label  label after a failed load          (default "Failed")
 *   reset         as <talos-action>                  (range 0..10000 step 250)
 *   state         {"idle" | "busy" | "done" | "failed"} the phase shown; reflects,
 *                 set it to drive the element        (default idle)
 *   static        no spin or fill transition (flag)
 *
 * Events: talos:action {waitUntil, progress} (cancelable), talos:done, talos:failed,
 *         as <talos-action>; talos:load — detail = { count, first } — after
 *         new items arrived. All composed, bubbling.
 */
import { TalosAction, ACTION_ATTRS, type ActionState } from "./talos-action";
import { announce } from "./control";
import { formatPlain } from "./format";

export interface LoadMoreDetail {
  /** Items appended by the load. */
  count: number;
  /** The first new item, or null when none arrived. */
  first: Element | null;
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]";

export class TalosLoadMore extends TalosAction {
  static get observedAttributes() {
    return [...ACTION_ATTRS, "auto", "complete", "margin"];
  }

  /** Item count when the running load started. */
  private countBefore = 0;
  /** Auto mode is starting a load (set around its run()). */
  private fromAuto = false;
  /** The running load was started by auto mode: focus stays put. */
  private autoRun = false;
  private io: IntersectionObserver | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("talos:done", this.onDone);
    this.observe();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("talos:done", this.onDone);
    this.io?.disconnect();
    this.io = null;
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (this.isConnected && (name === "auto" || name === "complete" || name === "margin") && old !== value) this.observe();
  }

  /** The list new items are appended to. */
  get list(): Element | null {
    const id = this.getAttribute("for");
    return id ? document.getElementById(id) : this.previousElementSibling;
  }

  get complete(): boolean {
    return this.hasAttribute("complete");
  }
  set complete(v: boolean) {
    this.toggleAttribute("complete", Boolean(v));
  }

  run(): void {
    if (this.state === "busy" || this.complete) return;
    this.countBefore = this.list?.children.length ?? 0;
    this.autoRun = this.fromAuto;
    this.fromAuto = false;
    super.run();
  }

  protected defaultLabel(state: ActionState): string {
    return state === "busy" ? "Loading" : state === "done" ? "" : super.defaultLabel(state);
  }

  private onDone = (): void => {
    const items = [...(this.list?.children ?? [])];
    const added = items.slice(this.countBefore);
    const first = added[0] ?? null;
    if (first && !this.autoRun) focusItem(first);
    if (added.length) announce(this, (this.getAttribute("added-label") ?? "{count} more loaded").replace("{count}", formatPlain(this, added.length)));
    this.dispatchEvent(new CustomEvent<LoadMoreDetail>("talos:load", { detail: { count: added.length, first }, bubbles: true, composed: true }));
    // Auto mode: the button may still be in view after a short page; observing again re-checks it.
    // A load that brought nothing does not re-arm it, so an exhausted feed cannot spin.
    if (this.io && added.length) this.observe();
  };

  /** (Re)start auto mode's observer; a fresh observe reports the current intersection. */
  private observe(): void {
    this.io?.disconnect();
    this.io = null;
    if (!this.hasAttribute("auto") || this.complete || typeof IntersectionObserver === "undefined") return;
    this.io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || this.state === "busy" || this.complete) return;
        this.fromAuto = true;
        this.run();
      },
      { rootMargin: this.getAttribute("margin") || "200px" },
    );
    this.io.observe(this);
  }
}

/** Focus the item itself when it can take focus, else its first focusable descendant, else the item made focusable. */
function focusItem(item: Element): void {
  const el = item as HTMLElement;
  const target = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE);
  if (target) return target.focus();
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus();
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-load-more": TalosLoadMore;
  }
}
