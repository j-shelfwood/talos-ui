/**
 * <talos-palette> — the colours in a picture: samples the image on a small
 * canvas, finds its dominant colours (median cut, palette.ts) and lists them
 * as swatches with their hex value and share; a press on a swatch copies its
 * hex to the clipboard.
 *
 *   <talos-palette src="/frame.jpg" count="6" label="Frame palette"></talos-palette>
 *   <talos-palette for="hero-img"></talos-palette>
 *   palette.colors = [{ hex: "#1f6feb", rgb: [31, 111, 235], share: 0.4 }, …];
 *
 * The source, first that applies: `src`; the img named by `for`; `.colors`
 * set directly. A cross-origin image needs CORS (it is loaded with
 * crossOrigin="anonymous"); a canvas the browser refuses to read is reported,
 * never guessed. No source is no data: the list shows —.
 *
 * Attributes:
 *   src       image URL
 *   for       id of an <img> to read
 *   count     colours to find, 1..MAX_COLORS
 *             (default 5) (range 1..12 step 1)
 *   label     accessible name of the list                      (default "Palette")
 *   format    {"hex" | "rgb"} swatch text                       (default hex)
 *   locale    share percentages                                 (format.ts)
 *
 * Property: .colors — the palette, largest share first ([] until found).
 * Events:   talos:load { colors } once extracted; talos:error { message };
 *           talos:select { hex } when a swatch is copied (bubbling, composed).
 * Parts:    bar, list, swatch, chip, hex, share, status, live.
 * Host:     data-state="loading" while sampling, data-failed when it cannot.
 */
import { MAX_COLORS, extractPalette, luminance, type PaletteColor } from "./palette";
import { num, upgradeProps } from "./bands";
import { elementBase } from "./base";
import { NO_DATA, coord, formatPlain } from "./format";
import { loadImage } from "./media";

/** Longest side of the sampling canvas: enough pixels for stable colours, cheap to read. */
const SAMPLE = 64;

