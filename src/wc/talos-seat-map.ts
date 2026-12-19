/**
 * <talos-seat-map> — choose seats: a grid of seats (rows A, B, … and numbered
 * columns, with aisles) where each seat is available, taken or selected, on
 * the WAI-ARIA APG grid pattern, as a form control whose value is the
 * selected seats.
 *
 *   <form>
 *     <talos-seat-map name="seats" rows="8" cols="10" aisles="3 7" taken="A4 C5 C6"
 *                     max="4" pairs label="Briefing room" front="Screen"></talos-seat-map>
 *   </form>
 *
 * A seat is named by its row letter and column number ("C5"). With `pairs`,
 * seats come in twos from the left of each block between aisles; a press on
 * one also takes its partner when that is free, and releases both.
 *
 * Keys (one tab stop on the grid): arrows move between seats (aisles are
 * skipped), Home/End the ends of the row, Ctrl+Home/Ctrl+End the first / last
 * seat, Space or Enter selects or releases the focused seat.
 *
 * Attributes:
 *   rows, cols    grid size, 1..MAX_ROWS by 1..MAX_COLS (default 6 / 8)
 *                 (range 1..26 step 1)
 *   aisles        column numbers an aisle follows ("3 7")
 *   taken         seats that cannot be chosen, space separated
 *   value         the selected seats, space separated (reflects)
 *   max           most seats selectable at once  (range 1..20 step 1)
 *   pairs         select seats two at a time (flag)
 *   label         caption and accessible name
 *   front         the caption at the front of the room ("Screen", "Stage")
 *   name          form field name; submits the selected seats
 *   disabled      no selection; out of the tab order (flag)
 *   required      no seat selected is invalid (valueMissing) (flag)
 *
 * state, updated-at and stale-after carry the data state of the availability (state.ts).
 *
 * Property: el.value (string[]) — get/set; setting reflects to the attribute.
 * Events:   input, change (native, bubbling) then talos:change — detail =
 *           { value, seat, selected } — on a user change.
 * Parts:    caption, front, grid, seat, row-label, col-label, summary.
 * Form:     submits one `name=seat` entry per selected seat.
 */
