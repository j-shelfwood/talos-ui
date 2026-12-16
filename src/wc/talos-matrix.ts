import { syncHiddenCaption } from "./render";
import { STATE_ATTRS, syncState, releaseState, stateNote } from "./state";
import { formatNumber, FORMAT_ATTRS } from "./format";
import { BAND_TOKENS_CSS, bandOf, bandColorVar, num, upgradeProps, type Band } from "./bands";
import { elementBase } from "./base";

/**
 * <talos-matrix> — a dense N×M cell grid where each cell's COLOUR is a banded
 * value. The honest form for "the health of many homogeneous units at a glance":
 * a satellite shell (planes × slots), a disk array, a rack of nodes, a sensor
 * wall. Each cell is one unit; its colour is that unit's band (nominal / warning
 * / critical), so the whole field reads as one picture — where the trouble is,
 * and how much of it (PHILOSOPHY.md, principle 4: density is a feature, the
 * colour does semantic work).
 *
 * Canvas-rendered: at shell scale (72 × 22 = 1,584 cells, repainting live) a DOM
 * node per cell would thrash layout, so the grid is one <canvas>. The picture is
 * still honest — colour = band, position = unit identity.
 *
 *   - CELLS      `.cells` (imperative) — an array / TypedArray of values, row-
 *                major (length = cols × rows). Each value is banded by warn/crit.
 *   - TERMINATOR `terminator` (0..1) marks a shadow band sweeping across the grid
 *                — e.g. the day/night line crossing an orbital shell. Cells inside
 *                the band are dimmed (still their colour, just darker: they are
 *                in eclipse, not unknown). `terminator-width` is the band's width
 *                as a fraction of the grid (default 0.35). Drop the attribute and
 *                there is no shadow. The sweep is MOTION = TELEMETRY: it shows the
 *                terminator advancing, not a decorative shimmer.
 *   - HONEST     under prefers-reduced-motion the cells still carry full colour;
 *                the consumer simply stops advancing `terminator` (the band holds
 *                at its last position — a valid static reading of who is in
 *                shadow).
 *   - A11Y       the grid is a listbox (focusable, inside the shadow root) whose
 *                aria-label summarises the band counts. Arrow keys move an
 *                aria-activedescendant onto a visually hidden option naming the
 *                focused cell (column, row, value, band). One option element is
 *                re-identified per move instead of one node per cell.
 *
 * Attributes (reactive):
 *   cols / rows        grid dimensions, 1..MAX_COLS / MAX_ROWS
 *                      (default 72 / 22) (range 1..128 step 1)
 *   warn / crit        band thresholds on each cell value
 *                      (default 70 / 90) (range 0..100 step 1)
 *   invert             low = bad                            (flag)
 *   terminator         shadow-band centre, 0..1             (optional) (range 0..1 step 0.01)
 *   terminator-width   shadow-band width fraction           (default 0.35) (range 0.05..1 step 0.05)
 *   gap                px gap between cells   (default 1) (range 0..8 step 1)
 *   label              accessible label                     (optional)
 */
/** Upper bounds on `cols` / `rows`: every cell is painted per frame on one canvas. */
export const MAX_COLS = 1024;
export const MAX_ROWS = 1024;

export class TalosMatrix extends elementBase() {
  static get observedAttributes(): string[] {
    return ["cols", "rows", "warn", "crit", "invert", "terminator", "terminator-width", "gap", "label", ...STATE_ATTRS, ...FORMAT_ATTRS];
  }

