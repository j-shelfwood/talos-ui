/**
 * <talos-flow> — an edge/connection that shows THROUGHPUT as motion. A dashed
 * stroke travels along the path; its speed is bound to `rate`, so the animation
 * is the flow, not a decorative shimmer (PHILOSOPHY.md principle 3). Zero rate =
 * no motion = nothing flowing. This is the link primitive for pipeline diagrams.
 *
 *   - SPEED   dash travel velocity ∝ rate (capped, so a huge rate stays legible).
 *   - COLOUR  band (nominal/warn/crit) on the rate — colour IS the state;
 *             warning and critical also show ▲ / ■ above the path's midpoint.
 *   - DIRECTION  reverse="" flips travel; the visual direction is the data
 *                direction.
 *
 * Honest motion: under prefers-reduced-motion the dashes DON'T travel — instead
 * we render static directional chevrons + expose the rate via aria, so the
 * information (there is flow, this fast, this direction, this health) survives
 * without animation. Motion that, when removed, leaves you unable to tell
 * whether anything is flowing would be decoration; this isn't.
 *
 * Attributes:
 *   rate           throughput; 0 = idle (no motion)        (default 0) (range 0..max step 1)
 *   max            rate at which speed saturates
 *                  (default 100) (range 1..1000 step 1)
 *   warn / crit    band thresholds on rate     (range 0..max step 1)
 *   invert         low = bad (band trips as rate FALLS)    (flag)
 *   x1 y1 x2 y2    endpoints in viewBox units              (default a horizontal line)
 *   curve          bow height for a curved path, px        (default 0 = straight) (range -100..100 step 5)
 *   reverse        reverse travel direction                (flag)
 *   width height   viewBox px            (default 200 / 40) (range 20..800 step 10)
 *   label          accessible name
 *
 * Banding uses the shared bandOf() helper (bands.ts) — identical threshold +
 * invert semantics to gauge/meter/trend; a starved link (low throughput as a
 * symptom) reads red via `invert`.
 */
import { syncHiddenCaption } from "./render";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, num, type Band, motionOff, emitBand } from "./bands";
import { setImageA11y } from "./a11y";
import { FrameLoop, watchVisibility } from "./loop";
import { elementBase } from "./base";

export class TalosFlow extends elementBase() {
  static get observedAttributes() {
    return ["rate", "max", "warn", "crit", "invert", "x1", "y1", "x2", "y2", "curve", "reverse", "width", "height", ...FORMAT_ATTRS, ...STATE_ATTRS, "static", "label"];
  }

  private root: ShadowRoot;
  private base!: SVGPathElement;
  private dash!: SVGPathElement;
  private chevrons!: SVGGElement;
  private cue!: HTMLElement;

  private offset = 0;
  private last = 0;
  private visible = true;
  private unwatch?: () => void;
  /** Dash travel. Runs only while something flows (rate > 0), motion is
   *  allowed and the element is on screen; render() restarts it on change. */
  private travel = new FrameLoop((now) => this.tick(now));

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_idle: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_c: var(--_nominal);

