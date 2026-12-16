/**
 * <talos-password-field> — a password input with a reveal toggle, a Caps Lock
 * hint and an optional strength meter. The input stays a light-DOM native
 * `<input type="password">` (styled by `.talos-input`), so password managers,
 * autofill and the form see a plain field: the element adds controls around
 * it and holds no value of its own. Without a child input it creates one,
 * copying `name`, `autocomplete`, `required`, `minlength` and `placeholder`.
 *
 *   <talos-password-field strength>
 *     <input class="talos-input" type="password" name="password" autocomplete="new-password">
 *   </talos-password-field>
 *
 * The reveal button (`part="reveal"`, `aria-pressed`) switches the input
 * between password and text and keeps focus and the caret in the input; a
 * form submit hides it again, so the browser never stores the text as plain.
 * The Caps Lock hint (`part="caps"`, a polite status) shows while the input
 * has focus and Caps Lock is on.
 *
 * Attributes:
 *   strength      show the strength meter under the input (flag)
 *   show-label    reveal button name while hidden   (default "Show password")
 *   hide-label    reveal button name while shown    (default "Hide password")
 *   caps-label    Caps Lock hint text               (default "Caps Lock is on")
 *   strength-labels  comma list of five words for scores 0-4
 *                 (default "Very weak,Weak,Fair,Good,Strong")
 *   name / autocomplete / required / minlength / placeholder  copied onto a
 *                 created input; ignored when the input is given
 *
 * Property: el.input: the native input; el.revealed: boolean (get/set);
 *           el.score: 0-4, the strength of the current text, -1 while empty.
 * Events:   the native input's own input / change; talos:change — detail =
 *           { revealed } — when the reveal button is pressed.
 */
import { bandColorVar, BAND_TOKENS_CSS, upgradeProps, type Band } from "./bands";
import { elementBase } from "./base";

/** Passwords shorter than this score 0 whatever they contain. */
const MIN_LENGTH = 8;
const DEFAULT_STRENGTH = "Very weak,Weak,Fair,Good,Strong";
const EYE = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>`;

const STYLE = /* css */ `
  :host {
    ${BAND_TOKENS_CSS}
    --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.55));
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    display: block;
    position: relative;
  }
  :host([hidden]) { display: none; }
  .wrap { position: relative; display: block; }
  .reveal {
    appearance: none;
    position: absolute;
    top: 1px;
    bottom: 1px;
    right: calc(var(--talos-chamfer-btn, 8px) / 2);
    min-width: 2.25rem;
    padding: 0 0.6rem;
    border: 0;
    background: transparent;
    color: var(--_muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
  }
  .reveal:hover { color: var(--_fg); }
  /* Both glyphs stay in the tree; data-shown picks one. */
  .reveal svg + svg, .reveal[data-shown] svg:first-child { display: none; }
  .reveal[data-shown] svg + svg { display: block; }
  .reveal:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: -4px; }
  .reveal:disabled { opacity: 0.4; cursor: not-allowed; }
  .caps {
    margin-top: 0.35rem;
    color: var(--_warning);
    font-size: var(--talos-text-xs, 0.75rem);
  }
  .caps::before { content: "▲ "; }
  .caps[hidden], .strength[hidden] { display: none; }
  .strength {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-top: 0.5rem;
  }
  .bars { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; flex: 1; }
  .bar { height: 3px; background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.12); }
  .bar[data-on] { background: var(--_band, var(--_nominal)); }
  .word {
    min-width: 5.5em;
    text-align: end;
    color: var(--_muted);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.62rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud, 0.12em);
    text-transform: uppercase;
  }
  @media (forced-colors: active) {
    .reveal { color: ButtonText; }
    .reveal:focus-visible { outline: 2px solid Highlight; }
    .bar { forced-color-adjust: none; background: Canvas; outline: 1px solid CanvasText; }
    .bar[data-on] { background: CanvasText; }
    .caps { color: CanvasText; }
  }