/** Draw `img` onto a small canvas and read its pixels. Throws when the canvas is tainted. */
export function samplePixels(img: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width: number; height: number }): Uint8ClampedArray {
  const w0 = img.naturalWidth || img.width;
  const h0 = img.naturalHeight || img.height;
  if (!w0 || !h0) throw new Error("the image has no size");
  const k = Math.min(1, SAMPLE / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k));
  const h = Math.max(1, Math.round(h0 * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D canvas");
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

export class TalosPalette extends elementBase() {
  static get observedAttributes() {
    return ["src", "for", "count", "label", "format", "locale"];
  }

  private root: ShadowRoot;
  private bar: HTMLElement;
  private list: HTMLElement;
  private status: HTMLElement;
  private live: HTMLElement;
  private _colors: PaletteColor[] = [];
  private run = 0;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host { display: block; font-family: var(--talos-font-display, system-ui); }
        :host([hidden]) { display: none; }
        .bar { display: flex; height: 0.5rem; margin-bottom: 0.5rem; border: 1px solid var(--talos-edge-subtle, hsl(0 0% 100% / 0.12)); }
        .bar:empty { display: none; }
        .bar span { forced-color-adjust: none; }
        .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr)); gap: 0.375rem; margin: 0; padding: 0; list-style: none; }
        .swatch {
          --_cut: var(--talos-chamfer-flag, 8px);
          display: flex;
          align-items: stretch;
          width: 100%;
          padding: 0;
          border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.36));
          background: var(--talos-surface-1, hsl(0 0% 7%));
          color: var(--talos-text-primary, #e7e9ec);
          font: inherit;
          text-align: left;
          cursor: copy;
          clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
        }
        .swatch:hover { border-color: var(--talos-edge-strong, hsl(0 0% 100% / 0.55)); }
        .swatch:focus { outline: none; }
        .swatch:focus-visible { border-color: var(--talos-focus-ring, #fff); box-shadow: inset 0 0 0 1px var(--talos-focus-ring, #fff); }
        .chip { flex: none; width: 2.25rem; forced-color-adjust: none; }
        .text { display: grid; gap: 0.1rem; padding: 0.35rem 0.5rem; min-width: 0; }
        .hex { font-family: var(--talos-font-mono, ui-monospace, monospace); font-size: calc(0.75rem * var(--talos-type-scale, 1)); text-transform: lowercase; white-space: nowrap; }
        .share { font-size: calc(0.6rem * var(--talos-type-scale, 1)); letter-spacing: var(--talos-tracking-hud-tight, 0.08em); text-transform: uppercase; color: var(--talos-text-tertiary, hsl(0 0% 52%)); font-variant-numeric: tabular-nums; }
        .swatch[data-copied] .share { color: var(--talos-text-primary, #e7e9ec); }
        .status { font-size: calc(0.7rem * var(--talos-type-scale, 1)); letter-spacing: var(--talos-tracking-hud-tight, 0.08em); text-transform: uppercase; color: var(--talos-text-tertiary, hsl(0 0% 52%)); }
        .status:empty { display: none; }
        :host([data-state="loading"]) .list::before {
          content: "";
          grid-column: 1 / -1;
          height: 2.5rem;
          background-image: repeating-linear-gradient(135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.07) 0 2px, transparent 2px 7px);
        }
        .live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        @media (forced-colors: active) {
          .swatch { border-color: ButtonText; }
          .swatch:focus-visible { outline: 2px solid Highlight; }
        }
      </style>
      <div class="bar" part="bar" aria-hidden="true"></div>
      <ul class="list" part="list"></ul>
      <div class="status" part="status"></div>
      <div class="live" part="live" aria-live="polite"></div>`;
    this.bar = this.root.querySelector(".bar")!;
    this.list = this.root.querySelector(".list")!;
    this.status = this.root.querySelector(".status")!;
    this.live = this.root.querySelector(".live")!;
    this.list.addEventListener("click", this.onClick);
  }

  connectedCallback(): void {
    upgradeProps(this, ["colors"]);
    this.load();
  }

  disconnectedCallback(): void {
    this.run++;
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return;
    if (name === "src" || name === "for" || name === "count") this.load();
    else this.render();
  }

  get colors(): PaletteColor[] {
    return this._colors.map((c) => ({ ...c, rgb: [...c.rgb] as [number, number, number] }));
  }
  set colors(v: PaletteColor[]) {
    this.run++;
    this._colors = Array.isArray(v) ? v.filter((c) => c && /^#[0-9a-f]{6}$/i.test(c.hex)).slice(0, MAX_COLORS) : [];
    this.removeAttribute("data-state");
    this.removeAttribute("data-failed");
    this.status.textContent = "";
    this.render();
  }

  /** Read the colours of a decoded image now (the element's own loader calls this). */
  analyze(img: CanvasImageSource & { width: number; height: number }): PaletteColor[] {
    const count = Math.max(1, Math.min(MAX_COLORS, Math.trunc(num(this, "count", 5))));
    return extractPalette(samplePixels(img), count);
  }

  private async load(): Promise<void> {
    const run = ++this.run;
    const src = this.getAttribute("src");
    const forId = this.getAttribute("for");
    const target = forId ? ((this.getRootNode() as Document | ShadowRoot).getElementById?.(forId) as HTMLImageElement | null) : null;
    if (!src && !target) {
      // A source attribute that names nothing clears the palette; none at all keeps `.colors`.
      if (src !== null || forId !== null) this._colors = [];
      return this.render();
    }
    this.setAttribute("data-state", "loading");
    this.removeAttribute("data-failed");
    this.status.textContent = "";
    this.render();
    try {
      const img = src ? await loadImage(src) : await this.decoded(target!);
      if (run !== this.run) return;
      this._colors = this.analyze(img);
      this.removeAttribute("data-state");
      this.render();
      this.dispatchEvent(new CustomEvent("talos:load", { detail: { colors: this.colors }, bubbles: true, composed: true }));
    } catch (e) {
      if (run !== this.run) return;
      const message = e instanceof Error && /tainted|insecure|security/i.test(`${e.name} ${e.message}`)
        ? "Colours unavailable: the image is cross-origin without CORS"
        : "Colours unavailable: the image did not load";
      this._colors = [];
      this.removeAttribute("data-state");
      this.setAttribute("data-failed", "");
      this.status.textContent = message;
      this.render();
      this.dispatchEvent(new CustomEvent("talos:error", { detail: { message }, bubbles: true, composed: true }));
    }
  }

  /** An <img> from the page, once it has loaded. */
  private decoded(img: HTMLImageElement): Promise<HTMLImageElement> {
    if (img.complete && img.naturalWidth > 0) return Promise.resolve(img);
    return new Promise((resolve, reject) => {
      img.addEventListener("load", () => resolve(img), { once: true });
      img.addEventListener("error", () => reject(new Error("image failed to load")), { once: true });
    });
  }

  private text(c: PaletteColor): string {
    return this.getAttribute("format") === "rgb" ? `rgb(${c.rgb.join(" ")})` : c.hex;
  }

  private onClick = (e: MouseEvent): void => {
    const btn = (e.target as Element).closest<HTMLElement>(".swatch");
    const c = btn ? this._colors[Number(btn.dataset.index)] : undefined;
    if (!btn || !c) return;
    void this.copy(btn, this.text(c), c.hex);
  };

  private async copy(btn: HTMLElement, text: string, hex: string): Promise<void> {
    let ok = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      ok = false;
    }
    for (const s of this.list.querySelectorAll(".swatch")) s.removeAttribute("data-copied");
    const share = btn.querySelector(".share");
    if (ok) {
      btn.setAttribute("data-copied", "");
      if (share) share.textContent = "Copied";
      this.dispatchEvent(new CustomEvent("talos:select", { detail: { hex }, bubbles: true, composed: true }));
    }
    this.live.textContent = ok ? `Copied ${text}` : `Copy failed`;
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    // Reset the copied mark in place: re-rendering would replace the focused swatch.
    this.copiedTimer = setTimeout(() => {
      btn.removeAttribute("data-copied");
      const c = this._colors[Number(btn.dataset.index)];
      if (share && c) share.textContent = formatPlain(this, c.share, { style: "percent", maximumFractionDigits: 0 });
    }, 1500);
  }

  private render(): void {
    const colors = this._colors;
    const label = this.getAttribute("label") ?? "Palette";
    this.list.setAttribute("aria-label", label);
    this.list.setAttribute("aria-busy", String(this.getAttribute("data-state") === "loading"));
    this.bar.replaceChildren(
      ...colors.map((c) => {
        const s = document.createElement("span");
        s.style.background = c.hex;
        s.style.flex = `${coord(c.share, 4)} 1 0`;
        return s;
      }),
    );
    this.list.replaceChildren(
      ...colors.map((c, i) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "swatch";
        btn.setAttribute("part", "swatch");
        btn.dataset.index = String(i);
        const share = formatPlain(this, c.share, { style: "percent", maximumFractionDigits: 0 });
        const text = this.text(c);
        btn.setAttribute("aria-label", `${text}, ${share} of the picture. Copy`);
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.setAttribute("part", "chip");
        chip.style.background = c.hex;
        chip.style.boxShadow = luminance(c.rgb) < 0.02 ? "inset 0 0 0 1px hsl(0 0% 100% / 0.2)" : "";
        const body = document.createElement("span");
        body.className = "text";
        body.innerHTML = `<span class="hex" part="hex"></span><span class="share" part="share"></span>`;
        body.querySelector(".hex")!.textContent = text;
        body.querySelector(".share")!.textContent = share;
        btn.append(chip, body);
        li.append(btn);
        return li;
      }),
    );
    const loading = this.getAttribute("data-state") === "loading";
    if (!colors.length && !loading && !this.hasAttribute("data-failed")) this.status.textContent = NO_DATA;
    else if (colors.length) this.status.textContent = "";
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-palette": TalosPalette;
  }
}
