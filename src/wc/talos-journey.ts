/**
 * <talos-journey> — a shipment's journey: its stages in order with the time
 * each was reached (or is planned), where it is now, and how far along the
 * current leg it has come. The stepper vocabulary of `.talos-steps` (done,
 * current, pending; a held stage in its band) with timestamps and a position
 * marker, horizontal or as a vertical timeline.
 *
 *   <talos-journey current="2" progress="0.6" label="Parcel 7731" locale="en-GB"></talos-journey>
 *   journey.stages = [
 *     { label: "Picked up", at: "2026-12-14T09:12:00Z", place: "Rotterdam" },
 *     { label: "Sorted", at: "2026-12-14T21:40:00Z", place: "Utrecht hub" },
 *     { label: "Out for delivery", at: "2026-12-16T07:05:00Z", severity: "warning", note: "Delayed 2 h" },
 *     { label: "Delivered", at: "2026-12-16T15:00:00Z" },   // planned: the ETA
 *   ];
 *
 * Stages before `current` are done, `current` is where the shipment is, later
 * ones are pending and their `at` reads as planned. `progress` (0..1) places
 * the marker along the leg from the current stage to the next. A stage's
 * `severity` (warning | critical, or ok/warn/crit, 0-2) colours it in its band
 * with the ▲ / ■ cue; the current stage's band is the element's band
 * (`data-band`, `talos:band`). A missing time reads —.
 *
 * Attributes:
 *   current       index of the stage reached, 0-based (default the last stage with a past `at`, else 0)
 *   progress      0..1 along the current leg (range 0..1 step 0.05)
 *   orientation   {"horizontal" | "vertical"} stage direction     (default horizontal)
 *   label         caption and accessible name
 *   locale        date and time formatting
 *   time-zone     IANA zone the times are shown in              (default the viewer's)
 *   static        no pulse on the current stage (also under reduced motion) (flag)
 *
 * state, updated-at and stale-after carry the data state of the tracking (state.ts).
 *
 * Property: .stages — [{ label, at?, place?, note?, severity? }].
 * Events:   talos:band { from, to, value } when the current stage's band changes (value = current index).
 * Parts:    caption, list, stage, node, label, time, place, note, leg, marker.
 */
import { BAND_TOKENS_CSS, bandCue, bandColorVar, emitBand, num, severityOf, upgradeProps, type Band } from "./bands";
import { elementBase } from "./base";
import { NO_DATA, coord, localeOf } from "./format";
import { STATE_ATTRS, parseTime, releaseState, stateNote, syncState } from "./state";
import { clamp } from "../util";

export interface JourneyStage {
  label: string;
  /** When the stage was (or will be) reached: ISO 8601, epoch ms or a Date. */
  at?: string | number | Date | null;
  place?: string;
  note?: string;
  severity?: string | number;
}

/** Most stages drawn. */
export const MAX_STAGES = 64;