`;

/**
 * A 0-4 strength for `text`: 0 under 8 characters, then one point each for
 * 12+ characters, 16+ characters, and three or more character classes (lower,
 * upper, digit, other), minus one for a run of 3+ repeated characters or a
 * 4-character sequence (abcd, 1234). A guide for the person typing, not a
 * policy: the server decides what it accepts.
 */
export function passwordScore(text: string): number {
  if (!text) return -1;
  if ([...text].length < MIN_LENGTH) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((re) => re.test(text)).length;
  let score = 1 + (text.length >= 12 ? 1 : 0) + (text.length >= 16 ? 1 : 0) + (classes >= 3 ? 1 : 0);
  if (/(.)\1\1/.test(text) || hasSequence(text.toLowerCase())) score -= 1;
  return Math.max(0, Math.min(4, score));
}

function hasSequence(s: string): boolean {
  for (let i = 0; i + 3 < s.length; i++) {
    const c = [0, 1, 2, 3].map((k) => s.charCodeAt(i + k));
    if (c[1] - c[0] === 1 && c[2] - c[1] === 1 && c[3] - c[2] === 1) return true;
  }
  return false;
}

const bandOfScore = (score: number): Band => (score <= 1 ? "critical" : score === 2 ? "warning" : "nominal");

export class TalosPasswordField extends elementBase() {
  static get observedAttributes() {
    return ["strength", "show-label", "hide-label", "caps-label", "strength-labels"];
  }

  private root: ShadowRoot;
  private reveal: HTMLButtonElement;
  private caps: HTMLElement;
  private meter: HTMLElement;
  private word: HTMLElement;
  private bars: HTMLElement[];
  private field: HTMLInputElement | null = null;
  private form: HTMLFormElement | null = null;
  private shown = false;
  /** The input's selection when the reveal button was pressed. */
  private caret: [number | null, number | null] | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${STYLE}</style>
      <div class="wrap"><slot></slot><button class="reveal" part="reveal" type="button" aria-pressed="false">${EYE}${EYE_OFF}</button></div>
      <div class="caps" part="caps" role="status" hidden></div>
      <div class="strength" part="strength" hidden>
        <div class="bars" role="meter" aria-valuemin="0" aria-valuemax="4">${'<span class="bar" part="bar"></span>'.repeat(4)}</div>
        <span class="word" part="word" aria-live="polite"></span>
      </div>`;
    this.reveal = this.root.querySelector(".reveal")!;
    this.caps = this.root.querySelector(".caps")!;
    this.meter = this.root.querySelector(".strength")!;
    this.word = this.root.querySelector(".word")!;
    this.bars = [...this.root.querySelectorAll<HTMLElement>(".bar")];
    // Keep focus (and the caret) in the input when the button is pressed.
    this.reveal.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.caret = this.field ? [this.field.selectionStart, this.field.selectionEnd] : null;
    });
    this.reveal.addEventListener("click", () => {
      const f = this.field;
      if (!f || f.disabled) return;
      const caret = this.caret ?? [f.selectionStart, f.selectionEnd];
      this.caret = null;
      this.revealed = !this.shown;
      if (document.activeElement === f) {
        f.focus();
        const [start, end] = caret;
        if (start !== null && end !== null) {
          // Chromium resets the caret after a type switch made in a click:
          // put it back now and again after the frame.
          f.setSelectionRange(start, end);
          requestAnimationFrame(() => f.setSelectionRange(start, end));
        }
      }
      this.dispatchEvent(new CustomEvent("talos:change", { detail: { revealed: this.shown }, bubbles: true, composed: true }));
    });
    this.root.querySelector("slot")!.addEventListener("slotchange", () => this.adopt());
  }

  connectedCallback(): void {
    upgradeProps(this, ["revealed"]);
    this.adopt();
    // Connect runs before the parser has added the children: a missing input is
    // created only once they are in (after DOMContentLoaded, or a microtask for
    // a script-built tree), so a given input is never preceded by a created one.
    if (!this.field) {
      const create = () => {
        if (this.isConnected && !this.querySelector("input")) this.append(this.createInput());
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", create, { once: true });
      else queueMicrotask(create);
    }
  }

  disconnectedCallback(): void {
    this.form?.removeEventListener("submit", this.onSubmit, true);
    this.form = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get input(): HTMLInputElement | null { return this.field; }

  get revealed(): boolean { return this.shown; }
  set revealed(v: boolean) {
    this.shown = Boolean(v);
    const f = this.field;
    if (f) {
      // A type switch resets the selection: carry the caret across it.
      const [start, end] = [f.selectionStart, f.selectionEnd];
      f.type = this.shown ? "text" : "password";
      if (start !== null && end !== null) f.setSelectionRange(start, end);
    }
    this.render();
  }

  get score(): number { return passwordScore(this.field?.value ?? ""); }

  private createInput(): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "password";
    input.className = "talos-input";
    for (const a of ["name", "autocomplete", "required", "minlength", "placeholder"]) {
      const v = this.getAttribute(a);
      if (v !== null) input.setAttribute(a, v);
    }
    if (!input.hasAttribute("autocomplete")) input.autocomplete = "current-password";
    return input;
  }

  /** Bind to the first child input (again after the children change). */
  private adopt(): void {
    const input = this.querySelector("input");
    if (input !== this.field) {
      this.field?.removeEventListener("input", this.onInput);
      this.field?.removeEventListener("keydown", this.onKey);
      this.field?.removeEventListener("keyup", this.onKey);
      this.field?.removeEventListener("blur", this.onBlur);
      this.field = input;
      input?.addEventListener("input", this.onInput);
      input?.addEventListener("keydown", this.onKey);
      input?.addEventListener("keyup", this.onKey);
      input?.addEventListener("blur", this.onBlur);
      if (input) this.shown = input.type === "text";
    }
    const form = this.field?.form ?? null;
    if (form !== this.form) {
      this.form?.removeEventListener("submit", this.onSubmit, true);
      this.form = form;
      form?.addEventListener("submit", this.onSubmit, true);
    }
    this.render();
  }

  private onInput = (): void => this.renderStrength();

  private onKey = (e: KeyboardEvent): void => {
    if (typeof e.getModifierState !== "function") return;
    this.caps.hidden = !e.getModifierState("CapsLock");
  };

  private onBlur = (): void => {
    this.caps.hidden = true;
  };

  private onSubmit = (): void => {
    if (this.shown) this.revealed = false;
  };

  private render(): void {
    const field = this.field;
    this.reveal.hidden = !field;
    this.reveal.disabled = Boolean(field?.disabled);
    this.reveal.setAttribute("aria-pressed", String(this.shown));
    this.reveal.setAttribute("aria-label", this.shown ? this.getAttribute("hide-label") ?? "Hide password" : this.getAttribute("show-label") ?? "Show password");
    this.reveal.toggleAttribute("data-shown", this.shown);
    this.caps.textContent = this.getAttribute("caps-label") ?? "Caps Lock is on";
    this.renderStrength();
  }

  private renderStrength(): void {
    const on = this.hasAttribute("strength");
    const score = this.score;
    this.meter.hidden = !on || score < 0;
    if (this.meter.hidden) {
      this.removeAttribute("data-strength");
      return;
    }
    const words = (this.getAttribute("strength-labels") ?? DEFAULT_STRENGTH).split(",").map((w) => w.trim());
    const word = words[score] ?? DEFAULT_STRENGTH.split(",")[score];
    const band = bandOfScore(score);
    this.meter.style.setProperty("--_band", `var(${bandColorVar(band)})`);
    this.bars.forEach((b, i) => b.toggleAttribute("data-on", i < Math.max(1, score)));
    const meter = this.meter.querySelector(".bars")!;
    meter.setAttribute("aria-valuenow", String(score));
    meter.setAttribute("aria-valuetext", word);
    meter.setAttribute("aria-label", "Password strength");
    this.word.textContent = word;
    this.setAttribute("data-strength", String(score));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-password-field": TalosPasswordField;
  }
}
