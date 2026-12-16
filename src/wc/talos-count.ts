/**
 * <talos-count> — a count badge: the number of unread, pending or failing
 * things, capped at `max` ("99+"), anchored on the corner of an icon or button
 * with `corner`. Zero and no data hide it; the full count and its noun are in
 * the accessible text, the capped figure is what shows.
 *
 *   <button class="talos-button talos-button--ghost" aria-label="Inbox">
 *     ✉ <talos-count value="128" label="unread" corner></talos-count>
 *   </button>
 *
 *   <a class="talos-nav-item" href="/runs">Runs <talos-count value="3" tone="critical"></talos-count></a>
 *
 * Attributes:
 *   value       the count; missing or non-finite is no data (hidden)
 *   max         the highest figure shown before "max+", clamped to MAX_CAP
 *               (default 99) (range 1..9999 step 1)
 *   label       the noun read after the full count ("unread" → "128 unread")
 *   corner      anchor on the parent's top-right corner (the parent becomes the positioning box)
 *   show-zero   show 0 instead of hiding
 *   tone        {"nominal" | "warning" | "critical" | "idle" | "ok" | "warn" | "crit" | "0" | "1" | "2"}
 *               the severity word; absent: neutral, unknown: idle
 *   locale      number locale
 *
 * Property: el.value (mirrors the attribute). Host: data-empty while hidden, data-capped while over max.
 */
import { num, readValue, upgradeProps, writeValue, severityOf } from "./bands";
import { formatNumber } from "./format";
import { elementBase } from "./base";
import { clamp } from "../util";

const DEFAULT_MAX = 99;
const MAX_CAP = 999_999;
const HIDDEN = "position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";

export class TalosCount extends elementBase() {
  static get observedAttributes() {
    return ["value", "max", "label", "show-zero", "tone", "locale"];
  }

  connectedCallback(): void {
    upgradeProps(this, ["value"]);
    this.render();
  }

  attributeChangedCallback(_name: string, old: string | null, value: string | null): void {
    if (this.isConnected && old !== value) this.render();
  }

  get value(): number | null {
    return readValue(this);
  }
  set value(v: number | string | null) {
    writeValue(this, v);
  }

  private render(): void {
    const raw = this.value;
    const n = raw === null ? null : Math.max(0, Math.round(raw));
    const empty = n === null || (n === 0 && !this.hasAttribute("show-zero"));
    const max = clamp(Math.round(num(this, "max", DEFAULT_MAX)), 1, MAX_CAP);
    const capped = n !== null && n > max;
    this.toggleAttribute("data-empty", empty);
    this.toggleAttribute("data-capped", capped);
    const tone = this.getAttribute("tone");
    if (tone) this.setAttribute("data-tone", severityOf(tone));
    else this.removeAttribute("data-tone");
    if (empty) {
      this.replaceChildren();
      return;
    }
    const shown = capped ? `${formatNumber(this, max, { precision: 0 })}+` : formatNumber(this, n!, { precision: 0 });
    const label = this.getAttribute("label");
    const spoken = `${formatNumber(this, n!, { precision: 0 })}${label ? ` ${label}` : ""}`;
    const figure = document.createElement("span");
    figure.setAttribute("aria-hidden", "true");
    figure.textContent = shown;
    const text = document.createElement("span");
    text.setAttribute("style", HIDDEN);
    text.textContent = ` ${spoken}`;
    this.replaceChildren(figure, text);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-count": TalosCount;
  }
}
