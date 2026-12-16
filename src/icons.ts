/**
 * @j_shelfwood/talos-ui/icons — the talos icon set. Drawn on a 24-unit grid
 * with a 1.5 stroke in `currentColor`, square caps and mitred joins; framed
 * glyphs carry the chamfer of the panels (top-right and bottom-left cut).
 * Pure strings, no DOM: safe in SSR, build scripts and server templates.
 *
 *   import { iconSvg, iconSprite, ICON_NAMES } from "@j_shelfwood/talos-ui/icons";
 *   el.innerHTML = iconSvg("close", { label: "Close" });
 *   // or one sprite per page, then <svg><use href="#talos-icon-close"/></svg>
 *   document.body.insertAdjacentHTML("afterbegin", iconSprite());
 *
 * `<talos-icon name="close">` renders one in a shadow root.
 */
import { esc } from "./util";

/** Path data per icon, on the 24 grid. Every stroke is inherited from the <svg>. */
export const ICONS = {
  close: "M6 6 18 18M18 6 6 18",
  check: "M4 12.5 9.5 18 20 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  "chevron-up": "M6 15l6-6 6 6",
  "chevron-down": "M6 9l6 6 6-6",
  "chevron-left": "M15 6l-6 6 6 6",
  "chevron-right": "M9 6l6 6-6 6",
  "arrow-up": "M12 20V4M6 10l6-6 6 6",
  "arrow-down": "M12 4v16M6 14l6 6 6-6",
  "arrow-left": "M20 12H4M10 6l-6 6 6 6",
  "arrow-right": "M4 12h16M14 6l6 6-6 6",
  menu: "M4 7h16M4 12h16M4 17h10",
  more: "M5 11h2v2H5zM11 11h2v2h-2zM17 11h2v2h-2z",
  search: "M16.5 10.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0zM15 15l5 5",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  copy: "M9 9h8l3 3v8h-8l-3-3zM9 15H6l-2-2V4h8l3 3v2",
  download: "M12 4v11M7 10l5 5 5-5M4 17v3h16v-3",
  upload: "M12 15V4M7 9l5-5 5 5M4 17v3h16v-3",
  external: "M11 5H5v11l3 3h11v-6M14 4h6v6M20 4l-9 9",
  link: "M10 14l4-4M9 11l-3 3a2.83 2.83 0 0 0 4 4l3-3M15 13l3-3a2.83 2.83 0 0 0-4-4l-3 3",
  info: "M4 4h13l3 3v13H7l-3-3zM12 11v6M12 7v1.5",
  warning: "M12 3l10 17H2zM12 9v5M12 16.5V18",
  alert: "M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 7.5v6M12 15.5V17",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  refresh: "M19 12a7 7 0 1 1-2.05-4.95M17 3v4h-4",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 5h4v4h-4zM7 15h4v4H7z",
  eye: "M2 12Q12 2 22 12Q12 22 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  "eye-off": "M2 12Q12 2 22 12Q12 22 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM4 4l16 16",
  lock: "M5 11h11l3 3v7H8l-3-3zM8 11V7a4 4 0 0 1 8 0v4",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  home: "M3 11l9-8 9 8M5 9v12h14V9M10 21v-6h4v6",
  bell: "M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21h4",
  calendar: "M3 5h15l3 3v13H6l-3-3zM3 10h18M8 3v4M16 3v4",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 3",
  play: "M7 4v16l13-8z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
} as const;

export type IconName = keyof typeof ICONS;

/** Every icon name, in set order. */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconOptions {
  /** Edge in CSS px or any length. Default "1em" (follows the text). */
  size?: number | string;
  /** Accessible name. Without one the icon is decorative (aria-hidden). */
  label?: string;
  /** Extra class names on the <svg>. */
  class?: string;
}

const ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter"';

/** Whether `name` is in the set. */
export const isIconName = (name: string): name is IconName => Object.prototype.hasOwnProperty.call(ICONS, name);

/** One icon as an inline `<svg>` string. Throws on a name outside the set. */
export function iconSvg(name: IconName, opts: IconOptions = {}): string {
  if (!isIconName(name)) throw new Error(`talos icon not in the set: ${name}`);
  const size = typeof opts.size === "number" ? `${opts.size}px` : (opts.size ?? "1em");
  const a11y = opts.label ? `role="img" aria-label="${esc(opts.label)}"` : 'aria-hidden="true"';
  const cls = `talos-icon${opts.class ? ` ${esc(opts.class)}` : ""}`;
  return `<svg class="${cls}" width="${size}" height="${size}" ${ATTRS} ${a11y} focusable="false"><path d="${ICONS[name]}"/></svg>`;
}

/**
 * Every icon as a hidden sprite of `<symbol id="talos-icon-<name>">`. Insert
 * once per page and reference with `<svg><use href="#talos-icon-close"/></svg>`.
 */
export function iconSprite(): string {
  const symbols = ICON_NAMES.map((n) => `<symbol id="talos-icon-${n}" ${ATTRS}><path d="${ICONS[n]}"/></symbol>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${symbols}</svg>`;
}
