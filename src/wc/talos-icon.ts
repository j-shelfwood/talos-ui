/**
 * <talos-icon> — one glyph of the talos icon set (`@j_shelfwood/talos-ui/icons`)
 * in a shadow root. It sizes with the text (1em) and paints in `currentColor`,
 * so it sits in a button or a heading without styling.
 *
 *   <button class="talos-button"><talos-icon name="download"></talos-icon> Export</button>
 *   <talos-icon name="warning" label="Warning"></talos-icon>
 *
 * Attributes (all reactive):
 *   name    {ICONS} an icon of the set (ICON_NAMES); an unknown name renders nothing
 *   label   accessible name; without one the icon is decorative (aria-hidden)
 *   size    edge as a CSS length or px number (default 1em)
 */
import { elementBase } from "./base";
import { ICONS, isIconName } from "../icons";

export class TalosIcon extends elementBase() {
  static get observedAttributes() {
    return ["name", "label", "size"];
  }

  private svg: SVGSVGElement | null = null;

  connectedCallback(): void {
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>
        :host { display: inline-flex; inline-size: var(--_size, 1em); block-size: var(--_size, 1em); vertical-align: -0.125em; flex: none; }
        svg { inline-size: 100%; block-size: 100%; }
      </style><svg part="svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" focusable="false"><path></path></svg>`;
      this.svg = root.querySelector("svg");
    }
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.svg) this.render();
  }

  private render(): void {
    const name = this.getAttribute("name") ?? "";
    this.svg!.querySelector("path")!.setAttribute("d", isIconName(name) ? ICONS[name] : "");
    const size = this.getAttribute("size");
    if (size) this.style.setProperty("--_size", /^\d+(\.\d+)?$/.test(size) ? `${size}px` : size);
    else this.style.removeProperty("--_size");
    const label = this.getAttribute("label");
    if (label) {
      this.setAttribute("role", "img");
      this.setAttribute("aria-label", label);
      this.removeAttribute("aria-hidden");
    } else {
      this.removeAttribute("role");
      this.removeAttribute("aria-label");
      this.setAttribute("aria-hidden", "true");
    }
  }
}
