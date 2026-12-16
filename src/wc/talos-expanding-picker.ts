/**
 * <talos-expanding-picker> — options that open to a preview, then one is
 * chosen: an accordion of options where each panel holds the option's preview
 * and a choose button; form-associated.
 *
 *   <talos-expanding-picker name="plan" value="pro" label="Plan">
 *     <div value="basic" label="Basic">1 seat, community support.</div>
 *     <div value="pro" label="Pro">10 seats, priority support, audit log.</div>
 *   </talos-expanding-picker>
 *
 * Each child element is an option: its `value` and `label` attributes name it,
 * its content is the preview (any markup; it stays in the light DOM and is
 * slotted into the panel). One panel is open at a time; opening one closes the
 * other. Opening only previews; the choose button in the panel sets the value.
 * The chosen option's header carries a ◆ mark and says "chosen", so the
 * choice reads without opening it.
 *
 * Keys (APG accordion): Enter/Space on a header opens or closes it,
 * ArrowDown/ArrowUp the next/previous header, Home/End the first/last; Tab
 * reaches the choose button of the open panel.
 *
 * Attributes:
 *   value         the chosen option's value (reflects); absent = none chosen
 *   name          form field name
 *   label         accessible name of the group
 *   choose-label  the choose button text            (default "Choose")
 *   disabled      headers still open (preview), nothing can be chosen
 *   required      no choice is invalid (valueMissing)
 *   static        panels open without the height transition (as under reduced motion)
 *
 * Property: el.value (string) — get/set; setting reflects to the attribute.
 *           el.open (string) — the value of the open option, "" when all are closed.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired when the user chooses another option. talos:open — detail
 *           = { value } — when a panel opens.
 * Parts:    group, option, header, mark, panel, choose.
 * Slots:    option-0 … option-n, assigned to the child options in order.
 *
 * Form-associated: submits `name=value` when chosen, resets to its first
 * `value` attribute, and a disabled fieldset disables choosing.
 */
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";

let seq = 0;

export interface ExpandingPickerDetail {
  value: string;
}