import { cutCss } from "./chamfer";
import { upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { STATE_ATTRS, releaseState, stateNote, syncState } from "./state";
import { clamp } from "../util";

export const MAX_ROWS = 26;
export const MAX_COLS = 60;

export interface SeatChangeDetail {
  value: string[];
  seat: string;
  selected: boolean;
}

const rowName = (r: number) => String.fromCharCode(65 + r);
const seatId = (r: number, c: number) => `${rowName(r)}${c + 1}`;
const list = (raw: string | null) => (raw ?? "").toUpperCase().split(/[\s,]+/).filter(Boolean);

export class TalosSeatMap extends FormControl {
  static get observedAttributes() {
    return ["rows", "cols", "aisles", "taken", "value", "max", "pairs", "label", "front", "disabled", "required", ...STATE_ATTRS];
  }

  private root: ShadowRoot;
  private grid: HTMLElement;
  private caption: HTMLElement;
  private front: HTMLElement;
  private summary: HTMLElement;
  private live: HTMLElement;
  private focusRow = 0;
  private focusCol = 0;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_seat: 1.75rem;
          --_gap: 0.25rem;
          display: inline-block;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-text-primary, #e7e9ec);
        }
        :host([hidden]) { display: none; }
        .caption, .summary {
          font-size: calc(0.62rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-muted-foreground, hsl(0 0% 60%));
        }
        .caption:empty { display: none; }
        .summary { margin-top: 0.5rem; letter-spacing: var(--talos-tracking-hud-tight, 0.08em); font-variant-numeric: tabular-nums; }
        .front {
          margin: 0.5rem 0 0.75rem calc(var(--_seat) + var(--_gap));
          padding-top: 0.2rem;
          border-top: 2px solid var(--talos-edge-strong, hsl(0 0% 100% / 0.55));
          text-align: center;
          font-size: calc(0.58rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud, 0.18em);
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
        }
        .front:empty { display: none; }
        .grid { display: grid; gap: var(--_gap); outline: none; }
        .row { display: contents; }
        .label {
          display: grid;
          place-items: center;
          width: var(--_seat);
          height: var(--_seat);
          font-size: calc(0.6rem * var(--talos-type-scale, 1));
          font-variant-numeric: tabular-nums;
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
        }
        .seat {
          --_cut: 5px;
          box-sizing: border-box;
          width: var(--_seat);
          height: var(--_seat);
          display: grid;
          place-items: center;
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.36));
          border: 1px solid var(--_edge);
          background-color: var(--talos-surface-1, hsl(0 0% 7%));
          ${cutCss("br")}
          font-size: calc(0.55rem * var(--talos-type-scale, 1));
          color: transparent;
          cursor: pointer;
          user-select: none;
        }
        .seat:hover { --_edge: var(--talos-foreground, #fff); color: var(--talos-text-secondary, hsl(0 0% 62%)); }
        .seat[aria-selected="true"] { background-color: var(--talos-foreground, #fff); --_edge: var(--talos-foreground, #fff); color: var(--talos-background, #000); }
        .seat[aria-disabled="true"] {
          cursor: not-allowed;
          --_edge: var(--talos-edge-subtle, hsl(0 0% 100% / 0.12));
          background-image: var(--_cut-lines), repeating-linear-gradient(135deg, hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.14) 0 1px, transparent 1px 4px);
          background-size: var(--_cut) var(--_cut), auto;
          background-repeat: no-repeat, repeat;
          color: var(--talos-text-tertiary, hsl(0 0% 52%));
        }
        .seat[aria-disabled="true"]::before { content: "\\2715"; }
        .seat:focus { outline: none; }
        .seat:focus-visible { box-shadow: 0 0 0 2px var(--talos-background, #000), 0 0 0 3px var(--talos-focus-ring, #fff); clip-path: none; }
        .aisle { width: calc(var(--_seat) * 0.6); }
        :host([disabled]) .grid, :host([data-form-disabled]) .grid { opacity: 0.5; pointer-events: none; }
        .live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        @media (forced-colors: active) {
          .seat { border-color: ButtonText; }
          .seat[aria-selected="true"] { background: Highlight; border-color: Highlight; color: HighlightText; forced-color-adjust: none; }
          .seat[aria-disabled="true"] { border-color: GrayText; color: GrayText; background-image: none; }
          .seat:focus-visible { outline: 2px solid Highlight; }
        }
      </style>
      <div class="caption" part="caption"></div>
      <div class="front" part="front" aria-hidden="true"></div>
      <div class="grid" part="grid" role="grid"></div>
      <div class="summary" part="summary" aria-hidden="true"></div>
      <div class="live" aria-live="polite"></div>`;
    this.grid = this.root.querySelector(".grid")!;
    this.caption = this.root.querySelector(".caption")!;
    this.front = this.root.querySelector(".front")!;
    this.summary = this.root.querySelector(".summary")!;
    this.live = this.root.querySelector(".live")!;
    this.grid.addEventListener("click", this.onClick);
    this.grid.addEventListener("keydown", this.onKeydown);
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  disconnectedCallback(): void {
    releaseState(this);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  private size(): { rows: number; cols: number } {
    const n = (a: string, d: number, max: number) => clamp(Math.trunc(Number(this.getAttribute(a) ?? d)) || d, 1, max);
    return { rows: n("rows", 6, MAX_ROWS), cols: n("cols", 8, MAX_COLS) };
  }

  private exists(id: string): boolean {
    const m = /^([A-Z])(\d+)$/.exec(id);
    if (!m) return false;
    const { rows, cols } = this.size();
    const r = m[1].charCodeAt(0) - 65;
    const c = Number(m[2]) - 1;
    return r >= 0 && r < rows && c >= 0 && c < cols;
  }

  private taken(): Set<string> {
    return new Set(list(this.getAttribute("taken")));
  }

  /** The selected seats, in grid order; taken or missing seats are never selected. */
  get value(): string[] {
    const taken = this.taken();
    const seen = new Set<string>();
    for (const id of list(this.getAttribute("value"))) if (this.exists(id) && !taken.has(id)) seen.add(id);
    const order = (id: string) => (id.charCodeAt(0) - 65) * 1000 + Number(id.slice(1));
    return [...seen].sort((a, b) => order(a) - order(b));
  }
  set value(v: string[] | string | number | null) {
    const ids = Array.isArray(v) ? v : list(v === null || v === undefined ? "" : String(v));
    if (ids.length) this.setAttribute("value", ids.join(" ").toUpperCase());
    else this.removeAttribute("value");
  }

  private aisles(): Set<number> {
    return new Set(list(this.getAttribute("aisles")).map(Number).filter(Number.isFinite));
  }

  /** The partner of seat (r, c) under `pairs`: blocks between aisles, paired from their left edge. */
  private partner(r: number, c: number): string | null {
    if (!this.hasAttribute("pairs")) return null;
    const { cols } = this.size();
    const aisles = this.aisles();
    let start = 0;
    for (let k = 0; k < c; k++) if (aisles.has(k + 1)) start = k + 1;
    const other = (c - start) % 2 === 0 ? c + 1 : c - 1;
    if (other < 0 || other >= cols) return null;
    // The partner must sit in the same block.
    if (other > c && aisles.has(c + 1)) return null;
    if (other < c && aisles.has(other + 1)) return null;
    return seatId(r, other);
  }

  private toggle(r: number, c: number): void {
    if (this.isDisabled()) return;
    const id = seatId(r, c);
    const taken = this.taken();
    if (taken.has(id)) {
      this.live.textContent = `${id} is taken`;
      return;
    }
    const selected = new Set(this.value);
    const mate = this.partner(r, c);
    const group = [id, ...(mate && !taken.has(mate) ? [mate] : [])];
    const on = !selected.has(id);
    if (on) {
      const max = Number(this.getAttribute("max"));
      const adding = group.filter((s) => !selected.has(s));
      if (Number.isFinite(max) && max > 0 && selected.size + adding.length > max) {
        // A pair that would overflow the limit still takes the one seat pressed, when that fits.
        if (selected.size + 1 > max) {
          this.live.textContent = `Limit of ${max} seats reached`;
          return;
        }
        group.splice(1);
      }
      for (const s of group) selected.add(s);
    } else {
      for (const s of group) selected.delete(s);
    }
    this.value = [...selected];
    const value = this.value;
    this.live.textContent = `${group.join(" and ")} ${on ? "selected" : "released"}, ${value.length} selected`;
    fireValueChange<SeatChangeDetail>(this, { value, seat: id, selected: on });
  }

  private cellAt(r: number, c: number): HTMLElement | null {
    return this.grid.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`);
  }

  private onClick = (e: MouseEvent): void => {
    const cell = (e.target as Element).closest<HTMLElement>(".seat");
    if (!cell) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    this.focusRow = r;
    this.focusCol = c;
    this.toggle(r, c);
    this.cellAt(r, c)?.focus();
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.metaKey) return;
    const { rows, cols } = this.size();
    let r = this.focusRow;
    let c = this.focusCol;
    switch (e.key) {
      case "ArrowRight": c = Math.min(cols - 1, c + 1); break;
      case "ArrowLeft": c = Math.max(0, c - 1); break;
      case "ArrowDown": r = Math.min(rows - 1, r + 1); break;
      case "ArrowUp": r = Math.max(0, r - 1); break;
      case "Home": c = 0; if (e.ctrlKey) r = 0; break;
      case "End": c = cols - 1; if (e.ctrlKey) r = rows - 1; break;
      case " ":
      case "Enter":
        e.preventDefault();
        this.toggle(r, c);
        this.cellAt(r, c)?.focus();
        return;
      default: return;
    }
    e.preventDefault();
    this.focusRow = r;
    this.focusCol = c;
    this.syncTabStop();
    this.cellAt(r, c)?.focus();
  };

  private syncTabStop(): void {
    for (const s of this.grid.querySelectorAll<HTMLElement>(".seat")) {
      s.tabIndex = Number(s.dataset.r) === this.focusRow && Number(s.dataset.c) === this.focusCol && !this.isDisabled() ? 0 : -1;
    }
  }

  protected render(): void {
    const { rows, cols } = this.size();
    this.focusRow = Math.min(this.focusRow, rows - 1);
    this.focusCol = Math.min(this.focusCol, cols - 1);
    const aisles = this.aisles();
    const taken = this.taken();
    const value = this.value;
    const chosen = new Set(value);
    syncState(this, this.root, { hasData: true, rerender: () => this.render() });

    const label = this.getAttribute("label");
    this.caption.textContent = label ?? "";
    this.front.textContent = this.getAttribute("front") ?? "";
    const tracks = [`var(--_seat)`];
    for (let c = 0; c < cols; c++) {
      tracks.push("var(--_seat)");
      if (aisles.has(c + 1) && c < cols - 1) tracks.push("calc(var(--_seat) * 0.5)");
    }
    this.grid.style.gridTemplateColumns = tracks.join(" ");

    const frag = document.createDocumentFragment();
    const head = document.createElement("div");
    head.className = "row";
    head.setAttribute("role", "row");
    const corner = document.createElement("span");
    corner.className = "label";
    corner.setAttribute("role", "columnheader");
    corner.setAttribute("aria-label", "Row");
    head.append(corner);
    for (let c = 0; c < cols; c++) {
      const h = Object.assign(document.createElement("span"), { className: "label", textContent: String(c + 1) });
      h.setAttribute("role", "columnheader");
      h.setAttribute("part", "col-label");
      head.append(h);
      if (aisles.has(c + 1) && c < cols - 1) head.append(Object.assign(document.createElement("span"), { className: "aisle" }));
    }
    frag.append(head);
    for (let r = 0; r < rows; r++) {
      const row = document.createElement("div");
      row.className = "row";
      row.setAttribute("role", "row");
      const rh = Object.assign(document.createElement("span"), { className: "label", textContent: rowName(r) });
      rh.setAttribute("role", "rowheader");
      rh.setAttribute("part", "row-label");
      row.append(rh);
      for (let c = 0; c < cols; c++) {
        const id = seatId(r, c);
        const seat = document.createElement("span");
        seat.className = "seat";
        seat.setAttribute("part", "seat");
        seat.setAttribute("role", "gridcell");
        seat.dataset.r = String(r);
        seat.dataset.c = String(c);
        seat.dataset.seat = id;
        const isTaken = taken.has(id);
        seat.textContent = isTaken ? "" : String(c + 1);
        seat.setAttribute("aria-label", `${id}${isTaken ? ", taken" : ""}`);
        seat.setAttribute("aria-selected", String(chosen.has(id)));
        if (isTaken) seat.setAttribute("aria-disabled", "true");
        row.append(seat);
        if (aisles.has(c + 1) && c < cols - 1) row.append(Object.assign(document.createElement("span"), { className: "aisle" }));
      }
      frag.append(row);
    }
    const hadFocus = this.grid.contains(this.root.activeElement);
    this.grid.replaceChildren(frag);
    this.syncTabStop();
    if (hadFocus) this.cellAt(this.focusRow, this.focusCol)?.focus({ preventScroll: true });

    const disabled = this.isDisabled();
    this.toggleAttribute("data-form-disabled", this.formDisabled);
    this.grid.setAttribute("aria-label", label ?? "Seats");
    this.grid.setAttribute("aria-multiselectable", "true");
    if (disabled) this.grid.setAttribute("aria-disabled", "true");
    else this.grid.removeAttribute("aria-disabled");
    const free = rows * cols - [...taken].filter((id) => this.exists(id)).length;
    const summary = `${value.length} selected · ${free - value.length} free · ${rows * cols} seats`;
    this.summary.textContent = summary;
    this.grid.setAttribute("aria-description", `${value.length ? `Selected ${value.join(", ")}. ` : ""}${free - value.length} free of ${rows * cols}${stateNote(this)}`);

    const name = this.name;
    if (value.length && name) {
      const fd = new FormData();
      for (const id of value) fd.append(name, id);
      this.setFormValue(fd, value.join(" "));
    } else {
      this.setFormValue(value.length ? value.join(" ") : null);
    }
    const missing = this.hasAttribute("required") && value.length === 0;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please choose a seat." : "", this.cellAt(this.focusRow, this.focusCol) ?? undefined);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-seat-map": TalosSeatMap;
  }
}
