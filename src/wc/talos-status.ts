import { STATE_ATTRS, syncState, releaseState } from "./state";
import { setStatusA11y } from "./a11y";
import { BAND_TOKENS_CSS, bandColorVar, type Band, severityOf } from "./bands";
import { elementBase } from "./base";

/**
 * <talos-status> — the system-mood rollup. The aggregate of many channels shown
 * as ONE posture: nominal / degraded / alarmed. This is principle 5 made
 * concrete (PHILOSOPHY.md — "the system has a state, and it shows"): individual
 * instruments each report their own channel, but nothing else rolls them up into
 * the single answer an operator reads first — "is the system OK right now?".
 *
 * It does real semantic work — a WORST-OF aggregation — so it passes the law's
 * test (renders meaning, not decoration). The colour and label are bound to the
 * worst active channel; the per-band counts make the rollup auditable (you can
 * see WHY it is degraded, not just that it is).
 *
 *   - ROLLUP   `channels` is a comma-separated list of channel states, each one
 *              of ok | nominal | warn | warning | crit | critical | idle. The
 *              band shown is the worst present (critical > warning > nominal);
 *              idle channels are "nothing to report" and never raise the mood.
 *              With no reporting channel the posture is NO DATA
 *              (`data-state="unknown"`, no `data-band`), never a false NOMINAL.
 *   - SCAN     `scan` adds a sweep whose presence means "actively monitoring"
 *              and whose speed rises with severity — motion is telemetry, not a
 *              flourish. A degraded system scans faster; an alarmed one fastest.
 *   - HONEST   the posture word, the colour, and the counts all carry the state
 *              in a single static frame; under prefers-reduced-motion the scan is
 *              dropped, never the colour or the label.
 *
 * Attributes (all reactive):
 *   channels   comma-separated channel states                 (required for a rollup)
 *   label      system name shown before the posture           (default SYSTEM)
 *   scan       sweep while monitoring; speed scales w/ severity (flag)
 */

const POSTURE: Record<Band, { word: string }> = {
  nominal: { word: "NOMINAL" },
  warning: { word: "DEGRADED" },
  critical: { word: "ALARMED" },
};

/** Normalise a loose channel token to a Band, or null for idle/unknown. */
function tokenToBand(raw: string): Band | null {
  const s = severityOf(raw);
  return s === "idle" ? null : s; // idle / blank / unknown — nothing to report
}

export class TalosStatus extends elementBase() {
  static get observedAttributes(): string[] {
    return ["channels", "label", "scan", ...STATE_ATTRS, "static"];
  }