export class TalosJourney extends elementBase() {
  static get observedAttributes() {
    return ["current", "progress", "orientation", "label", "locale", "time-zone", "static", ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private list: HTMLElement;
  private caption: HTMLElement;
  private _stages: JourneyStage[] = [];

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_node: 1.75rem;
          --_lit: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.85);
          --_dim: var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          display: block;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-text-primary, #e7e9ec);
        }
        :host([hidden]) { display: none; }
        .caption {
          margin-bottom: 0.75rem;
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        ol { display: flex; margin: 0; padding: 0; list-style: none; }
        li { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; gap: 0.35rem; text-align: center; min-width: 0; }
        .node {
          position: relative;
          z-index: 1;
          box-sizing: border-box;
          display: grid;
          place-items: center;
          width: var(--_node);
          height: var(--_node);
          border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.36));
          background: var(--talos-surface-1, hsl(0 0% 7%));
          font-size: calc(0.65rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
        }
        li[data-done] .node { background: var(--talos-foreground, #fff); border-color: var(--talos-foreground, #fff); color: var(--talos-background, #000); }
        li[aria-current="step"] .node { border-color: var(--_c, var(--talos-accent, #fff)); box-shadow: 0 0 0 1px var(--_c, var(--talos-accent, #fff)); color: var(--talos-text-primary, #e7e9ec); }
        li[aria-current="step"] .node::after {
          content: "";
          position: absolute;
          inset: -1px;
          border: 1px solid var(--_c, var(--talos-accent, #fff));
          animation: var(--talos-still, talos-journey-pulse 1.8s ease-out infinite);
        }
        :host([static]) li .node::after { animation: none; display: none; }
        @media (prefers-reduced-motion: reduce) { li .node::after { animation: none; display: none; } }
        @keyframes talos-journey-pulse { from { transform: scale(1); opacity: 0.8; } to { transform: scale(1.6); opacity: 0; } }
        li[data-band] .node { border-color: var(--_c); color: var(--_c); }
        li[data-band][data-done] .node { background: var(--_c); color: var(--talos-background, #000); }
        .label { font-size: calc(0.68rem * var(--talos-type-scale, 1)); letter-spacing: var(--talos-tracking-hud-tight, 0.08em); text-transform: uppercase; color: var(--talos-text-secondary, hsl(0 0% 62%)); max-width: calc(100% - 0.75rem); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        li[data-done] .label, li[aria-current="step"] .label { color: var(--talos-text-primary, #e7e9ec); }
        li[data-band] .label { color: var(--_c); }
        .time { font-size: calc(0.68rem * var(--talos-type-scale, 1)); font-variant-numeric: tabular-nums; color: var(--talos-text-primary, #e7e9ec); white-space: nowrap; }
        li[data-pending] .time { color: var(--talos-text-tertiary, hsl(0 0% 52%)); font-style: italic; }
        .place, .note { font-size: calc(0.6rem * var(--talos-type-scale, 1)); color: var(--talos-text-tertiary, hsl(0 0% 52%)); max-width: calc(100% - 0.75rem); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .note { color: var(--_c, var(--talos-text-tertiary, hsl(0 0% 52%))); }
        .place:empty, .note:empty { display: none; }
        .leg { position: absolute; top: calc(var(--_node) / 2); left: 50%; width: 100%; height: 1px; background: var(--_dim); }
        .leg::before { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--_fill, 0%); background: var(--_lit); }
        li[data-done] .leg { --_fill: 100%; }
        .marker {
          position: absolute;
          top: -4px;
          left: var(--_fill, 0%);
          width: 9px;
          height: 9px;
          transform: translateX(-50%) rotate(45deg);
          background: var(--_c, var(--talos-foreground, #fff));
        }
        :host([orientation="vertical"]) ol { flex-direction: column; }
        :host([orientation="vertical"]) li { flex-direction: row; align-items: flex-start; gap: 0.75rem; text-align: left; padding-bottom: 1.25rem; }
        :host([orientation="vertical"]) li:last-child { padding-bottom: 0; }
        :host([orientation="vertical"]) .text { display: grid; gap: 0.15rem; padding-top: 0.3rem; min-width: 0; }
        :host([orientation="vertical"]) .label, :host([orientation="vertical"]) .place, :host([orientation="vertical"]) .note { max-width: none; white-space: normal; }
        :host([orientation="vertical"]) .leg { top: var(--_node); left: calc(var(--_node) / 2); width: 1px; height: calc(100% - var(--_node)); }
        :host([orientation="vertical"]) .leg::before { inset: 0 0 auto 0; width: auto; height: var(--_fill, 0%); }
        :host([orientation="vertical"]) .marker { top: var(--_fill, 0%); left: 0; transform: translate(-50%, -50%) rotate(45deg); }
        .text { display: contents; }
        .empty { color: var(--talos-text-tertiary, hsl(0 0% 52%)); }
        @media (forced-colors: active) {
          .node { border-color: CanvasText; }
          li[data-done] .node { background: CanvasText; color: Canvas; forced-color-adjust: none; }
          li[aria-current="step"] .node { border-color: Highlight; box-shadow: 0 0 0 1px Highlight; }
          .leg { background: GrayText; }
          .leg::before, .marker { background: Highlight; forced-color-adjust: none; }
        }
      </style>
      <div class="caption" part="caption"></div>
      <ol part="list"></ol>`;
    this.list = this.root.querySelector("ol")!;
    this.caption = this.root.querySelector(".caption")!;
  }

  connectedCallback(): void {
    upgradeProps(this, ["stages"]);
    this.render();
  }

  disconnectedCallback(): void {
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get stages(): JourneyStage[] {
    return this._stages.map((s) => ({ ...s }));
  }
  set stages(v: JourneyStage[]) {
    this._stages = Array.isArray(v) ? v.filter((s) => s && typeof s.label === "string").slice(0, MAX_STAGES) : [];
    if (this.isConnected) this.render();
  }

  /** The stage reached: `current`, else the last stage whose time has passed, else the first. */
  get current(): number {
    const n = this._stages.length;
    if (!n) return 0;
    if (this.hasAttribute("current")) return clamp(Math.trunc(num(this, "current", 0)), 0, n - 1);
    const now = Date.now();
    let last = 0;
    this._stages.forEach((s, i) => {
      const t = timeOf(s.at);
      if (t !== null && t <= now) last = i;
    });
    return last;
  }

  private when(t: number | null): string {
    if (t === null) return NO_DATA;
    const timeZone = this.getAttribute("time-zone") || undefined;
    try {
      return new Intl.DateTimeFormat(localeOf(this), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone }).format(t);
    } catch {
      return new Intl.DateTimeFormat(localeOf(this), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(t);
    }
  }

  private render(): void {
    const stages = this._stages;
    const n = stages.length;
    syncState(this, this.root, { hasData: n > 0, rerender: () => this.render() });
    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    const cur = this.current;
    const progress = clamp(num(this, "progress", 0), 0, 1);

    if (!n) {
      this.list.innerHTML = `<li class="empty">${NO_DATA}</li>`;
      emitBand(this, null, NaN);
      this.setAttribute("role", "group");
      this.setAttribute("aria-label", `${label ? `${label}: ` : ""}no stages${stateNote(this)}`);
      return;
    }

    const items = stages.map((s, i) => {
      const li = document.createElement("li");
      li.setAttribute("part", "stage");
      const done = i < cur;
      const pending = i > cur;
      if (done) li.setAttribute("data-done", "");
      if (pending) li.setAttribute("data-pending", "");
      if (i === cur) li.setAttribute("aria-current", "step");
      const sev = s.severity === undefined ? "idle" : severityOf(s.severity);
      const band: Band | null = sev === "warning" || sev === "critical" ? sev : null;
      if (band) {
        li.setAttribute("data-band", band);
        li.style.setProperty("--_c", `var(${bandColorVar(band)})`);
      }
      const t = timeOf(s.at);
      const node = Object.assign(document.createElement("span"), { className: "node", textContent: done ? "✓" : String(i + 1) });
      node.setAttribute("part", "node");
      node.setAttribute("aria-hidden", "true");
      const text = Object.assign(document.createElement("span"), { className: "text" });
      const lbl = Object.assign(document.createElement("span"), { className: "label", textContent: `${bandCue(band)}${s.label}` });
      lbl.setAttribute("part", "label");
      const time = Object.assign(document.createElement("time"), { className: "time", textContent: this.when(t) });
      time.setAttribute("part", "time");
      if (t !== null) time.dateTime = new Date(t).toISOString();
      const place = Object.assign(document.createElement("span"), { className: "place", textContent: s.place ?? "" });
      place.setAttribute("part", "place");
      const note = Object.assign(document.createElement("span"), { className: "note", textContent: s.note ?? "" });
      note.setAttribute("part", "note");
      text.append(lbl, time, place, note);
      li.append(node, text);
      if (i < n - 1) {
        const leg = document.createElement("span");
        leg.className = "leg";
        leg.setAttribute("part", "leg");
        leg.setAttribute("aria-hidden", "true");
        if (i === cur) {
          leg.style.setProperty("--_fill", `${coord(progress * 100)}%`);
          const marker = document.createElement("span");
          marker.className = "marker";
          marker.setAttribute("part", "marker");
          leg.append(marker);
        }
        li.append(leg);
      }
      const status = done ? "done" : i === cur ? "current" : "planned";
      li.setAttribute(
        "aria-label",
        [`${s.label}`, status, t === null ? "time unknown" : this.when(t), s.place, s.note, band].filter(Boolean).join(", "),
      );
      return li;
    });
    this.list.replaceChildren(...items);

    const now = stages[cur];
    const sev = now.severity === undefined ? "idle" : severityOf(now.severity);
    const band: Band = sev === "warning" || sev === "critical" ? sev : "nominal";
    emitBand(this, band, cur);
    const next = stages[cur + 1];
    const summary = `stage ${cur + 1} of ${n}, ${now.label}${band !== "nominal" ? `, ${band}` : ""}` +
      (next ? `, ${Math.round(progress * 100)}% of the way to ${next.label}` : "") +
      (stages.at(-1) && cur < n - 1 ? `, ${stages.at(-1)!.label} ${this.when(timeOf(stages.at(-1)!.at))}` : "");
    this.list.setAttribute("aria-label", label ?? "Journey");
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", `${label ? `${label}: ` : ""}${summary}${stateNote(this)}`);
  }
}

/** A stage time as epoch ms; null when missing or unreadable. */
function timeOf(at: JourneyStage["at"]): number | null {
  if (at instanceof Date) return Number.isFinite(at.getTime()) ? at.getTime() : null;
  if (at === null || at === undefined || at === "") return null;
  return parseTime(String(at));
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-journey": TalosJourney;
  }
}
