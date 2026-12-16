/**
 * <talos-wheel-picker> — roll through values on a scroll-snap wheel: the
 * centred row is the value. A listbox with one selected option, form-associated.
 *
 *   <talos-wheel-picker name="unit" options="s:Seconds,m:Minutes,h:Hours" value="m"></talos-wheel-picker>
 *   <talos-wheel-picker name="qty" min="0" max="50" step="5" value="20" unit="kg"></talos-wheel-picker>
 *
 * Scroll or swipe the wheel and the row that settles in the centre band is
 * selected; a click on a row rolls it to the centre. Rows away from the centre
 * dim, so the value reads at a glance; the centre band is drawn by two
 * hairlines, not by colour alone.
 *
 * Keys (focus on the wheel): ArrowDown/ArrowUp next/previous, PageDown/PageUp
 * five rows, Home/End first/last, a printable character jumps to the next
 * row whose label starts with it.
 *
 * Attributes:
 *   options      comma-separated "value" or "value:Label" tokens; when absent
 *                the rows are the numbers min..max by step
 *   min, max     numeric rows, at most 1000   (default 0 / 10) (range -1000..1000 step 1)
 *   step         numeric row interval         (default 1) (range 0.1..100 step 0.1)
 *   value        the selected row's value (reflects); default the first row
 *   rows         visible rows, odd, 3–9       (default 5) (range 3..9 step 2)
 *   name         form field name
 *   label        accessible name
 *   disabled     no interaction; out of the tab order (flag)
 *   static       roll without smooth scrolling (as under reduced motion) (flag)
 *
 * unit, format, precision, currency and locale shape the numeric row text.
 *
 * Property: el.value (string) — get/set; setting reflects and rolls the wheel.
 * Events:   input, change (native, bubbling) then talos:change — detail = { value }
 *           — fired on a user change.
 * Parts:    wheel (the listbox), item (each row), band (the centre band).
 *
 * Form-associated: submits `name=value`, resets to its first `value` attribute,
 * and a disabled fieldset disables it.
 */
