import { renamedAttr } from "./attrs";
import { STATE_ATTRS, syncState, releaseState, stateNote } from "./state";
import { coord } from "./format";
import { BAND_TOKENS_CSS, num, upgradeProps, severityOf, severityColor } from "./bands";
import { elementBase } from "./base";

/** Upper bound on `slots`: each slot is several SVG nodes, rebuilt per render. */
export const MAX_SLOTS = 512;

/**
 * <talos-plane> — one orbital PLANE as the train it actually is: the N satellites
 * of a single plane spaced along their shared orbit track, each following the one
 * ahead (the "constellation train"). This is the middle magnification between the
 * whole-shell matrix and a single spacecraft — drill from a plane-column in the
 * fleet grid into the satellites that column represents, seen as a line on their
 * orbit, not an abstraction.
 *
 * The track is a gentle sinusoid (the orbit path); satellites sit along it slot
 * 0 → N-1 in flight order. The links are the honest mesh: each sat laser-links its
 * FORE and AFT in-plane neighbours (drawn along the track) and two CROSS-PLANE
 * neighbours in adjacent planes (short stubs above/below the track). The shaded
 * span is the eclipse the train is flying through; a sat inside it is in darkness.
 * Colour is health band; the picked sat is ringed; a click emits its slot. Motion
 * lives in the data the consumer pushes — re-set `.sats` each frame and the train
 * advances (PHILOSOPHY.md — selection is state, the eclipse span is real).
 *
 *   - SATS         `.sats` (imperative) — [{ band, eclipse?, selected? }] in slot
 *                  (flight) order. band 0|1|2.
 *   - ECLIPSE      `eclipse-from` / `eclipse-to` (0..1 along the track) shade the
 *                  shadow span.
 *   - SELECT       a click on a sat emits `talos:sat` { slot }.
 *   - A11Y         the svg is a focusable listbox, each sat an option; arrow keys
 *                  move aria-activedescendant, so the focused sat is announced.
 *
 * Attributes (reactive):
 *   slots         satellites in the plane, 3..MAX_SLOTS
 *                 (default 22) (range 3..64 step 1)
 *   eclipse-from  shadow span start, 0..1                 (optional) (range 0..1 step 0.01)
 *   eclipse-to    shadow span end, 0..1                   (optional) (range 0..1 step 0.01)
 *   label         short text label, part="caption"        (optional)
 *   plane-label   deprecated alias of `label` (warns once)
 */
export interface TrackSat {
  band: number | string; // 0|1|2 or a severity word (nominal|warning|critical|idle, ok|warn|crit)
  eclipse?: boolean;
  selected?: boolean;
}

export class TalosPlane extends elementBase() {
  static get observedAttributes(): string[] {
    return ["slots", "eclipse-from", "eclipse-to", "plane-label", ...STATE_ATTRS, "label"];
  }

  private root: ShadowRoot;
  private svg: SVGSVGElement;
  private _sats: TrackSat[] = [];
  /** Keyboard-focused slot (roving via arrow keys); -1 = none yet. */
  private _focus = -1;