export class TalosExpandingPicker extends FormControl {
  static get observedAttributes() {
    return ["value", "label", "choose-label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private group: HTMLElement;
  private uid = `talos-xp-${++seq}`;
  private opened = "";
  /** The option list the shadow rows were built from. */
  private built = "";
  private watcher: MutationObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_hover: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06);
          --_on-bg: var(--talos-foreground, hsl(0 0% 100%));
          --_on-fg: var(--talos-background, hsl(0 0% 0%));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_dur: var(--talos-dur-base, 240ms);
          --_cut: var(--talos-chamfer, 14px);
          display: block;
          font-family: var(--talos-font-body, system-ui, sans-serif);
          font-size: var(--talos-text-sm, 0.8rem);
          color: var(--_fg);
        }
        :host([hidden]) { display: none; }
        .group {
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image: linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut);
          background-position: 100% 0;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, 0 100%);
        }
        .option + .option { border-top: 1px solid var(--_edge); }
        .header {
          appearance: none;
          display: flex;
          align-items: center;
          gap: 0.6rem;
          width: 100%;
          padding: 0.7rem 0.9rem;
          border: 0;
          background: transparent;
          color: inherit;
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.75rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-align: start;
          cursor: pointer;
        }
        .header:hover { background: var(--_hover); }
        .header:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: -2px; }
        .title { flex: 1; }
        .mark { width: 1ch; color: var(--_fg); }
        .chev { color: var(--_muted); transition: var(--talos-still, rotate var(--_dur) var(--talos-ease-out, ease)); }
        .header[aria-expanded="true"] .chev { rotate: 90deg; }
        .panel { display: grid; grid-template-rows: 0fr; transition: var(--talos-still, grid-template-rows var(--_dur) var(--talos-ease-out, ease)); }
        .panel[data-open] { grid-template-rows: 1fr; }
        .inner { overflow: hidden; }
        .body { padding: 0 0.9rem 0.8rem 2.4rem; color: var(--_muted); }
        .choose {
          appearance: none;
          margin-top: 0.7rem;
          padding: 0.35rem 0.9rem;
          border: 1px solid var(--_edge-strong);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_fg);
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          cursor: pointer;
        }
        .choose[aria-pressed="true"] { background: var(--_on-bg); color: var(--_on-fg); border-color: var(--_on-bg); }
        .choose:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        .choose[aria-pressed="true"]:focus-visible { outline-color: var(--_on-bg); }
        .choose:disabled { opacity: 0.45; cursor: not-allowed; }
        .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        @media (prefers-reduced-motion: reduce) { .panel, .chev { transition: none; } }
        :host([static]) .panel, :host([static]) .chev { transition: none; }
        @media (forced-colors: active) {
          .group { border-color: CanvasText; background-image: none; clip-path: none; }
          .option + .option { border-color: CanvasText; }
          .choose { border-color: ButtonText; color: ButtonText; }
          .choose[aria-pressed="true"] { forced-color-adjust: none; background: Highlight; color: HighlightText; border-color: Highlight; }
        }
      </style>
      <div class="group" part="group" role="group"></div>`;
    this.group = this.root.querySelector(".group")!;
    this.group.addEventListener("click", this.onClick);
    this.group.addEventListener("keydown", this.onKeydown);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value", "open"]);
    this.watcher = new MutationObserver(() => this.render());
    this.watcher.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ["value", "label"] });
    this.render();
  }

  disconnectedCallback(): void {
    this.watcher?.disconnect();
    this.watcher = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    const v = this.getAttribute("value") ?? "";
    return this.options().some((o) => o.value === v) ? v : "";
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  get open(): string {
    return this.opened;
  }
  set open(v: string) {
    this.opened = this.options().some((o) => o.value === v) ? v : "";
    if (this.isConnected) this.render();
  }

  /** The child options: every element child with a `value`. */
  private options(): { el: Element; value: string; label: string }[] {
    return [...this.children]
      .filter((c) => c.hasAttribute("value"))
      .map((el) => ({ el, value: el.getAttribute("value")!, label: el.getAttribute("label") || el.getAttribute("value")! }));
  }

  private headers(): HTMLButtonElement[] {
    return [...this.group.querySelectorAll<HTMLButtonElement>(".header")];
  }

  private onClick = (e: MouseEvent): void => {
    const btn = (e.target as Element).closest<HTMLButtonElement>("button[data-value]");
    if (!btn) return;
    const value = btn.dataset.value!;
    if (btn.classList.contains("header")) this.toggle(value);
    else this.choose(value);
  };

  private onKeydown = (e: KeyboardEvent): void => {
    const header = (e.target as Element).closest<HTMLButtonElement>(".header");
    if (!header || e.altKey || e.ctrlKey || e.metaKey) return;
    const all = this.headers();
    const i = all.indexOf(header);
    let to: number;
    switch (e.key) {
      case "ArrowDown": to = (i + 1) % all.length; break;
      case "ArrowUp": to = (i - 1 + all.length) % all.length; break;
      case "Home": to = 0; break;
      case "End": to = all.length - 1; break;
      case "Enter":
      case " ":
        e.preventDefault();
        this.toggle(header.dataset.value!);
        return;
      default:
        return;
    }
    e.preventDefault();
    all[to].focus();
  };

  private toggle(value: string): void {
    this.opened = this.opened === value ? "" : value;
    this.render();
    if (this.opened) this.dispatchEvent(new CustomEvent<ExpandingPickerDetail>("talos:open", { detail: { value }, bubbles: true, composed: true }));
  }

  /** A user choice: reflect and announce; nothing when unchanged or disabled. */
  private choose(value: string): void {
    if (this.isDisabled() || value === this.value) return;
    this.value = value;
    fireValueChange<ExpandingPickerDetail>(this, { value });
  }

  protected render(): void {
    const options = this.options();
    if (this.opened && !options.some((o) => o.value === this.opened)) this.opened = "";
    const key = options.map((o) => `${o.value}\u0000${o.label}`).join("\u0001");
    if (key !== this.built) {
      this.built = key;
      this.group.replaceChildren(
        ...options.map((o, i) => {
          const wrap = document.createElement("div");
          wrap.className = "option";
          wrap.setAttribute("part", "option");
          const hid = `${this.uid}-h${i}`;
          const pid = `${this.uid}-p${i}`;
          wrap.innerHTML = /* html */ `
            <button type="button" class="header" part="header" id="${hid}" aria-controls="${pid}">
              <span class="mark" part="mark" aria-hidden="true"></span>
              <span class="title"></span><span class="vh"></span>
              <span class="chev" aria-hidden="true">›</span>
            </button>
            <div class="panel" part="panel" id="${pid}" role="region" aria-labelledby="${hid}">
              <div class="inner"><div class="body"><slot name="option-${i}"></slot><div><button type="button" class="choose" part="choose"></button></div></div></div>
            </div>`;
          wrap.querySelector(".title")!.textContent = o.label;
          for (const b of wrap.querySelectorAll<HTMLElement>("button")) b.dataset.value = o.value;
          return wrap;
        }),
      );
    }
    options.forEach((o, i) => {
      if (o.el.getAttribute("slot") !== `option-${i}`) o.el.setAttribute("slot", `option-${i}`);
    });

    const value = this.value;
    const disabled = this.isDisabled();
    const chooseText = this.getAttribute("choose-label") || "Choose";
    this.group.querySelectorAll<HTMLElement>(".option").forEach((wrap, i) => {
      const o = options[i];
      const open = o.value === this.opened;
      const chosen = o.value === value;
      const header = wrap.querySelector<HTMLButtonElement>(".header")!;
      header.setAttribute("aria-expanded", String(open));
      wrap.querySelector(".mark")!.textContent = chosen ? "◆" : "";
      wrap.querySelector(".vh")!.textContent = chosen ? ", chosen" : "";
      const panel = wrap.querySelector<HTMLElement>(".panel")!;
      panel.toggleAttribute("data-open", open);
      panel.inert = !open;
      const choose = wrap.querySelector<HTMLButtonElement>(".choose")!;
      choose.textContent = chooseText;
      choose.setAttribute("aria-pressed", String(chosen));
      choose.setAttribute("aria-label", `${chooseText} ${o.label}`);
      choose.disabled = disabled;
    });

    const label = this.getAttribute("label");
    if (label) this.group.setAttribute("aria-label", label);
    else this.group.removeAttribute("aria-label");

    this.setFormValue(value || null);
    const missing = this.hasAttribute("required") && !value;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please choose an option." : "", this.headers()[0]);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-expanding-picker": TalosExpandingPicker;
  }
}
