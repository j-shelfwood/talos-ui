/**
 * <talos-command> — a command palette (WAI-ARIA APG Combobox in a modal
 * Dialog). It sits inside a light-DOM `<dialog class="talos-dialog">`, so the
 * browser keeps the top layer, the inert page, the focus trap and Esc, and the
 * dialog opener (`data-talos-dialog-open`, `commandfor`) opens it too. The items
 * are light-DOM `<option value>` and `<a href>` children, optionally grouped by
 * `<optgroup label>` or `data-group`, so a server-rendered list (and a Livewire
 * morph of it) is the source of truth; the shadow listbox is rebuilt from them.
 *
 *   <dialog id="palette" class="talos-dialog talos-dialog--lg" closedby="any" aria-label="Command palette">
 *     <talos-command hotkey="mod+k" placeholder="Search…">
 *       <optgroup label="Runs"><option value="rerun" data-hint="R">Rerun last</option></optgroup>
 *       <a href="/settings" data-group="Pages" data-hint="G S">Settings</a>
 *     </talos-command>
 *   </dialog>
 *
 * Keyboard: Up / Down move the active item, Home / End jump to the first / last,
 * PageUp / PageDown move ten; Enter activates it; Esc closes the dialog; typing
 * filters. Focus returns to the element that had it before the palette opened.
 *
 * Attributes:
 *   hotkey       opens the palette from anywhere, e.g. `mod+k` (mod = ⌘ on Apple
 *                platforms, Ctrl elsewhere; one without mod/ctrl/alt is ignored
 *                in a text field; see hotkey.ts)               (default none)
 *   placeholder  the search field's placeholder                 (optional)
 *   label        accessible name of the field and the listbox   (default the placeholder, else "Search")
 *   empty-label  text when a query matches nothing             (default "No results")
 *   server       the server filters: no client filtering; each keystroke fires
 *                `input` for `wire:model.live` and the server re-renders the items (flag)
 *
 * Items: `<option value>` (value falls back to its text) or `<a href>` (value
 * `data-value`, else the href); `label` overrides the text; `data-hint` adds
 * trailing hint text such as a shortcut; `disabled` (or `aria-disabled="true"`
 * on a link) skips it. An item, or an ancestor inside the palette, with
 * `data-group` puts it under that heading.
 *
 * Properties: el.query (also el.value, so `wire:model` binds it): the search
 *             text; setting it filters without an event.
 * Methods:    open(), close(). Closing clears the query (firing `input`), so a reopen starts from the full list.
 * Events:     input (native, bubbling) on each keystroke, el.value = the query;
 *             talos:select {value, item} (cancelable) when an item is activated:
 *             unless cancelled the palette closes and a link item navigates.
 */
import { elementBase } from "./base";
import { upgradeProps } from "./bands";
import { isApplePlatform, matchesHotkey, parseHotkey, type Hotkey } from "./hotkey";
import { Listbox, type ListboxItem } from "./listbox";

/** One light-DOM item, as the palette lists it. */
export interface CommandItem extends ListboxItem {
  /** The light-DOM element: activating an `<a>` clicks it. */
  el: HTMLOptionElement | HTMLAnchorElement;
}

/** Detail of `talos:select`. */
export interface CommandSelectDetail {
  value: string;
  item: HTMLOptionElement | HTMLAnchorElement;
}

const PAGE = 10;
const ITEM_ATTRS = ["value", "label", "disabled", "href", "aria-disabled", "data-value", "data-group", "data-hint"];

/** Lowercase without diacritics, so "cafe" finds "Café". */
const fold = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Fuzzy-lite match of a folded query on a folded label: every word of the query
 * occurs in the label, or the query's letters occur in order ("strt" finds "Start run").
 */
export function matchesQuery(label: string, query: string): boolean {
  const words = query.split(/\s+/).filter(Boolean);
  if (!words.length || words.every((w) => label.includes(w))) return true;
  const compact = words.join("");
  let at = 0;
  for (const ch of label) if (ch === compact[at] && ++at === compact.length) return true;
  return false;
}

