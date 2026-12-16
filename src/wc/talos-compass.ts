/**
 * <talos-compass> — a 360°-wrapping bearing indicator that renders a DIRECTION,
 * not a number that happens to be an angle.
 *
 * The one signal a linear gauge cannot show honestly: an ANGULAR direction
 * (compass heading, antenna azimuth, wind bearing). On a bar or a sweep gauge,
 * 359° and 1° sit at opposite ends of the track — two degrees apart in the world,
 * the full width of the instrument apart on the glass. That is a lie about
 * adjacency. A heading is a point on a circle, so the instrument is a circle:
 * 359° and 1° are neighbours, as they are in fact.
 *
 * It is the gauge's law (see PHILOSOPHY.md) carried onto polar geometry:
 *
 *   - DIRECTION → ANGLE   the needle's bearing IS the heading. The form is the
 *                         function — the pointer points where the thing points.
 *   - LIVE                set `heading` again and it re-renders; read it twice
 *                         while an antenna tracks and you see different things.
 *   - HONEST MOTION       the needle tweens to new headings the SHORT way around
 *                         (350°→10° rotates +20°, never -340°), but the whole
 *                         truth — the number, the band colour, the pointer angle —
 *                         is present in a single static frame. Under
 *                         prefers-reduced-motion the tween is skipped, not the
 *                         meaning. A heading you could only read while it spun
 *                         would be decoration wearing a function's coat.
 *
 * The DIAL is fixed (N up, E right, S down, W left) and the NEEDLE rotates — the
 * standard heading-indicator convention, and the honest one: the cardinal labels
 * stay upright and legible at every heading rather than tumbling with the card.
 *
 * Attributes (all reactive):
 *   heading          current bearing in degrees, 0..360, wraps; missing reads (range 0..360 step 1)
 *                    "—" (no data), needle parked north, no band
 *   target           optional target/desired bearing marker      (optional) (range 0..360 step 1)
 *   warn             |heading-target| at/after which band=warning
 *                    (range 0..180 step 1)
 *   crit             |heading-target| at/after which band=critical
 *                    (range 0..180 step 1)
 *   invert           low = bad: the band trips as the error FALLS  (flag)
 *   label            caption under the readout                    (optional)
 *   size             px square        (default 160) (range 48..320 step 8)
 *
 * When `target` is set, `warn`/`crit` are read as off-target TOLERANCES (in
 * degrees of shortest-angle error): the needle colours warning/critical as the
 * heading drifts off the target bearing, so "steer toward" reads as a colour, not
 * arithmetic the operator has to do in their head. With no target the needle is
 * always nominal — a bearing alone has no "wrong".
 */
import { setImageA11y } from "./a11y";
import { STATE_ATTRS, syncState, releaseState } from "./state";
import { coord, formatNumber, FORMAT_ATTRS, NO_DATA } from "./format";
import { BAND_TOKENS_CSS, BAND_CUE_CSS, bandColorVar, bandOf, num, motionOff, emitBand } from "./bands";
import { easeFactor, FrameLoop } from "./loop";
import { elementBase } from "./base";

