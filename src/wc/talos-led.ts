import { syncHiddenCaption } from "./render";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { BAND_TOKENS_CSS, bandColorVar, bandOf, num, upgradeProps, writeValue, readValue, emitBand, markBand, isSeverity, severityOf, type Severity } from "./bands";
import { setStatusA11y } from "./a11y";
import { elementBase } from "./base";

type LedState = Severity;

/** Data-state words (state.ts) the shared `state` attribute also takes: idle, no warning. */
const DATA_WORDS: ReadonlySet<string> = new Set(["live", "loading", "stale", "offline", "unknown"]);

const warned = new Set<string>();

/** Resolve a `state` attribute through the shared severity words (bands.ts
 *  severityOf); unknown values read idle (never a false green). */
export function ledState(raw: string | null): LedState {
  const key = (raw ?? "ok").trim().toLowerCase();
  if (isSeverity(key)) return severityOf(key);
  if (!DATA_WORDS.has(key) && !warned.has(key)) {
    warned.add(key);
    console.warn(
      `<talos-led> unknown state "${raw}"; showing idle. Use ok|warn|crit|idle or nominal|warning|critical.`,
    );
  }
  return "idle";
}

/**
 * <talos-led> — a single status light. The smallest instrument: one dot whose
 * COLOUR is a state and whose PULSE means "live". The honest replacement for a
 * hand-coloured `<span>` status dot — here the colour is bound, not decorative.
 *
 *   - COLOUR   the state. Two ways to drive it:
 *              • `state="ok|warn|crit|idle"` (or the band names
 *                `nominal|warning|critical`) — a direct qualitative state; an
 *                unknown state reads idle and logs one console warning, or
 *              • `value` + `warn`/`crit` — banded via the shared bandOf() helper
 *                (same threshold + `invert` semantics as gauge/meter). If both
 *                are present, `value`/thresholds win (the live reading leads).
 *              `idle` has no band — it reads muted, "nothing to report".
 *   - PULSE    `live` makes the light pulse; the pulse means the channel is
 *              actively reporting, not a decorative shimmer. Drop `live` and it
 *              holds steady — a steady light is still a valid, readable state.
 *   - HONEST   the colour (and an aria-label) carry the state in a single static
 *              frame; under prefers-reduced-motion the pulse is dropped, never
 *              the colour. A light whose meaning lived only in the pulse would be
 *              decoration wearing a function's coat.
 *
 * Attributes (all reactive):
 *   state        {"ok" | "warn" | "crit" | "idle" | "nominal" | "warning" | "critical" | "0" | "1" | "2" | "live" | "loading" | "stale" | "offline" | "unknown"}
 *                the severity word, or a data state (state.ts); with no `state`
 *                and no `value` the light reads idle, data-state unknown
 *   value        numeric reading; banded by warn/crit      (optional) (range 0..100 step 1)
 *   warn / crit  band thresholds on `value`   (range 0..100 step 1)
 *   invert       low = bad (band trips as value FALLS)     (flag)
 *   live         pulse to signal an actively-reporting channel (flag)
 *   label        accessible label / state caption          (optional)
 *   size         px diameter              (default 10) (range 4..48 step 1)
 */
export class TalosLed extends elementBase() {
  static get observedAttributes() {
    return ["value", "warn", "crit", "invert", "live", "label", "size", ...STATE_ATTRS, "static"];
  }

  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          /* band tokens, identical fallbacks to the other instruments */
          ${BAND_TOKENS_CSS}
          --_idle: var(--talos-muted-foreground, hsl(0 0% 60%));
          --_c: var(--_nominal);
          --_d: 10px;

          display: inline-block;
          line-height: 0;
          vertical-align: middle;
        }
        .dot {
          /* MUST be block/inline-block: a bare inline <span> ignores width/height
             and collapses to a 0×0 box — the dot was invisible despite a colour. */
          display: block;
          width: var(--_d);
          height: var(--_d);
          border-radius: 50%;
          background: var(--_c);
          /* glow encodes presence, not decoration: it's the state colour, sized
             to the dot, so a brighter halo never means anything the fill doesn't. */
          box-shadow: 0 0 calc(var(--_d) * 0.6) hsl(var(--_c-hsl, 0 0% 100%) / 0);
          transition: var(--talos-still, background var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease));
        }
        /* live = actively reporting: a slow steady pulse. */
        :host([live]) .dot { animation: var(--talos-still, talos-led-pulse 2.4s ease-in-out infinite); }
        @keyframes talos-led-pulse {
          0%, 100% { opacity: 1; box-shadow: 0 0 0 0 transparent; }
          50%      { opacity: 0.55; box-shadow: 0 0 calc(var(--_d) * 0.8) var(--_c); }
        }
        @media (prefers-reduced-motion: reduce) {
          /* honest fallback: hold the lit state, drop the pulse. */
          :host([live]) .dot { animation: none; opacity: 1; }
        }
        :host([live][static]) .dot { animation: none; opacity: 1; }
        /* Shape is the non-colour cue (WCAG 1.4.1): round nominal, triangle
           warning, square critical (the ▲ / ■ of the readout glyphs). */
        :host([data-band="warning"]) .dot { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
        :host([data-band="critical"]) .dot { border-radius: 0; }
      </style>
      <span class="dot" part="dot"></span>`;
  }

  /** The current reading; mirrors the `value` attribute (null = no data). */
  get value(): number | null {
    return readValue(this);
  }
  set value(v: number | null) {
    writeValue(this, v);
  }

  connectedCallback(): void {
    upgradeProps(this, ["value"]);
    this.render();
  }
  disconnectedCallback(): void { releaseState(this); }
  attributeChangedCallback(): void { this.render(); }

  private render(): void {
    // `state` doubles as the shared data state: loading/stale/offline/unknown
    // drive data-state (and read idle below); the severity words drive colour.
    // No `state` and no `value` is no data: unknown, idle, never a default green.
    const value = num(this, "value", NaN);
    const numeric = Number.isFinite(value);
    const stateAttr = this.getAttribute("state");
    const hasData = numeric || (stateAttr !== null && stateAttr.trim() !== "");
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    this.style.setProperty("--_d", `${num(this, "size", 10)}px`);

    // Resolve the state. A live numeric reading leads; else the qualitative
    // `state`; else idle (no data).
    const state: LedState = numeric
      ? bandOf(this, value)
      : hasData ? ledState(stateAttr) : "idle";

    emitBand(this, numeric && state !== "idle" ? state : null, value);
    markBand(this, state);
    this.style.setProperty("--_c", `var(${state === "idle" ? "--_idle" : bandColorVar(state)})`);

    // Accessibility: the state must survive without colour or motion. A label
    // that already names the state is not repeated ("ok", not "ok: nominal").
    const lbl = this.getAttribute("label");
    syncHiddenCaption(this.root, lbl);
    const live = this.hasAttribute("live") ? ", live" : "";
    const rawState = (this.getAttribute("state") ?? "").trim().toLowerCase();
    const named = hasData && lbl !== null && [state, rawState].includes(lbl.trim().toLowerCase());
    const word = hasData ? state : "no data";
    setStatusA11y(this, named ? { summary: `${lbl}${live}` } : { label: lbl, summary: `${word}${live}` });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-led": TalosLed;
  }
}