const STYLE = /* css */ `
  :host {
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.55));
    --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
    --_active: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.1);
    --_dur: var(--talos-dur-fast, 180ms);
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    color-scheme: var(--talos-color-scheme, dark);
    color: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
    font-family: var(--talos-font-body, system-ui, sans-serif);
    font-size: var(--talos-text-base, 1rem);
  }
  .search {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    /* Right padding clears the dialog's top-right cut. */
    padding: 0.75rem max(1.25rem, var(--talos-chamfer, 0px)) 0.75rem 1.25rem;
    border-bottom: 1px solid var(--_edge);
  }
  .glyph {
    flex: none;
    width: 0.8rem;
    height: 0.8rem;
    border: 1.5px solid var(--_muted);
    border-radius: 50%;
    position: relative;
    box-sizing: border-box;
  }
  .glyph::after {
    content: "";
    position: absolute;
    right: -0.3rem;
    bottom: -0.3rem;
    width: 0.35rem;
    height: 1.5px;
    background: var(--_muted);
    transform: rotate(45deg);
  }
  .input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0.25rem 0;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: var(--talos-text-md, 1.125rem);
    font-weight: 300;
    line-height: 1.5;
    color: var(--_fg);
    caret-color: var(--_fg);
    outline: none;
  }
  .input::placeholder { color: var(--_muted); }
  .listbox {
    flex: 1 1 auto;
    min-height: 0;
    max-height: var(--talos-command-height, 22rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.25rem 0 0.5rem;
    font-size: var(--talos-text-sm, 0.875rem);
  }
  .group-label {
    padding: 0.6rem 1.25rem 0.25rem;
    color: var(--_muted);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.65rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 1.25rem;
    cursor: pointer;
    transition: var(--talos-still, background-color var(--_dur) var(--talos-ease-out, ease));
  }
  .label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hint {
    flex: none;
    padding: 0.05rem 0.35rem;
    border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    border-radius: var(--talos-radius-sm, 2px);
    color: var(--_muted);
    font-family: var(--talos-font-mono, ui-monospace, monospace);
    font-size: calc(0.7rem * var(--talos-type-scale, 1));
    line-height: 1.4;
  }
  /* The active item reads without colour too: a leading bar, not only a fill. */
  .option.active { background: var(--_active); color: var(--_fg); box-shadow: inset 2px 0 0 var(--_fg); }
  .option[aria-disabled="true"] { opacity: 0.45; cursor: not-allowed; }
  .option[hidden], .group[hidden], .empty[hidden] { display: none; }
  .empty { padding: 0.75rem 1.25rem; color: var(--_muted); }
  :host([static]) .option { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .option { transition: none; }
  }
  @media (forced-colors: active) {
    .search { border-bottom-color: CanvasText; }
    .glyph { border-color: CanvasText; }
    .glyph::after { background: CanvasText; }
    .option.active { forced-color-adjust: none; background: Highlight; color: HighlightText; box-shadow: none; }
    .option.active .hint { color: HighlightText; border-color: HighlightText; }
    .hint { border-color: CanvasText; }
  }
`;

export class TalosCommand extends elementBase() {
  static get observedAttributes() {
    return ["placeholder", "label", "empty-label", "server", "hotkey"];
  }

