import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ICONS, ICON_NAMES, iconSprite, iconSvg, type IconName } from "./icons";
import "./wc/index";

afterEach(() => {
  document.body.innerHTML = "";
});

/** Every absolute coordinate a path visits (relative moves resolved). */
function points(d: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  for (const [, cmd, args] of d.matchAll(/([MLHVAQZmlhvaqz])([^MLHVAQZmlhvaqz]*)/g)) {
    const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const step = C === "A" ? 7 : C === "Q" ? 4 : C === "H" || C === "V" ? 1 : 2;
    if (C === "Z") {
      x = sx;
      y = sy;
      continue;
    }
    for (let i = 0; i < n.length; i += step) {
      if (C === "H") x = rel ? x + n[i] : n[i];
      else if (C === "V") y = rel ? y + n[i] : n[i];
      else if (C === "A") {
        x = rel ? x + n[i + 5] : n[i + 5];
        y = rel ? y + n[i + 6] : n[i + 6];
      } else if (C === "Q") {
        x = rel ? x + n[i + 2] : n[i + 2];
        y = rel ? y + n[i + 3] : n[i + 3];
      } else {
        x = rel ? x + n[i] : n[i];
        y = rel ? y + n[i + 1] : n[i + 1];
      }
      if (C === "M" && i === 0) [sx, sy] = [x, y];
      out.push([x, y]);
    }
  }
  return out;
}

describe("icon set (./icons)", () => {
  test("covers the glyphs talos components need, plus common app actions", () => {
    for (const n of ["close", "chevron-up", "chevron-down", "chevron-left", "chevron-right", "check", "copy", "download", "search", "menu", "external", "warning", "info", "plus", "minus", "trash", "edit", "refresh", "settings", "upload", "link", "sun", "moon"]) {
      expect(ICON_NAMES).toContain(n as IconName);
    }
  });

  test("every glyph stays on the 24 grid with a 2-unit safe margin", () => {
    const off = ICON_NAMES.flatMap((n) => points(ICONS[n]).filter(([x, y]) => x < 2 || y < 2 || x > 22 || y > 22).map((p) => `${n} ${p}`));
    expect(off).toEqual([]);
  });

  test("iconSvg is decorative by default and named with a label; an unknown name throws", () => {
    const deco = iconSvg("close");
    expect(deco).toContain('aria-hidden="true"');
    expect(deco).toContain('stroke="currentColor"');
    expect(deco).toContain(`d="${ICONS.close}"`);
    const named = iconSvg("warning", { label: 'Stale "feed"', size: 16 });
    expect(named).toContain('role="img" aria-label="Stale &quot;feed&quot;"');
    expect(named).toContain('width="16px"');
    expect(() => iconSvg("nope" as IconName)).toThrow(/not in the set/);
  });

  test("the sprite holds one symbol per icon", () => {
    const sprite = iconSprite();
    expect(sprite.match(/<symbol /g)!.length).toBe(ICON_NAMES.length);
    expect(sprite).toContain('id="talos-icon-chevron-down"');
  });

  test("the .talos-link external cue masks the set's own external glyph", () => {
    const css = readFileSync(join(import.meta.dir, "talos-nav.css"), "utf8");
    expect(css).toContain(`path d='${ICONS.external}'`);
  });
});

describe("<talos-icon>", () => {
  test("renders the named glyph, decorative unless labelled, and follows attribute changes", () => {
    document.body.innerHTML = `<talos-icon name="copy"></talos-icon>`;
    const el = document.querySelector("talos-icon")!;
    const path = () => el.shadowRoot!.querySelector("path")!.getAttribute("d");
    expect(path()).toBe(ICONS.copy);
    expect(el.getAttribute("aria-hidden")).toBe("true");
    el.setAttribute("name", "check");
    el.setAttribute("label", "Saved");
    el.setAttribute("size", "20");
    expect(path()).toBe(ICONS.check);
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("Saved");
    expect(el.hasAttribute("aria-hidden")).toBe(false);
    expect((el as HTMLElement).style.getPropertyValue("--_size")).toBe("20px");
    el.setAttribute("name", "unknown");
    expect(path()).toBe("");
  });
});