import { motionOff, num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { FORMAT_ATTRS, formatValue } from "./format";
import { parseToggleOptions } from "./parse";
import { snap } from "./slider";

/** Upper bound of numeric rows. */
const MAX_ROWS = 1000;
/** Quiet time after the last scroll event before the centred row is taken. */
const SETTLE_MS = 120;

let seq = 0;

export interface WheelOption {
  value: string;
  label: string;
}

export class TalosWheelPicker extends FormControl {
  static get observedAttributes() {
    return ["options", "min", "max", "step", "value", "rows", "label", "unit", "disabled", "static", ...FORMAT_ATTRS];
  }

  private root: ShadowRoot;
  private wheel: HTMLElement;
  private list: HTMLElement;
  private uid = `talos-wheel-${++seq}`;
  /** The option list key the rows were built from. */
  private built = "";
  /** The value the wheel was last rolled to. */
  private rolled: string | null = null;
  private settle: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_dim: var(--talos-text-tertiary, hsl(0 0% 100% / 0.5));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_row: var(--talos-wheel-row, 2rem);
          --_rows: 5;
          --_cut: var(--talos-chamfer, 14px);
          display: inline-block;
          position: relative;
          min-width: 7rem;
          font-family: var(--talos-font-display, system-ui);
        }
        :host([hidden]) { display: none; }
        .frame {
          position: relative;
          border: 1px solid var(--_edge);
          background: var(--_fill);
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
        }
        .wheel {
          height: calc(var(--_row) * var(--_rows));
          overflow-y: auto;
          scroll-snap-type: y mandatory;
          scrollbar-width: none;
          overscroll-behavior: contain;
          /* Rows fade towards the rim: the centred row is the one in full. */
          mask-image: linear-gradient(transparent, #000 35%, #000 65%, transparent);
        }
        .wheel::-webkit-scrollbar { display: none; }
        .wheel:focus { outline: none; }
        .frame:has(.wheel:focus-visible) { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        .list { padding-block: calc(var(--_row) * (var(--_rows) - 1) / 2); margin: 0; }
        .item {
          height: var(--_row);
          display: flex;
          align-items: center;
          justify-content: center;
          padding-inline: 0.75rem;
          scroll-snap-align: center;
          font-size: calc(0.8rem * var(--talos-type-scale, 1));
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          color: var(--_dim);
          cursor: pointer;
          user-select: none;
        }
        .item[aria-selected="true"] { color: var(--_fg); }
        .band {
          position: absolute;
          inset-inline: 0;
          top: 50%;
          height: var(--_row);
          translate: 0 -50%;
          border-block: 1px solid var(--_edge-strong);
          pointer-events: none;
        }
        .frame[aria-disabled="true"] { opacity: 0.45; }
        .frame[aria-disabled="true"] .item { cursor: not-allowed; }
        @media (forced-colors: active) {
          .frame { border-color: CanvasText; clip-path: none; }
          .band { border-color: Highlight; }
          .item[aria-selected="true"] { color: Highlight; }
          .frame:has(.wheel:focus-visible) { outline-color: CanvasText; }
        }
      </style>
      <div class="frame" part="frame">
        <div class="wheel" part="wheel" role="listbox" tabindex="0"><div class="list"></div></div>
        <div class="band" part="band" aria-hidden="true"></div>
      </div>`;
    this.wheel = this.root.querySelector(".wheel")!;
    this.list = this.root.querySelector(".list")!;
    this.wheel.addEventListener("keydown", this.onKeydown);
    this.wheel.addEventListener("click", this.onClick);
    this.wheel.addEventListener("scroll", this.onScroll, { passive: true });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  disconnectedCallback(): void {
    if (this.settle) clearTimeout(this.settle);
    this.settle = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  get value(): string {
    const options = this.options();
    const raw = this.getAttribute("value");
    return options.find((o) => o.value === raw)?.value ?? this.nearestNumeric(raw) ?? options[0]?.value ?? "";
  }
  set value(v: string) {
    if (v == null || v === "") this.removeAttribute("value");
    else this.setAttribute("value", String(v));
  }

  focus(options?: FocusOptions): void {
    this.wheel.focus(options);
  }

  /** The rows: the `options` tokens, else min..max by step. */
  private options(): WheelOption[] {
    const raw = this.getAttribute("options");
    if (raw) return parseToggleOptions(raw);
    const min = num(this, "min", 0);
    const max = Math.max(min, num(this, "max", 10));
    const step = num(this, "step", 1) > 0 ? num(this, "step", 1) : 1;
    const count = Math.min(MAX_ROWS, Math.floor((max - min) / step + 1e-9) + 1);
    return Array.from({ length: count }, (_, i) => {
      const v = snap(min + i * step, { min, max, step });
      return { value: String(v), label: formatValue(this, v) };
    });
  }

  /** A numeric `value` off the step grid snaps to its row (numeric rows only). */
  private nearestNumeric(raw: string | null): string | null {
    if (this.hasAttribute("options") || raw == null || !Number.isFinite(parseFloat(raw))) return null;
    const min = num(this, "min", 0);
    const step = num(this, "step", 1) > 0 ? num(this, "step", 1) : 1;
    const v = snap(parseFloat(raw), { min, max: Math.max(min, num(this, "max", 10)), step });
    return this.options().some((o) => o.value === String(v)) ? String(v) : null;
  }

  private rowPx(): number {
    return (this.list.firstElementChild as HTMLElement | null)?.offsetHeight || 32;
  }

  private items(): HTMLElement[] {
    return [...this.list.children] as HTMLElement[];
  }

  private indexOf(value: string): number {
    return this.items().findIndex((i) => i.dataset.value === value);
  }

  private onKeydown = (e: KeyboardEvent): void => {
    if (this.isDisabled() || e.altKey || e.ctrlKey || e.metaKey) return;
    const items = this.items();
    if (!items.length) return;
    const i = Math.max(0, this.indexOf(this.value));
    const last = items.length - 1;
    let to: number;
    switch (e.key) {
      case "ArrowDown": to = Math.min(last, i + 1); break;
      case "ArrowUp": to = Math.max(0, i - 1); break;
      case "PageDown": to = Math.min(last, i + 5); break;
      case "PageUp": to = Math.max(0, i - 5); break;
      case "Home": to = 0; break;
      case "End": to = last; break;
      default: {
        if (e.key.length !== 1 || e.key === " ") return;
        const ch = e.key.toLowerCase();
        const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
        const hit = order.find((it) => (it.textContent ?? "").trim().toLowerCase().startsWith(ch));
        if (!hit) return;
        to = items.indexOf(hit);
      }
    }
    e.preventDefault();
    this.commit(items[to].dataset.value!);
  };

  private onClick = (e: MouseEvent): void => {
    const item = (e.target as Element).closest<HTMLElement>(".item");
    if (!item || this.isDisabled()) return;
    this.commit(item.dataset.value!);
  };

  /** After scrolling settles, the centred row is the value. */
  private onScroll = (): void => {
    if (this.settle) clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.settle = null;
      if (this.isDisabled()) return this.roll(this.value, false);
      const items = this.items();
      const i = Math.max(0, Math.min(items.length - 1, Math.round(this.wheel.scrollTop / this.rowPx())));
      if (items[i]) this.commit(items[i].dataset.value!);
    }, SETTLE_MS);
  };

  /** A user change: reflect, roll to it and announce; nothing when unchanged. */
  private commit(value: string): void {
    if (value === this.value) return this.roll(value, true);
    this.value = value;
    fireValueChange(this, { value });
  }

  /** Scroll so the row of `value` sits in the centre band. */
  private roll(value: string, smooth: boolean): void {
    const i = this.indexOf(value);
    if (i < 0) return;
    const top = i * this.rowPx();
    if (Math.abs(this.wheel.scrollTop - top) < 1) return;
    const behavior: ScrollBehavior = smooth && !motionOff(this) ? "smooth" : "auto";
    if (typeof this.wheel.scrollTo === "function") this.wheel.scrollTo({ top, behavior });
    else this.wheel.scrollTop = top;
  }

  protected render(): void {
    const options = this.options();
    const key = options.map((o) => `${o.value}\u0000${o.label}`).join("\u0001");
    if (key !== this.built) {
      this.built = key;
      this.list.replaceChildren(
        ...options.map((o, i) => {
          const item = document.createElement("div");
          item.className = "item";
          item.id = `${this.uid}-${i}`;
          item.setAttribute("part", "item");
          item.setAttribute("role", "option");
          item.dataset.value = o.value;
          item.textContent = o.label;
          return item;
        }),
      );
      this.rolled = null;
    }

    const rows = Math.max(3, Math.min(9, Math.round(num(this, "rows", 5))));
    this.style.setProperty("--_rows", String(rows % 2 ? rows : rows + 1));

    const value = this.value;
    let active: HTMLElement | null = null;
    for (const item of this.items()) {
      const on = item.dataset.value === value;
      item.setAttribute("aria-selected", String(on));
      if (on) active = item;
    }
    if (active) this.wheel.setAttribute("aria-activedescendant", active.id);
    else this.wheel.removeAttribute("aria-activedescendant");
    if (value !== this.rolled) {
      // Smooth only for a change after the first roll: the initial position is instant.
      this.roll(value, this.rolled !== null);
      this.rolled = value;
    }

    const disabled = this.isDisabled();
    this.wheel.tabIndex = disabled ? -1 : 0;
    const frame = this.wheel.parentElement!;
    if (disabled) {
      frame.setAttribute("aria-disabled", "true");
      this.wheel.setAttribute("aria-disabled", "true");
    } else {
      frame.removeAttribute("aria-disabled");
      this.wheel.removeAttribute("aria-disabled");
    }
    const label = this.getAttribute("label");
    if (label) this.wheel.setAttribute("aria-label", label);
    else this.wheel.removeAttribute("aria-label");

    this.setFormValue(value || null);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-wheel-picker": TalosWheelPicker;
  }
}