  // viewBox geometry — a wide, short lane.
  private static readonly W = 100;
  private static readonly MX = 5;   // x margin
  private static readonly AMP = 7;  // track wave amplitude
  private static readonly MIDY = 16;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_track: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_link: var(--talos-edge-default, hsl(0 0% 100% / 0.28));
          --_shadow: hsl(var(--talos-shadow-hsl, 0 0% 0%) / 0.5);
          --_shadowEdge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
          --_fg: var(--talos-foreground, #e7e9ec);
          --_muted: var(--talos-muted-foreground, hsl(0 0% 60%));
          display: block; width: 100%;
          font-family: var(--talos-font-display, system-ui);
        }
        svg { display: block; width: 100%; height: 100%; overflow: visible; }
        .track { fill: none; stroke: var(--_track); stroke-width: 0.6; vector-effect: non-scaling-stroke; }
        .link { stroke: var(--_link); stroke-width: 1; fill: none; vector-effect: non-scaling-stroke; }
        .stub { stroke: var(--_link); stroke-width: 0.8; vector-effect: non-scaling-stroke; opacity: 0.6; }
        .shadow { fill: var(--_shadow); }
        .shadow-edge { stroke: var(--_shadowEdge); stroke-width: 0.6; stroke-dasharray: 1 1.5; }
        .sat { cursor: pointer; stroke: hsl(var(--talos-background-hsl, 0 0% 0%) / 0.5); stroke-width: 0.4; }
        .sat--sel { stroke: var(--_fg); stroke-width: 0.8; }
        .sel-ring { fill: none; stroke: var(--_fg); stroke-width: 0.6; vector-effect: non-scaling-stroke; }
        .lbl { font-size: 3px; text-transform: uppercase; letter-spacing: 0.3px; fill: var(--_muted); }
        .dir { fill: var(--_muted); }
      </style>
      <svg part="svg" viewBox="0 0 100 34" preserveAspectRatio="xMidYMid meet"></svg>`;
    this.svg = this.root.querySelector("svg")!;
  }

  set sats(v: TrackSat[]) {
    this._sats = v;
    this.render();
  }
  get sats(): TrackSat[] {
    return this._sats;
  }

  connectedCallback(): void {
    upgradeProps(this, ["sats"]);
    this.svg.setAttribute("role", "listbox");
    this.svg.setAttribute("tabindex", "0");
    this.addEventListener("keydown", this.onKeydown);
    this.render();
  }
  disconnectedCallback(): void {
    this.removeEventListener("keydown", this.onKeydown);
    releaseState(this);
  }
  attributeChangedCallback(): void { this.render(); }

  /**
   * Keyboard nav: Arrow Left/Right move a roving focus slot 0..n-1 (drawn with
   * the same selection ring); Enter/Space emit talos:sat for the focused slot.
   */
  private slots(): number {
    return Math.min(MAX_SLOTS, Math.max(3, Math.round(num(this, "slots", 22))));
  }

  private onKeydown = (e: KeyboardEvent): void => {
    const n = this.slots();
    let f = this._focus;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp": f = f < 0 ? 0 : Math.min(n - 1, f + 1); break;
      case "ArrowLeft":
      case "ArrowDown": f = f < 0 ? 0 : Math.max(0, f - 1); break;
      case "Home": f = 0; break;
      case "End": f = n - 1; break;
      case "Enter":
      case " ": {
        if (f < 0) return;
        e.preventDefault();
        this.dispatchEvent(new CustomEvent("talos:sat", { detail: { slot: f }, bubbles: true, composed: true }));
        return;
      }
      default: return;
    }
    e.preventDefault();
    this._focus = f;
    this.render();
  };

  /** Track point at fraction t ∈ [0,1] along the lane. */
  private trackPt(t: number): [number, number] {
    const { W, MX, AMP, MIDY } = TalosPlane;
    const x = MX + t * (W - 2 * MX);
    const y = MIDY + Math.sin(t * Math.PI * 2) * AMP;
    return [x, y];
  }

  private render(): void {
    // No sats is no data (unknown): the slots still draw, band colour suppressed.
    const hasData = this._sats.length > 0;
    syncState(this, this.root, { hasData, rerender: () => this.render() });
    const n = this.slots();
    const NS = "http://www.w3.org/2000/svg";
    while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);

    // Eclipse shaded span (behind everything).
    const f = num(this, "eclipse-from", NaN);
    const t = num(this, "eclipse-to", NaN);
    if (Number.isFinite(f) && Number.isFinite(t)) {
      // Draw the shadow as a filled band following the track between f and t.
      // Handle wrap (f > t) by drawing two spans.
      const spans: [number, number][] = f <= t ? [[f, t]] : [[f, 1], [0, t]];
      for (const [a, b] of spans) {
        const top: string[] = [], bot: string[] = [];
        const steps = 24;
        for (let k = 0; k <= steps; k++) {
          const tt = a + (b - a) * (k / steps);
          const [x, y] = this.trackPt(tt);
          top.push(`${coord(x, 2)},${coord(y - 6, 2)}`);
          bot.push(`${coord(x, 2)},${coord(y + 6, 2)}`);
        }
        const poly = document.createElementNS(NS, "polygon");
        poly.setAttribute("class", "shadow");
        poly.setAttribute("points", top.concat(bot.reverse()).join(" "));
        this.svg.appendChild(poly);
      }
    }

    // The orbit track itself.
    const path: string[] = [];
    const tSteps = 60;
    for (let k = 0; k <= tSteps; k++) {
      const [x, y] = this.trackPt(k / tSteps);
      path.push(`${k === 0 ? "M" : "L"}${coord(x, 2)} ${coord(y, 2)}`);
    }
    const track = document.createElementNS(NS, "path");
    track.setAttribute("class", "track");
    track.setAttribute("d", path.join(" "));
    this.svg.appendChild(track);

    const slotT = (s: number) => s / (n - 1);

    // In-plane ISL links: consecutive sats along the track.
    for (let s = 0; s < n - 1; s++) {
      const [x0, y0] = this.trackPt(slotT(s));
      const [x1, y1] = this.trackPt(slotT(s + 1));
      const link = document.createElementNS(NS, "line");
      link.setAttribute("class", "link");
      link.setAttribute("x1", coord(x0, 2)); link.setAttribute("y1", coord(y0, 2));
      link.setAttribute("x2", coord(x1, 2)); link.setAttribute("y2", coord(y1, 2));
      this.svg.appendChild(link);
    }

    // Cross-plane stubs: short verticals from each sat (to adjacent planes).
    for (let s = 0; s < n; s++) {
      const [x, y] = this.trackPt(slotT(s));
      for (const dy of [-4, 4]) {
        const stub = document.createElementNS(NS, "line");
        stub.setAttribute("class", "stub");
        stub.setAttribute("x1", coord(x, 2)); stub.setAttribute("y1", coord(y, 2));
        stub.setAttribute("x2", coord(x, 2)); stub.setAttribute("y2", coord(y + dy, 2));
        this.svg.appendChild(stub);
      }
    }

    // Satellites along the track.
    for (let s = 0; s < n; s++) {
      const sat = this._sats[s] ?? {};
      const [x, y] = this.trackPt(slotT(s));
      const selected = sat.selected || s === this._focus;
      const band = severityOf(sat.band);
      if (selected) {
        const sel = document.createElementNS(NS, "circle");
        sel.setAttribute("class", "sel-ring");
        sel.setAttribute("cx", coord(x, 2)); sel.setAttribute("cy", coord(y, 2)); sel.setAttribute("r", "2.6");
        this.svg.appendChild(sel);
      }
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("class", "sat" + (selected ? " sat--sel" : ""));
      dot.setAttribute("cx", coord(x, 2)); dot.setAttribute("cy", coord(y, 2));
      dot.setAttribute("r", selected ? "1.7" : "1.3");
      dot.setAttribute("fill", severityColor(band));
      dot.setAttribute("opacity", sat.eclipse ? "0.55" : "1");
      dot.setAttribute("id", `slot-${s}`);
      dot.setAttribute("role", "option");
      dot.setAttribute("aria-selected", s === this._focus ? "true" : "false");
      dot.setAttribute(
        "aria-label",
        `Satellite ${s + 1} of ${n}: ${sat.band == null ? "no data" : band}${sat.eclipse ? ", in eclipse" : ""}`,
      );
      dot.addEventListener("click", () =>
        this.dispatchEvent(new CustomEvent("talos:sat", { detail: { slot: s }, bubbles: true, composed: true })));
      this.svg.appendChild(dot);
    }

    // Flight-direction arrow + label at the lead.
    const [lx, ly] = this.trackPt(slotT(n - 1));
    const arrow = document.createElementNS(NS, "polygon");
    arrow.setAttribute("class", "dir");
    arrow.setAttribute("points", `${coord(lx + 2.5, 2)},${coord(ly, 2)} ${coord(lx + 0.5, 2)},${coord(ly - 1.3, 2)} ${coord(lx + 0.5, 2)},${coord(ly + 1.3, 2)}`);
    this.svg.appendChild(arrow);

    const label = renamedAttr(this, "label", "plane-label");
    if (label) {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("class", "lbl");
      t.setAttribute("part", "caption");
      t.setAttribute("aria-hidden", "true"); // the listbox label carries it
      t.setAttribute("x", "5"); t.setAttribute("y", "4");
      t.textContent = `${label} · ${n} SATS · ORBIT TRACK`;
      this.svg.appendChild(t);
    }

    this.svg.setAttribute("aria-label", `Orbital plane ${label ?? ""}: ${n} satellites in flight order with inter-satellite links${hasData ? "" : ", no data"}${stateNote(this)}`);
    if (this._focus >= 0 && this._focus < n) this.svg.setAttribute("aria-activedescendant", `slot-${this._focus}`);
    else this.svg.removeAttribute("aria-activedescendant");
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-plane": TalosPlane;
  }
}