          display: inline-block;
          position: relative;
          line-height: 0;
        }
        svg { display: block; overflow: visible; }
        .base {
          fill: none;
          stroke: var(--_idle);
          stroke-width: 1;
          vector-effect: non-scaling-stroke;
        }
        .dash {
          fill: none;
          stroke: var(--_c);
          stroke-width: 2;
          stroke-linecap: round;
          stroke-dasharray: 6 10;
          vector-effect: non-scaling-stroke;
          /* colour snaps to band (state must not lag); speed conveys rate */
        }
        /* The group is hidden until the reduced-motion fallback shows it; the
           polylines inside carry their own class so this rule never hides them. */
        .chevrons { display: none; }
        .chevron { fill: none; stroke: var(--_c); stroke-width: 1.5; }
        ${BAND_CUE_CSS}
        .cue {
          position: absolute;
          transform: translate(-50%, calc(-100% - 3px));
          font-size: 10px;
          pointer-events: none;
        }
      </style>
      <svg part="svg">
        <path class="base" part="base"></path>
        <path class="dash" part="dash"></path>
        <g class="chevrons" part="chevrons"></g>
      </svg>
      <span class="cue" part="cue" aria-hidden="true"></span>
    `;
    this.base = this.root.querySelector(".base")!;
    this.dash = this.root.querySelector(".dash")!;
    this.chevrons = this.root.querySelector(".chevrons")!;
    this.cue = this.root.querySelector(".cue")!;
  }

  private observer?: MutationObserver;

  connectedCallback(): void {
    this.unwatch = watchVisibility(this, (visible) => {
      this.visible = visible;
      this.syncTravel();
    });
    this.render();
    // Reactivity is driven by a filtered MutationObserver (not
    // attributeChangedCallback): render writes role/aria-* back onto the host,
    // and the observer's attributeFilter excludes those, so one mechanism
    // handles inputs without looping on its own writes.
    // render() also (re)starts or stops the dash travel loop.
    this.observer = new MutationObserver(() => this.render());
    // attributeFilter REQUIRED — render() writes role/aria-* on the host; an
    // unfiltered observer would loop on its own write-backs.
    this.observer.observe(this, {
      attributeFilter: TalosFlow.observedAttributes,
    });
  }

  disconnectedCallback(): void {
    this.travel.stop();
    this.unwatch?.();
    this.observer?.disconnect();
    releaseState(this);
  }

  /** Whether the dash should be travelling right now. */
  private moving(): boolean {
    return this.isConnected && this.visible && num(this, "rate", 0) > 0 && !motionOff(this);
  }

  private syncTravel(): void {
    if (this.moving()) {
      if (!this.travel.running) this.last = 0; // no dt jump after a pause
      this.travel.start();
    } else {
      this.travel.stop();
    }
  }

  private band(value: number): Band {
    return bandOf(this, value);
  }

  /** The path geometry in viewBox units, from the endpoint and curve attributes. */
  private geometry() {
    const w = num(this, "width", 200);
    const h = num(this, "height", 40);
    const x1 = num(this, "x1", 4);
    const y1 = num(this, "y1", h / 2);
    const x2 = num(this, "x2", w - 4);
    const y2 = num(this, "y2", h / 2);
    return { w, h, x1, y1, x2, y2, curve: num(this, "curve", 0) };
  }

  private pathD(): string {
    const { x1, y1, x2, y2, curve } = this.geometry();
    if (curve === 0) return `M ${coord(x1)} ${coord(y1)} L ${coord(x2)} ${coord(y2)}`;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 - curve;
    return `M ${coord(x1)} ${coord(y1)} Q ${coord(mx)} ${coord(my)} ${coord(x2)} ${coord(y2)}`;
  }

  private render(): void {
    // No `rate` is no data (unknown); rate 0 is a reading: connected, idle.
    const rawRate = num(this, "rate", NaN);
    const hasRate = Number.isFinite(rawRate);
    syncState(this, this.root, { hasData: hasRate, rerender: () => this.render() });
    const g = this.geometry();
    const { w, h } = g;
    const svg = this.root.querySelector("svg")!;
    svg.setAttribute("width", coord(w));
    svg.setAttribute("height", coord(h));
    svg.setAttribute("viewBox", `0 0 ${coord(w)} ${coord(h)}`);

    const d = this.pathD();
    this.base.setAttribute("d", d);
    this.dash.setAttribute("d", d);
    // The band cue sits on the path's midpoint (t = 0.5 of the quadratic).
    this.cue.style.left = `${coord(((g.x1 + g.x2) / 2 / g.w) * 100, 2)}%`;
    this.cue.style.top = `${coord(((g.y1 + g.y2 - g.curve) / 2 / g.h) * 100, 2)}%`;

    const rate = hasRate ? Math.max(0, rawRate) : 0;
    const band = this.band(rate);
    emitBand(this, hasRate ? band : null, hasRate ? rate : NaN);
    this.style.setProperty("--_c", `var(${bandColorVar(band)})`);

    // Idle (rate 0) → no travelling stroke at all; the base hairline alone says
    // "connected, nothing flowing".
    this.dash.style.opacity = rate <= 0 ? "0" : "1";

    if (motionOff(this)) {
      // Static honest fallback: directional chevrons instead of travel.
      this.dash.style.opacity = "0";
      this.chevrons.style.display = rate > 0 ? "block" : "none";
      this.renderChevrons();
    } else {
      this.chevrons.style.display = "none";
    }
    this.syncTravel();

    syncHiddenCaption(this.root, this.getAttribute("label"));
    setImageA11y(this, {
      label: this.getAttribute("label"),
      summary: !hasRate ? "no data" :
        `flow ${rate > 0 ? formatNumber(this, rate, { precision: 0 }) + "/" + formatNumber(this, num(this, "max", 100), { precision: 0 }) : "idle"}` +
        ` ${this.hasAttribute("reverse") ? "reverse" : "forward"}, ${band}`,
    });
  }

  private renderChevrons(): void {
    // Three chevrons along the path indicating direction (motion-free).
    const path = this.base;
    const len = path.getTotalLength();
    if (!len) return;
    const rev = this.hasAttribute("reverse");
    const dir = rev ? -1 : 1;
    let g = "";
    for (const frac of [0.3, 0.5, 0.7]) {
      const p = path.getPointAtLength(frac * len);
      const p2 = path.getPointAtLength(Math.min(len, Math.max(0, (frac + 0.01 * dir) * len)));
      const ang = Math.atan2(p2.y - p.y, p2.x - p.x);
      const s = 4;
      const a1x = p.x - Math.cos(ang - 0.5) * s;
      const a1y = p.y - Math.sin(ang - 0.5) * s;
      const a2x = p.x - Math.cos(ang + 0.5) * s;
      const a2y = p.y - Math.sin(ang + 0.5) * s;
      g += `<polyline class="chevron" points="${coord(a1x, 1)},${coord(a1y, 1)} ${coord(p.x, 1)},${coord(p.y, 1)} ${coord(a2x, 1)},${coord(a2y, 1)}"></polyline>`;
    }
    this.chevrons.innerHTML = g;
  }

  /** One travel frame; returns whether to keep going. */
  private tick(now: number): boolean {
    if (!this.moving()) return false;
    const dt = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    const rate = Math.max(0, num(this, "rate", 0));
    const max = Math.max(1, num(this, "max", 100));
    // Speed ∝ rate, saturating at max. ~60 dash-units/sec at full rate.
    const speed = Math.min(rate / max, 1) * 60;
    const dir = this.hasAttribute("reverse") ? 1 : -1; // negative offset travels forward
    this.offset += speed * dt * dir;
    this.dash.style.strokeDashoffset = coord(this.offset);
    return true;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-flow": TalosFlow;
  }
}