/** Normalise any angle into [0, 360). */
function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Signed shortest angular delta from `a` to `b`, in (-180, 180]. */
function shortestDelta(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

export class TalosCompass extends elementBase() {
  // CONVENTION: every Talos web component declares observedAttributes as a
  // static GETTER (not a class field), uniformly across the library — the getter
  // is unambiguously evaluated before customElements.define() reads it, with no
  // dependency on how the bundler lowers static fields. Keep new components here.
  static get observedAttributes(): string[] {
    return ["heading", "target", "warn", "crit", "invert", "label", "size", ...FORMAT_ATTRS, ...STATE_ATTRS, "static", "duration"];
  }

  private root: ShadowRoot;
  private needle!: SVGGElement;
  private needleHead!: SVGLineElement;
  private needleTail!: SVGLineElement;
  private targetMark!: SVGGElement;
  private readout!: HTMLElement;
  private caption!: HTMLElement;

  private shown = 0; // the currently-displayed (eased) heading, may be unwrapped
  /** Eases the needle the SHORT way round toward the live heading; stops once
   *  it arrives. The ease runs on the signed shortest delta (350°→10° is +20°,
   *  not -340°), so the needle never takes the long way past S. */
  private ease = new FrameLoop(() => {
    const target = norm360(num(this, "heading", this.shown));
    const delta = shortestDelta(this.shown, target);
    this.shown = Math.abs(delta) > 0.5 ? norm360(this.shown + delta * easeFactor(this)) : target;
    this.drawNeedle();
    return this.shown !== target;
  });
  /** Dial geometry from the last full render, reused by the per-frame draw. */
  private geo = { cx: 0, cy: 0, r: 0, size: 160, innerR: 0 };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          /* Band colours default to the status tokens; the rendered band sets
             --_c to one of these, and the needle (the state-bearer) reads it.
             Copied verbatim from the gauge so a retheme via
             --talos-success/warning/danger reaches every instrument alike. */
          ${BAND_TOKENS_CSS}
          --_track: var(--talos-edge-subtle, hsl(0 0% 100% / 0.1));
          --_c: var(--_nominal);

          display: inline-flex;
          flex-direction: column;
          align-items: center;
          gap: 0.35rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-foreground, #e7e9ec);
        }
        .dial { position: relative; }
        svg { display: block; overflow: visible; }
        .ring {
          fill: none;
          stroke: var(--_track);
        }
        /* Ticks belong to the FIXED dial — they never move, so a heading reads
           against a stable card. Cardinal ticks are heavier than the minor 30°
           ticks: the hierarchy IS the information (N/E/S/W anchor the read). */
        .tick { stroke: var(--_track); }
        .tick.major { stroke: var(--talos-edge, hsl(0 0% 100% / 0.22)); }
        .cardinal {
          fill: var(--talos-muted-foreground, hsl(0 0% 60%));
          font-size: var(--_cardinal-size, 10px);
          font-weight: 500;
          letter-spacing: 0.04em;
          text-anchor: middle;
          dominant-baseline: central;
        }
        .cardinal.north { fill: var(--talos-foreground, #e7e9ec); }
        /* The needle is the ONLY thing that rotates. Its colour is the off-target
           state (or nominal when there's no target) — colour snaps, only the
           rotation tweens, so the band can never lag the data. */
        .needle line { stroke: var(--_c); stroke-linecap: round; }
        .needle .tail { stroke: var(--talos-muted-foreground, hsl(0 0% 45%)); }
        .hub { fill: var(--_c); }
        /* The readout sits at the dial centre and owns a keep-out circle the
           needle never enters: render() measures the text box and starts the
           needle, its tail and the hub outside it (as <talos-gauge> does). */
        /* The target marker rides the fixed dial at the DESIRED bearing — a
           steer-toward cue. Hidden entirely when no target is set (absence is the
           contract; we don't draw a marker at an implied 0°). */
        .target { fill: var(--talos-accent, hsl(190 90% 60%)); }
        .readout {
          position: absolute;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          text-align: center;
          white-space: nowrap;
          font-weight: 300;
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.02em;
          line-height: 1;
          color: var(--_c);
        }
        .caption {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        ${BAND_CUE_CSS}
      </style>
      <div class="dial" part="dial">
        <svg part="svg">
          <circle class="ring" part="ring"></circle>
          <g class="ticks" part="ticks"></g>
          <g class="cardinals" part="cardinals"></g>
          <g class="target" part="target"></g>
          <g class="needle" part="needle">
            <line class="head"></line>
            <line class="tail"></line>
            <circle class="hub" part="hub"></circle>
          </g>
        </svg>
        <div class="readout" part="readout"></div>
      </div>
      <div class="caption" part="caption"></div>
    `;
    this.needle = this.root.querySelector(".needle")!;
    this.needleHead = this.needle.querySelector(".head")!;
    this.needleTail = this.needle.querySelector(".tail")!;
    this.targetMark = this.root.querySelector(".target")!;
    this.readout = this.root.querySelector(".readout")!;
    this.caption = this.root.querySelector(".caption")!;
  }

  private observer?: MutationObserver;

  connectedCallback(): void {
    this.shown = norm360(num(this, "heading", 0));
    this.render();
    // Reactivity via a filtered MutationObserver (not attributeChangedCallback).
    // render() writes role/aria-* back onto the host on each render; the observe()
    // call below uses an explicit attributeFilter that excludes those, so a
    // single mechanism handles real inputs without looping on its own
    // write-backs (an unfiltered observer would freeze the renderer). This is
    // the pattern the animated instruments share.
    this.observer = new MutationObserver(() => this.update());
    this.observer.observe(this, {
      attributeFilter: TalosCompass.observedAttributes,
    });
  }

  disconnectedCallback(): void {
    this.ease.stop();
    this.observer?.disconnect();
    releaseState(this);
  }

  /** Render immediately from the true heading (colour + readout are exact at
   *  once), then ease the needle toward it. */
  private update(): void {
    if (motionOff(this)) this.shown = norm360(num(this, "heading", this.shown));
    this.render();
    if (this.shown !== norm360(num(this, "heading", this.shown))) this.ease.start();
  }

  /** Polar→cartesian with 0° = NORTH (up) and angle increasing CLOCKWISE, the
   *  compass convention — distinct from the gauge's 0°=right/CW screen math. */
  private point(cx: number, cy: number, r: number, deg: number): [number, number] {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  private render(): void {
    const size = num(this, "size", 160);
    const stroke = Math.max(2, size * 0.02);
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - stroke / 2 - 2;

    const svg = this.root.querySelector("svg")!;
    svg.setAttribute("width", coord(size));
    svg.setAttribute("height", coord(size));
    svg.setAttribute("viewBox", `0 0 ${coord(size)} ${coord(size)}`);

    const ring = this.root.querySelector(".ring")!;
    ring.setAttribute("cx", coord(cx));
    ring.setAttribute("cy", coord(cy));
    ring.setAttribute("r", coord(r));
    ring.setAttribute("stroke-width", coord(stroke));

    // ── Fixed dial: ticks every 30°, cardinals heavier. Drawn once geometry is
    //    known; rebuilt on attribute change (never per frame) so it tracks `size`.
    const ticks = this.root.querySelector(".ticks")!;
    const cardinals = this.root.querySelector(".cardinals")!;
    ticks.innerHTML = "";
    cardinals.innerHTML = "";
    for (let deg = 0; deg < 360; deg += 30) {
      const major = deg % 90 === 0; // N/E/S/W
      const inner = r - (major ? size * 0.1 : size * 0.06);
      const [x0, y0] = this.point(cx, cy, r - 1, deg);
      const [x1, y1] = this.point(cx, cy, inner, deg);
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("class", major ? "tick major" : "tick");
      line.setAttribute("x1", coord(x0));
      line.setAttribute("y1", coord(y0));
      line.setAttribute("x2", coord(x1));
      line.setAttribute("y2", coord(y1));
      line.setAttribute("stroke-width", coord(major ? stroke * 1.4 : stroke));
      ticks.appendChild(line);
    }
    // Cardinal letters sit UPRIGHT on the fixed dial (the card does not rotate),
    // so they read at every heading. Placed just inside the major ticks, so the
    // band between the readout keep-out and the letters holds the needle's tail.
    const labelR = r - size * 0.15;
    const card: Array<[string, number]> = [["N", 0], ["E", 90], ["S", 180], ["W", 270]];
    for (const [letter, deg] of card) {
      const [lx, ly] = this.point(cx, cy, labelR, deg);
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("class", letter === "N" ? "cardinal north" : "cardinal");
      t.setAttribute("x", coord(lx));
      t.setAttribute("y", coord(ly));
      t.style.setProperty("--_cardinal-size", `${size * 0.085}px`);
      t.textContent = letter;
      cardinals.appendChild(t);
    }

    // ── State: off-target band drives the needle colour. With no target there is
    //    no "wrong" bearing, so the needle stays nominal. The error fed to the
    //    band helper is the ABSOLUTE shortest-angle distance to target (0..180),
    //    so warn/crit read as plain tolerances in degrees. ──────────────────────
    // No heading: the needle parks north, no band, the readout says no data.
    const parsedHeading = num(this, "heading", NaN);
    const hasHeading = Number.isFinite(parsedHeading);
    if (!hasHeading) {
      this.ease.stop();
      this.shown = 0;
    }
    const headingTrue = hasHeading ? norm360(parsedHeading) : 0;
    syncState(this, this.root, { hasData: hasHeading, rerender: () => this.render() });
    const target = norm360(num(this, "target", NaN));
    const hasTarget = hasHeading && Number.isFinite(target);
    const band = hasTarget
      ? bandOf(this, Math.abs(shortestDelta(headingTrue, target)))
      : "nominal";
    emitBand(this, hasTarget ? band : null, headingTrue);
    this.style.setProperty("--_c", `var(${bandColorVar(band)})`);

    // ── Target marker on the FIXED dial at the desired bearing (a steer-toward
    //    cue). A small triangle just inside the ring; hidden when no target. ─────
    if (hasTarget) {
      const targetDeg = target;
      const tip = this.point(cx, cy, r - size * 0.02, targetDeg);
      const baseR = r - size * 0.08;
      const wDeg = 6;
      const [bx0, by0] = this.point(cx, cy, baseR, targetDeg - wDeg);
      const [bx1, by1] = this.point(cx, cy, baseR, targetDeg + wDeg);
      this.targetMark.innerHTML =
        `<polygon points="${coord(tip[0])},${coord(tip[1])} ${coord(bx0)},${coord(by0)} ${coord(bx1)},${coord(by1)}"></polygon>`;
    } else {
      this.targetMark.innerHTML = "";
    }

    // ── Readout: the TRUE heading, zero-padded to three digits with a degree
    //    sign (e.g. "047°") — the digital-exact number beside the analog-smooth
    //    needle, as instruments do. ────────────────────────────────────────────
    const display = formatNumber(this, Math.round(headingTrue) % 360, { precision: 0, grouping: false, minDigits: 3 });
    this.readout.textContent = hasHeading ? `${display}°` : NO_DATA;
    this.readout.style.fontSize = `${size * 0.17}px`;

    // KEEP-OUT: the readout box's circumscribed radius around the dial centre,
    // measured once per render; the needle starts outside it at every heading.
    const measured = this.readout.getBoundingClientRect();
    const hostRect = this.getBoundingClientRect();
    const scale = hostRect.width > 0 ? size / hostRect.width : 1;
    const tw = (measured.width || size * 0.17 * 2.4) * scale;
    const th = (measured.height || size * 0.17) * scale;
    const keepOut = Math.hypot(tw / 2, th / 2) + stroke;
    const innerR = Math.min(r - size * 0.2, keepOut);

    this.geo = { cx, cy, r, size, innerR };
    this.layoutNeedle();
    this.drawNeedle();

    this.caption.textContent = this.getAttribute("label") ?? "";

    // ── Accessibility: a bearing is a picture of a direction, not a slider, so
    //    role="img" with a spoken text alternative that survives no-CSS / no-SVG.
    const lbl = this.getAttribute("label");
    const headingWord = hasHeading
      ? `Heading ${formatNumber(this, Math.round(headingTrue) % 360, { precision: 0 })} degrees`
      : "no data";
    const targetWord = hasTarget
      ? `, target ${formatNumber(this, Math.round(target), { precision: 0 })} degrees`
      : "";
    setImageA11y(this, { label: lbl, summary: `${headingWord}${targetWord}` });
  }

  /** Needle geometry pointing NORTH, set on attribute change only. The head
   *  and a short opposing tail both start on the keep-out radius, so the
   *  pointer never crosses the readout; the hub marks the head's inner end. */
  private layoutNeedle(): void {
    const { cx, cy, r, size, innerR } = this.geo;
    const tailR = innerR + size * 0.04;
    const ends: Array<[SVGLineElement, number, number, number]> = [
      [this.needleHead, 0, r - size * 0.12, Math.max(2, size * 0.022)],
      [this.needleTail, 180, tailR, Math.max(1.5, size * 0.016)],
    ];
    for (const [line, deg, outer, w] of ends) {
      const [x1, y1] = this.point(cx, cy, innerR, deg);
      const [x2, y2] = this.point(cx, cy, outer, deg);
      line.setAttribute("x1", coord(x1));
      line.setAttribute("y1", coord(y1));
      line.setAttribute("x2", coord(x2));
      line.setAttribute("y2", coord(y2));
      line.setAttribute("stroke-width", coord(w));
    }
    const [hx, hy] = this.point(cx, cy, innerR, 0);
    const hub = this.root.querySelector(".hub")!;
    hub.setAttribute("cx", coord(hx));
    hub.setAttribute("cy", coord(hy));
    hub.setAttribute("r", coord(Math.max(2.5, size * 0.03)));
  }

  /** Per-frame draw: rotate the persistent needle to the EASED `shown` angle
   *  (SVG rotate is clockwise on screen, the compass direction). Its colour
   *  comes from --_c, set by render() from the TRUE heading's band, so state
   *  never lags the pointer. */
  private drawNeedle(): void {
    const { cx, cy } = this.geo;
    this.needle.setAttribute("transform", `rotate(${coord(this.shown)} ${coord(cx)} ${coord(cy)})`);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-compass": TalosCompass;
  }
}