  private root: ShadowRoot;
  private wordEl!: HTMLElement;
  private countsEl!: HTMLElement;
  private labelEl!: HTMLElement;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_c: var(--_nominal);
          display: block;
        }
        .bar {
          position: relative;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.5rem 0.85rem;
          overflow: hidden;
          font-family: var(--talos-font-display, system-ui, sans-serif);
          /* A hairline left rule in the worst-channel colour: the mood is
             readable at the very edge of the strip, before any text. */
          border: 1px solid var(--talos-hud-edge, hsl(0 0% 100% / 0.18));
          border-left: 3px solid var(--_c);
          background: var(--talos-hud-fill, hsl(0 0% 5%));
        }
        /* The scan sweep — a thin band of the mood colour travelling across the
           strip. Its presence = monitoring; its speed = severity (set via
           --_scan-dur in render()). Bound to state, not decoration. */
        .bar::after {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: linear-gradient(
            90deg,
            transparent 0%,
            color-mix(in srgb, var(--_c) 10%, transparent) 50%,
            transparent 100%
          );
          transform: translateX(-100%);
          opacity: 0;
        }
        :host([scan]) .bar::after {
          opacity: 1;
          animation: var(--talos-still, talos-status-scan var(--_scan-dur, 3s) linear infinite);
        }
        @keyframes talos-status-scan {
          to { transform: translateX(100%); }
        }
        @media (prefers-reduced-motion: reduce) {
          /* honest fallback: drop the sweep, keep colour + word + counts. */
          :host([scan]) .bar::after { animation: none; opacity: 0; }
        }
        :host([scan][static]) .bar::after { animation: none; opacity: 0; }
        .label {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          text-transform: uppercase;
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          white-space: nowrap;
        }
        .word {
          font-size: calc(0.85rem * var(--talos-type-scale, 1));
          font-weight: 600;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          text-transform: uppercase;
          color: var(--_c);
          white-space: nowrap;
        }
        .counts {
          margin-left: auto;
          display: inline-flex;
          gap: 0.6rem;
          font-size: calc(0.6rem * var(--talos-type-scale, 1));
          letter-spacing: 0.06em;
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
          white-space: nowrap;
        }
        .counts b { color: var(--talos-foreground, #e7e9ec); font-weight: 500; }
      </style>
      <div class="bar" part="bar">
        <span class="label" part="caption label"></span>
        <span class="word" part="word"></span>
        <span class="counts" part="counts"></span>
      </div>`;
    this.labelEl = this.root.querySelector(".label")!;
    this.wordEl = this.root.querySelector(".word")!;
    this.countsEl = this.root.querySelector(".counts")!;
  }

  connectedCallback(): void {
    this.render();
  }
  disconnectedCallback(): void {
    releaseState(this);
  }
  attributeChangedCallback(): void {
    this.render();
  }

  private render(): void {
    // Tally the channels into bands.
    const tokens = (this.getAttribute("channels") ?? "")
      .split(",")
      .map(tokenToBand);
    let nNominal = 0;
    let nWarn = 0;
    let nCrit = 0;
    for (const b of tokens) {
      if (b === "critical") nCrit++;
      else if (b === "warning") nWarn++;
      else if (b === "nominal") nNominal++;
    }

    // Worst-of rollup: critical > warning > nominal. No reporting channel
    // (none listed, or only idle ones) is NO DATA, never a false NOMINAL.
    const empty = nCrit + nWarn + nNominal === 0;
    const band: Band = nCrit > 0 ? "critical" : nWarn > 0 ? "warning" : "nominal";
    const word = empty ? "NO DATA" : POSTURE[band].word;
    syncState(this, this.root, { hasData: !empty, rerender: () => this.render() });
    if (empty) this.removeAttribute("data-band");
    else this.setAttribute("data-band", band);

    // Colour + scan severity bound to the band; the scan tint derives from --_c.
    this.style.setProperty(
      "--_c",
      empty ? "var(--talos-muted-foreground, hsl(0 0% 60%))" : `var(${bandColorVar(band)})`,
    );
    // Severity → scan speed: nominal slow, alarmed fast. Motion is telemetry.
    const dur = band === "critical" ? "1.2s" : band === "warning" ? "2.1s" : "3.4s";
    this.style.setProperty("--_scan-dur", dur);

    this.labelEl.textContent = this.getAttribute("label") ?? "SYSTEM";
    this.wordEl.textContent = word;

    // Auditable counts: show only the bands that are present, worst first.
    const parts: Array<{ count: string; label: string }> = [];
    if (nCrit > 0) parts.push({ count: String(nCrit), label: "crit" });
    if (nWarn > 0) parts.push({ count: String(nWarn), label: "warn" });
    if (nNominal > 0) parts.push({ count: String(nNominal), label: "ok" });
    this.countsEl.replaceChildren();
    parts.forEach((part, i) => {
      if (i > 0) this.countsEl.append(document.createTextNode(" · "));
      const strong = document.createElement("b");
      strong.textContent = part.count;
      this.countsEl.append(strong, document.createTextNode(` ${part.label}`));
    });

    // Honesty: the posture survives without colour or motion.
    setStatusA11y(this, {
      label: this.getAttribute("label") ?? "System",
      summary: empty
        ? "NO DATA — no channels reporting"
        : `${word} — ${nCrit} critical, ${nWarn} warning, ${nNominal} nominal`,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-status": TalosStatus;
  }
}