  private root: ShadowRoot;
  private input: HTMLInputElement;
  private list: Listbox<CommandItem>;
  /** The folded label per item, for the client filter. */
  private folded: string[] = [];
  private dialog: HTMLDialogElement | null = null;
  private shown = false;
  /** The element focused before this palette opened it, to return focus to. */
  private opener: Element | null = null;
  private hotkey: Hotkey | null = null;
  private items: MutationObserver | null = null;
  private dialogObserver: MutationObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open", delegatesFocus: true });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="search" part="search"><span class="glyph" part="glyph" aria-hidden="true"></span><input class="input" part="input" id="input" type="text" role="combobox" aria-expanded="true" aria-controls="listbox" aria-autocomplete="list" autocomplete="off" spellcheck="false"></div>
      <div class="listbox" part="listbox" role="listbox" id="listbox"></div>`;
    this.input = this.root.querySelector("input")!;
    const listbox = this.root.querySelector<HTMLElement>(".listbox")!;
    this.list = new Listbox<CommandItem>(listbox, document.createElement("div"), (i) => this.passes(i));
    this.input.addEventListener("input", this.onInput);
    this.input.addEventListener("change", (e) => e.stopPropagation());
    this.input.addEventListener("keydown", this.onKeydown);
    // Pressing an item must not move focus off the search field.
    listbox.addEventListener("pointerdown", (e) => e.preventDefault());
    listbox.addEventListener("mousedown", (e) => e.preventDefault());
    listbox.addEventListener("click", this.onItemClick);
    listbox.addEventListener("pointermove", this.onItemHover);
  }

  connectedCallback(): void {
    upgradeProps(this, ["query", "value"]);
    this.items = new MutationObserver(() => this.readItems());
    this.items.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ITEM_ATTRS });
    this.dialog = this.closest("dialog");
    if (this.dialog) {
      this.dialogObserver = new MutationObserver(() => this.syncOpen());
      this.dialogObserver.observe(this.dialog, { attributes: true, attributeFilter: ["open"] });
    }
    this.syncHotkey();
    this.readItems();
    this.syncOpen();
  }

  disconnectedCallback(): void {
    this.items?.disconnect();
    this.dialogObserver?.disconnect();
    this.items = this.dialogObserver = null;
    this.dialog = null;
    this.shown = false;
    window.removeEventListener("keydown", this.onHotkey);
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.isConnected || old === value) return;
    if (name === "hotkey") this.syncHotkey();
    if (name === "server") this.list.settle();
    this.render();
  }

  // --- public API ------------------------------------------------------------

  /** The search text. */
  get query(): string { return this.input.value; }
  set query(v: string) {
    const next = v == null ? "" : String(v);
    if (next === this.input.value) return;
    this.input.value = next;
    this.refilter();
  }

  /** The search text, under the name `wire:model` reads and writes. */
  get value(): string { return this.query; }
  set value(v: string) { this.query = v; }

  /** The items as read from the light DOM. */
  get itemList(): readonly CommandItem[] { return this.list.items; }

  /** Open the palette's dialog (modal) and focus the search field. */
  open(): void {
    const dialog = this.dialog;
    if (!dialog) return;
    if (dialog.open) {
      this.focusInput();
      return;
    }
    const active = document.activeElement;
    this.opener = active && active !== document.body ? active : null;
    dialog.showModal();
    this.syncOpen();
  }

  /** Close the palette's dialog. */
  close(): void {
    if (this.dialog?.open) this.dialog.close();
    this.syncOpen();
  }

  // --- model -----------------------------------------------------------------

  private readItems(): void {
    const items = [...this.querySelectorAll<HTMLOptionElement | HTMLAnchorElement>("option, a[href]")].map((el): CommandItem => {
      const label = el.getAttribute("label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim();
      const optgroup = el.closest("optgroup");
      const tagged = el.closest("[data-group]");
      const group = optgroup && this.contains(optgroup) ? optgroup.getAttribute("label") ?? "" : tagged && tagged !== this && this.contains(tagged) ? tagged.getAttribute("data-group") : null;
      const link = el instanceof HTMLAnchorElement;
      return {
        value: (link ? (el.getAttribute("data-value") ?? el.getAttribute("href")) : el.getAttribute("value")) ?? label,
        label,
        disabled: el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || Boolean(optgroup?.hasAttribute("disabled")),
        group,
        hint: el.getAttribute("data-hint"),
        el,
      };
    });
    this.folded = items.map((o) => fold(o.label));
    this.list.set(items);
    this.list.settle();
    this.render();
  }

  private passes(i: number): boolean {
    if (this.hasAttribute("server")) return true;
    const q = fold(this.input.value.trim());
    return !q || matchesQuery(this.folded[i], q);
  }

  // --- rendering -------------------------------------------------------------

  private render(): void {
    const placeholder = this.getAttribute("placeholder");
    const label = this.getAttribute("label") ?? placeholder ?? "Search";
    if (placeholder === null) this.input.removeAttribute("placeholder");
    else this.input.placeholder = placeholder;
    this.input.setAttribute("aria-label", label);
    this.list.el.setAttribute("aria-label", label);
    const active = this.list.items[this.list.active]?.value;
    this.list.render(this.input, true, new Set(active === undefined ? [] : [active]), this.getAttribute("empty-label") ?? "No results");
    // Nothing typed is no failed search: the empty text waits for a query.
    if (!this.input.value.trim()) this.list.empty.hidden = true;
  }

  private refilter(): void {
    if (!this.hasAttribute("server")) this.list.edge("first");
    this.render();
  }

  // --- dialog ----------------------------------------------------------------

  /** Follow the dialog's open state, whatever opened or closed it. */
  private syncOpen(): void {
    const open = Boolean(this.dialog?.open);
    if (open === this.shown) return;
    this.shown = open;
    if (open) {
      this.list.settle();
      this.render();
      this.focusInput();
      return;
    }
    if (this.input.value !== "") {
      this.input.value = "";
      this.refilter();
      this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    const opener = this.opener;
    this.opener = null;
    if (opener instanceof HTMLElement && opener.isConnected && document.activeElement !== opener) opener.focus();
  }

  private focusInput(): void {
    this.input.focus({ preventScroll: true });
    this.input.select();
  }

  private syncHotkey(): void {
    this.hotkey = parseHotkey(this.getAttribute("hotkey"), isApplePlatform());
    if (this.hotkey) window.addEventListener("keydown", this.onHotkey);
    else window.removeEventListener("keydown", this.onHotkey);
  }

  private onHotkey = (e: KeyboardEvent): void => {
    // A second palette on the same key (a hidden twin) leaves it to the first.
    if (!this.hotkey || e.defaultPrevented || e.repeat || !matchesHotkey(e, this.hotkey)) return;
    e.preventDefault();
    this.open();
  };

  // --- activation ------------------------------------------------------------

  /** Activate item `i`: announce it, then (unless cancelled) close and follow a link. */
  private activate(i: number): void {
    const item = this.list.items[i];
    if (!item || item.disabled) return;
    const detail: CommandSelectDetail = { value: item.value, item: item.el };
    const go = this.dispatchEvent(new CustomEvent("talos:select", { detail, bubbles: true, composed: true, cancelable: true }));
    if (!go) return;
    this.close();
    if (item.el instanceof HTMLAnchorElement) item.el.click();
  }

  private onInput = (e: Event): void => {
    // The field's own event is internal: the host fires its own, whose target.value is the query.
    e.stopPropagation();
    this.refilter();
    this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    const step = (fn: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
      this.render();
    };
    switch (e.key) {
      case "ArrowDown": return step(() => this.list.move(1));
      case "ArrowUp": return step(() => this.list.move(-1));
      case "PageDown": return step(() => this.list.move(PAGE));
      case "PageUp": return step(() => this.list.move(-PAGE));
      case "Home": return step(() => this.list.edge("first"));
      case "End": return step(() => this.list.edge("last"));
      case "Enter":
        e.preventDefault();
        if (this.list.active >= 0) this.activate(this.list.active);
        return;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        this.close();
    }
  };

  private onItemClick = (e: MouseEvent): void => {
    const i = this.list.indexAt(e.target);
    if (i < 0) return;
    this.list.active = i;
    this.render();
    this.activate(i);
  };

  private onItemHover = (e: PointerEvent): void => {
    const i = this.list.indexAt(e.target);
    if (i < 0 || this.list.items[i].disabled || i === this.list.active) return;
    this.list.active = i;
    this.render();
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-command": TalosCommand;
  }
}
