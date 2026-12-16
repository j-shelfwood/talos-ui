/**
 * <talos-signature-pad> — sign by hand: draw with a pointer (mouse, pen,
 * touch) on a chamfered pad; the drawing is the form value, a PNG data URL.
 *
 *   <form>
 *     <talos-signature-pad name="signature" label="Signature" required></talos-signature-pad>
 *   </form>
 *
 * Strokes are kept as points and redrawn on resize, so the pad can change
 * size without losing or blurring the drawing. A stroke ends on pointer up,
 * which updates the value and fires the change. The clear button wipes the
 * pad. Drawing needs a pointer; the pad itself is an image whose name says
 * whether it is signed, and the clear button is a normal button.
 *
 * Attributes:
 *   name          form field name
 *   label         accessible name (default "Signature")
 *   ink           CSS colour of the strokes        (default the text colour)
 *   stroke-width  line width in CSS px, 0.5–12
 *                 (default 2) (range 0.5..12 step 0.5)
 *   clear-label   the clear button text             (default "Clear")
 *   disabled      no drawing, no clearing (flag)
 *   required      an empty pad is invalid (valueMissing) (flag)
 *
 * Properties: el.value (string) — the PNG data URL, "" when empty; setting
 *             "" clears. el.empty (boolean). el.clear().
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired at the end of each stroke and on a clear by the user.
 * Parts:    pad, canvas, baseline, clear.
 *
 * Form-associated: submits `name=<data URL>` when signed, a form reset
 * clears it, and a disabled fieldset disables it.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";

type Point = [number, number];

export interface SignatureChangeDetail {
  value: string;
}

export class TalosSignaturePad extends FormControl {
  static get observedAttributes() {
    return ["label", "ink", "stroke-width", "clear-label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private pad: HTMLElement;
  private canvas: HTMLCanvasElement;
  private clearBtn: HTMLButtonElement;
  private strokes: Point[][] = [];
  private current: Point[] | null = null;
  private dataUrl = "";
  private resize: ResizeObserver | null = null;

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
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_cut: var(--talos-chamfer, 14px);
          display: block;
          width: 100%;
          max-width: 28rem;
          font-family: var(--talos-font-display, system-ui);
          color: var(--_fg);
        }
        :host([hidden]) { display: none; }
        .pad {
          position: relative;
          height: var(--talos-signature-height, 9rem);
          border: 1px solid var(--_edge);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%),
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; color: var(--_ink, var(--_fg)); }
        .baseline {
          position: absolute;
          inset-inline: 1.25rem;
          bottom: 28%;
          border-bottom: 1px dashed var(--_edge-strong);
          pointer-events: none;
        }
        .bar { display: flex; justify-content: flex-end; margin-top: 0.4rem; }
        button {
          appearance: none;
          padding: 0.3rem 0.8rem;
          border: 1px solid var(--_edge-strong);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_fg);
          font: inherit;
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          cursor: pointer;
        }
        button:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        button:disabled { opacity: 0.45; cursor: not-allowed; }
        .pad[aria-disabled="true"] { opacity: 0.45; }
        .pad[aria-disabled="true"] canvas { cursor: not-allowed; }
        @media (forced-colors: active) {
          .pad { border-color: CanvasText; background-image: none; clip-path: none; }
          canvas { forced-color-adjust: none; color: CanvasText; }
          .baseline { border-color: GrayText; }
          button { border-color: ButtonText; color: ButtonText; }
        }
      </style>
      <div class="pad" part="pad">
        <span class="baseline" part="baseline" aria-hidden="true"></span>
        <canvas part="canvas" role="img"></canvas>
      </div>
      <div class="bar"><button type="button" part="clear"></button></div>`;
    this.pad = this.root.querySelector(".pad")!;
    this.canvas = this.root.querySelector("canvas")!;
    this.clearBtn = this.root.querySelector("button")!;
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.clearBtn.addEventListener("click", () => {
      if (this.isDisabled() || this.empty) return;
      this.clear();
      fireValueChange<SignatureChangeDetail>(this, { value: "" });
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    if (typeof ResizeObserver === "function") {
      this.resize = new ResizeObserver(() => this.paint());
      this.resize.observe(this.pad);
    }
    this.render();
  }

  disconnectedCallback(): void {
    this.resize?.disconnect();
    this.resize = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    return this.dataUrl;
  }
  /** Only clearing: a drawing comes from the user. */
  set value(v: string | string[] | number | null) {
    if (v == null || v === "") this.clear();
  }

  get empty(): boolean {
    return this.strokes.length === 0;
  }

  /** Wipe the pad (no change event: not a user action). */
  clear(): void {
    this.strokes = [];
    this.current = null;
    this.dataUrl = "";
    this.render();
  }

  formResetCallback(): void {
    this.clear();
  }

  formStateRestoreCallback(): void {}

  /** The pointer position in CSS px inside the canvas. */
  private point(e: PointerEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.isDisabled() || e.button > 0) return;
    e.preventDefault();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.current = [this.point(e)];
    this.strokes.push(this.current);
    this.paint();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.current) return;
    const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) this.current.push(this.point(ev));
    this.paint();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.current) return;
    this.canvas.releasePointerCapture?.(e.pointerId);
    this.current = null;
    this.dataUrl = this.exportPng();
    this.render();
    fireValueChange<SignatureChangeDetail>(this, { value: this.dataUrl });
  };

  private exportPng(): string {
    if (this.empty) return "";
    try {
      return this.canvas.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  /** Redraw every stroke at the current size and pixel ratio. */
  private paint(): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const r = this.canvas.getBoundingClientRect();
    const dpr = (typeof devicePixelRatio === "number" && devicePixelRatio) || 1;
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ink = typeof getComputedStyle === "function" ? getComputedStyle(this.canvas).color : "";
    ctx.strokeStyle = ink || "#fff";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(0.5, Math.min(12, num(this, "stroke-width", 2)));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of this.strokes) {
      if (s.length === 1) {
        ctx.beginPath();
        ctx.arc(s[0][0], s[0][1], ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      // Quadratic curves through the midpoints: a smooth line, not a polyline.
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      for (let i = 1; i < s.length - 1; i++) {
        const mx = (s[i][0] + s[i + 1][0]) / 2;
        const my = (s[i][1] + s[i + 1][1]) / 2;
        ctx.quadraticCurveTo(s[i][0], s[i][1], mx, my);
      }
      const last = s[s.length - 1];
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
    }
  }

  protected render(): void {
    const ink = this.getAttribute("ink");
    if (ink) this.style.setProperty("--_ink", ink);
    else this.style.removeProperty("--_ink");
    const disabled = this.isDisabled();
    const label = this.getAttribute("label") || "Signature";
    this.canvas.setAttribute("aria-label", `${label}: ${this.empty ? "not signed" : "signed"}`);
    this.clearBtn.textContent = this.getAttribute("clear-label") || "Clear";
    this.clearBtn.setAttribute("aria-label", `${this.clearBtn.textContent} ${label.toLowerCase()}`);
    this.clearBtn.disabled = disabled || this.empty;
    if (disabled) this.pad.setAttribute("aria-disabled", "true");
    else this.pad.removeAttribute("aria-disabled");
    this.paint();

    this.setFormValue(this.dataUrl || null);
    const missing = this.hasAttribute("required") && !this.dataUrl;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please sign." : "", this.clearBtn);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-signature-pad": TalosSignaturePad;
  }
}
