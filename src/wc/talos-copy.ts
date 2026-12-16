/**
 * <talos-copy> — a copy button: a press writes text to the clipboard, the label
 * turns to "Copied" (announced) and the button carries [data-copied] until the
 * label resets. Wires the `.talos-code__copy` button of a `.talos-code` block.
 *
 *   <figure class="talos-code">
 *     <figcaption class="talos-code__bar">deploy.sh
 *       <talos-copy><button class="talos-code__copy">Copy</button></talos-copy>
 *     </figcaption>
 *     <pre class="talos-code__body"><code>bun run build</code></pre>
 *   </figure>
 *
 *   <talos-copy value="sk_live_…"><button class="talos-button talos-button--sm">Copy key</button></talos-copy>
 *
 * Text, first that applies: the `value` attribute; the element named by `for`
 * (an input's or textarea's value, else its text); the `.talos-code__body` of
 * the enclosing `.talos-code`. Everything else is <talos-action>: the run,
 * labels, `reset`, the live region and talos:action / talos:done / talos:failed
 * (talos:done detail.value is the copied text).
 *
 * Attributes:
 *   value         the text to copy
 *   for           id of the element whose value or text to copy
 *   done-label    label after a copy (default "Copied")
 *   failed-label  label when the clipboard refuses (default "Copy failed")
 *   reset         ms before the label returns (default 2000)
 */
import { ACTION_ATTRS, TalosAction, type ActionState } from "./talos-action";
import { controlOf } from "./control";

const LABELS: Partial<Record<ActionState, string>> = { done: "Copied", failed: "Copy failed" };

export class TalosCopy extends TalosAction {
  static get observedAttributes() {
    return [...ACTION_ATTRS, "value", "for"];
  }

  /** The text a press copies now; null when there is none. */
  get text(): string | null {
    const own = this.getAttribute("value");
    if (own !== null) return own;
    const id = this.getAttribute("for");
    const source = id ? (this.getRootNode() as Document | ShadowRoot).getElementById?.(id) ?? document.getElementById(id) : null;
    if (source) return source instanceof HTMLInputElement || source instanceof HTMLTextAreaElement ? source.value : source.textContent ?? "";
    const body = this.closest(".talos-code")?.querySelector(".talos-code__body");
    return body ? body.textContent ?? "" : null;
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (name === "value" || name === "for") return;
    super.attributeChangedCallback(name, old, value);
    if (name === "state") controlOf(this)?.toggleAttribute("data-copied", this.state === "done");
  }

  protected defaultLabel(state: ActionState): string {
    return LABELS[state] ?? super.defaultLabel(state);
  }

  protected async perform(): Promise<string> {
    const text = this.text;
    if (text === null) throw new Error("talos-copy: nothing to copy (set value or for)");
    if (!navigator.clipboard?.writeText) throw new Error("talos-copy: the Clipboard API is unavailable (needs a secure context)");
    await navigator.clipboard.writeText(text);
    return text;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-copy": TalosCopy;
  }
}