  private root: ShadowRoot;
  private canvas: HTMLCanvasElement;
  private grid: HTMLElement;
  private option: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private _cells: ArrayLike<number> = [];
  private _highlight: { col?: number; index?: number } | null = null;
  /** Keyboard-focused cell index (roving via arrow keys); -1 = none yet. */
  private _focus = -1;
  private _layout = { cols: 72, rows: 22, cell: 1, gap: 1 };
  private ro?: ResizeObserver;
  private raf = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          ${BAND_TOKENS_CSS}
          --_empty: var(--talos-edge-subtle, hsl(0 0% 100% / 0.08));
          --_fg: var(--talos-foreground, #e7e9ec);
          display: block;
          width: 100%;
          line-height: 0;
        }
        canvas { display: block; width: 100%; height: 100%; }
        .grid { position: relative; outline-offset: 2px; }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);
              clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="grid" role="listbox" tabindex="0"><canvas part="canvas"></canvas><div class="sr" role="option" aria-selected="true"></div></div>`;
    this.canvas = this.root.querySelector("canvas")!;
    this.grid = this.root.querySelector(".grid")!;
    this.option = this.root.querySelector(".sr")!;
    this.ctx = this.canvas.getContext("2d")!;
  }

  /** Imperative data API — set the cell values (row-major, length cols×rows). */
  set cells(v: ArrayLike<number>) {
    this._cells = v;
    this.schedule();
  }
  get cells(): ArrayLike<number> {
    return this._cells;
  }

  /**
   * Highlight a plane (a whole column, `{col}`) or a single cell (`{index}`),
   * drawn as an outline over the grid — the selection an operator drilled into.
   * Set null to clear. Selection is state (PHILOSOPHY.md), so the outline is
   * bound to a real choice, not decoration.
   */
  set highlight(v: { col?: number; index?: number } | null) {
    this._highlight = v;
    this.schedule();
  }
  get highlight(): { col?: number; index?: number } | null {
    return this._highlight;
  }

  connectedCallback(): void {
    upgradeProps(this, ["cells", "highlight"]);
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this);
    this.canvas.addEventListener("click", this.onClick);
    this.canvas.style.cursor = "pointer";
    this.addEventListener("keydown", this.onKeydown);
    this.draw();
  }

  /** Arrow keys move a roving focus cell; Enter/Space emit talos:cell for it. */
  private onKeydown = (e: KeyboardEvent): void => {
    const { cols, rows } = this._layout;
    const n = cols * rows;
    if (n <= 0) return;
    let f = this._focus;
    switch (e.key) {
      case "ArrowRight": f = f < 0 ? 0 : Math.min(n - 1, f + 1); break;
      case "ArrowLeft": f = f < 0 ? 0 : Math.max(0, f - 1); break;
      case "ArrowDown": f = f < 0 ? 0 : Math.min(n - 1, f + cols); break;
      case "ArrowUp": f = f < 0 ? 0 : Math.max(0, f - cols); break;
      case "Home": f = 0; break;
      case "End": f = n - 1; break;
      case "Enter":
      case " ": {
        if (f < 0) return;
        e.preventDefault();
        const col = f % cols;
        const row = (f / cols) | 0;
        this.dispatchEvent(
          new CustomEvent("talos:cell", { detail: { col, row, index: f }, bubbles: true, composed: true }),
        );
        return;
      }
      default: return;
    }
    e.preventDefault();
    this._focus = f;
    this._highlight = { index: f };
    this.reflectFocus();
    this.schedule();
  };

  /** Point the listbox's active descendant at the focused cell, named in words. */
  private reflectFocus(): void {
    const f = this._focus;
    const { cols, rows } = this._layout;
    if (f < 0 || f >= cols * rows) {
      this.grid.removeAttribute("aria-activedescendant");
      this.option.removeAttribute("id");
      this.option.removeAttribute("aria-label");
      return;
    }
    const v = f < this._cells.length ? this._cells[f] : NaN;
    const state = Number.isFinite(v) ? `${formatNumber(this, v)}, ${bandOf(this, v)}` : "no data";
    // A new id per cell makes the active-descendant change, which is what a
    // screen reader announces.
    const id = `cell-${f}`;
    this.option.id = id;
    this.option.setAttribute("aria-label", `Column ${(f % cols) + 1}, row ${((f / cols) | 0) + 1}: ${state}`);
    this.grid.setAttribute("aria-activedescendant", id);
  }

  /** Invert a click's px → (col,row,index) and emit talos:cell. */
  private onClick = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const { cols, rows, cell, gap } = this._layout;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.floor(x / (cell + gap));
    const row = Math.floor(y / (cell + gap));
    if (col < 0 || col >= cols || row < 0 || row >= rows) return;
    const index = row * cols + col;
    this.dispatchEvent(
      new CustomEvent("talos:cell", { detail: { col, row, index }, bubbles: true, composed: true }),
    );
  };
  disconnectedCallback(): void {
    this.ro?.disconnect();
    this.canvas.removeEventListener("click", this.onClick);
    this.removeEventListener("keydown", this.onKeydown);
    cancelAnimationFrame(this.raf);
    releaseState(this);
  }
  attributeChangedCallback(): void {
    this.schedule();
  }

  private schedule(): void {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  /** Resolve a CSS colour var to an rgb string the canvas can use. */
  private colour(varName: string): string {
    const v = getComputedStyle(this).getPropertyValue(varName).trim();
    return v || "#888";
  }

  private draw(): void {
    syncState(this, this.root, { hasData: this._cells.length > 0, rerender: () => this.schedule() });
    const cols = Math.min(MAX_COLS, Math.max(1, Math.round(num(this, "cols", 72))));
    const rows = Math.min(MAX_ROWS, Math.max(1, Math.round(num(this, "rows", 22))));
    const gap = num(this, "gap", 1);

    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const cssW = Math.max(0, this.clientWidth);
    // Cell is square; height derives from the column width so the grid keeps its
    // aspect (cols are the long axis — planes; rows are slots in a plane).
    const cell = (cssW - (cols - 1) * gap) / cols;
    // Too narrow (or not laid out yet) for even one pixel per cell: draw nothing
    // rather than a negative-size canvas. The ResizeObserver redraws on growth.
    if (!(cell > 0)) {
      this.canvas.width = 0;
      this.canvas.height = 0;
      this.canvas.style.height = "0px";
      this._layout = { cols, rows, cell: 0, gap };
      this.reflectA11y(cols, rows);
      return;
    }
    const cssH = rows * cell + (rows - 1) * gap;

    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.height = `${cssH}px`;
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const bandColour: Record<Band, string> = {
      nominal: this.colour(bandColorVar("nominal")),
      warning: this.colour(bandColorVar("warning")),
      critical: this.colour(bandColorVar("critical")),
    };
    const empty = this.colour("--_empty");

    // Terminator band (in grid-fraction along the cols axis).
    const hasTerm = this.hasAttribute("terminator");
    const termC = num(this, "terminator", 0);
    const termW = num(this, "terminator-width", 0.35);
    const inShadow = (colFrac: number): boolean => {
      if (!hasTerm) return false;
      // Wrap-around band centred on termC, half-width termW/2.
      let d = Math.abs(colFrac - termC);
      d = Math.min(d, 1 - d); // shortest distance on the wrapped axis
      return d <= termW / 2;
    };

    const r = Math.min(cell, 2.5) * 0.35; // small corner radius
    const cells = this._cells;
    const n = cols * rows;
    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const rowIdx = (i / cols) | 0;
      const x = col * (cell + gap);
      const y = rowIdx * (cell + gap);
      const v = i < cells.length ? cells[i] : NaN;
      const fill = Number.isFinite(v) ? bandColour[bandOf(this, v)] : empty;
      // Dim the cell if it's under the terminator (eclipse) — darker, same hue.
      const colFrac = (col + 0.5) / cols;
      if (inShadow(colFrac)) {
        ctx.globalAlpha = 0.32;
      } else {
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = fill;
      this.roundRect(ctx, x, y, cell, cell, r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Stash layout for click-inversion.
    this._layout = { cols, rows, cell, gap };

    // Highlight outline — a whole plane column, or a single cell.
    const hl = this._highlight;
    if (hl) {
      ctx.strokeStyle = this.colour("--_fg") || "#fff";
      ctx.lineWidth = 1.5;
      if (typeof hl.col === "number" && hl.col >= 0 && hl.col < cols) {
        const x = hl.col * (cell + gap);
        ctx.strokeRect(x - 0.5, -0.5, cell + 1, rows * cell + (rows - 1) * gap + 1);
      }
      if (typeof hl.index === "number" && hl.index >= 0 && hl.index < cols * rows) {
        const c = hl.index % cols;
        const rw = (hl.index / cols) | 0;
        ctx.strokeRect(c * (cell + gap) - 1, rw * (cell + gap) - 1, cell + 2, cell + 2);
      }
    }

    this.reflectA11y(cols, rows);
  }

  private reflectA11y(cols: number, rows: number): void {
    syncHiddenCaption(this.root, this.getAttribute("label"));
    this.grid.setAttribute("aria-label", this.summary(cols, rows));
    this.reflectFocus();
  }

  private summary(cols: number, rows: number): string {
    const cells = this._cells;
    let nWarn = 0, nCrit = 0;
    for (let i = 0; i < cells.length; i++) {
      const band = bandOf(this, cells[i]);
      if (band === "critical") nCrit++;
      else if (band === "warning") nWarn++;
    }
    const lbl = this.getAttribute("label");
    return `${lbl ? lbl + ": " : ""}${cols}×${rows} grid, ${nCrit} critical, ${nWarn} warning${stateNote(this)}`;
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-matrix": TalosMatrix;
  }
}
