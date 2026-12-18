/**
 * Real-browser checks for colour theming: the light scheme on a container,
 * brand theming on <html> against tokens-resolve, and the Filament theme.
 * Called from chamfer.ts.
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import type { Page } from "playwright-core";
import { brandChannels, brandInk, hexToRgb } from "../../src/theme";
import { color, fromOklch, type Rgba, scope } from "../../src/tokens-resolve";
import { check } from "./harness";

/** WCAG contrast of two computed `rgb()`/`rgba()` colours, the top one composited over the bottom. */
const contrast = (top: string, bottom: string) => {
  const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const [br, bg, bb] = parse(bottom);
  const [tr, tg, tb, ta = 1] = parse(top);
  const mix = [tr * ta + br * (1 - ta), tg * ta + bg * (1 - ta), tb * ta + bb * (1 - ta)];
  const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const [hi, lo] = [lum(mix), lum([br, bg, bb])].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** [data-talos-scheme="light"] on a container: roles re-derive under it, native controls go light. */
export async function lightSchemeChecks(page: Page) {
  await page.waitForFunction(() => document.getElementById("light-gauge")!.getAttribute("data-band") === "critical");
  const r = await page.evaluate(() => {
    const cs = (id: string) => getComputedStyle(document.getElementById(id)!);
    const readout = document.getElementById("light-gauge")!.shadowRoot!.querySelector('[part~="readout"]')!;
    const probe = document.getElementById("light")!.appendChild(document.createElement("span"));
    probe.style.color = "var(--talos-danger)";
    const danger = getComputedStyle(probe).color;
    probe.remove();
    return {
      section: cs("light").backgroundColor,
      rootSurface: getComputedStyle(document.documentElement).getPropertyValue("--talos-surface-0").trim(),
      panel: cs("light-panel").backgroundColor,
      text: cs("light-text").color,
      tertiary: cs("light-tertiary").color,
      label: cs("light-label").color,
      inputScheme: cs("light-input").colorScheme,
      inputColor: cs("light-input").color,
      inputEdge: cs("light-input").borderBottomColor,
      codeBg: cs("light-code").backgroundColor,
      codeFg: cs("light-code-body").color,
      readout: getComputedStyle(readout).color,
      cue: getComputedStyle(readout, "::before").content,
      danger,
      rootScheme: getComputedStyle(document.documentElement).colorScheme,
    };
  });
  check("light: the container's surface-0 is white while :root stays dark", () => {
    assert.equal(r.section, "rgb(255, 255, 255)");
    assert.equal(r.rootSurface, "hsl(0 0% 0%)");
    assert.equal(r.rootScheme, "dark");
  });
  check("light: panel text and tertiary text clear 4.5:1 on the panel over the surface", () => {
    assert.ok(contrast(r.text, r.section) >= 4.5, `${r.text} on ${r.section}`);
    assert.ok(contrast(r.tertiary, r.section) >= 4.5, `${r.tertiary} on ${r.section}`);
  });
  check("light: a form field renders light-scheme, readable text, a 3:1 edge", () => {
    assert.equal(r.inputScheme, "light");
    assert.ok(contrast(r.inputColor, r.section) >= 4.5, r.inputColor);
    assert.ok(contrast(r.inputEdge, r.section) >= 3, r.inputEdge);
    assert.ok(contrast(r.label, r.section) >= 4.5, r.label);
  });
  check("light: a code block takes the light code tokens", () => {
    assert.notEqual(r.codeBg, "rgb(10, 10, 10)");
    assert.ok(contrast(r.codeFg, r.codeBg) >= 4.5, `${r.codeFg} on ${r.codeBg}`);
  });
  check("light: a critical gauge shows the ■ cue in the light danger colour at 4.5:1", () => {
    assert.match(r.cue, /■/);
    assert.equal(r.readout, r.danger);
    assert.ok(contrast(r.readout, r.section) >= 4.5, `${r.readout} on ${r.section}`);
  });
  await page.locator("#light").screenshot({ path: process.env.TALOS_LIGHT_SHOT || "/tmp/talos-light-scheme.png" });
}

/** A computed colour (`rgb()`, `rgba()`, `oklch()`) as sRGB 0..1, for comparison with the resolver. */
const parseComputed = (v: string): Rgba => {
  const n = (v.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  if (v.startsWith("rgb")) return [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1];
  if (v.startsWith("oklch(")) return fromOklch([n[0], n[1], n[2], n[3] ?? 1]);
  throw new Error(`unparsed computed colour ${v}`);
};

/**
 * Brand theming on <html>, the way a consumer sets it: the browser resolves every
 * color-mix() brand token to a colour, each matches tokens-resolve (what
 * brand-contrast.test.ts measures), an accent consumer and a :root-declared
 * accent alias follow the accent, and the bands do not move. Run for a
 * light-ink and a dark-ink brand, which take different accent shares.
 */
export async function brandChecks(page: Page, brandHex: string) {
  const tokens = ["--talos-brand", "--talos-brand-2", "--talos-brand-hover", "--talos-brand-subtle", "--talos-brand-edge", "--talos-text-on-brand", "--talos-accent", "--talos-code-tag", "--talos-success"];
  const read = (names: string[]) =>
    page.evaluate((names) => {
      const probe = document.body.appendChild(document.createElement("span"));
      const dot = document.body.appendChild(document.createElement("span"));
      dot.className = "talos-dot";
      const out: Record<string, string> = { dot: getComputedStyle(dot).backgroundColor };
      for (const n of names) {
        probe.style.color = "";
        probe.style.color = `var(${n})`;
        out[n] = probe.style.color ? getComputedStyle(probe).color : "";
      }
      probe.remove();
      dot.remove();
      return out;
    }, names);
  const before = await read(["--talos-success"]);
  const ink = brandInk(brandHex);
  await page.evaluate(
    ({ ink, channels }) => {
      const html = document.documentElement;
      html.setAttribute("data-talos-brand", "");
      html.setAttribute("data-talos-brand-ink", ink);
      html.style.setProperty("--talos-brand-hsl", channels);
    },
    { ink, channels: brandChannels(brandHex) },
  );
  const r = await read(tokens);
  const nested = await page.evaluate(() => {
    const box = document.body.appendChild(document.createElement("div"));
    box.setAttribute("data-talos-scheme", "light");
    const probe = box.appendChild(document.createElement("span"));
    const read = (n: string) => ((probe.style.color = `var(${n})`), getComputedStyle(probe).color);
    const out = { accent: read("--talos-accent"), subtle: read("--talos-brand-subtle") };
    box.remove();
    return out;
  });
  await page.evaluate(() => {
    const html = document.documentElement;
    html.removeAttribute("data-talos-brand");
    html.removeAttribute("data-talos-brand-ink");
    html.style.removeProperty("--talos-brand-hsl");
  });
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../src/tokens.css"), "utf8");
  const inkSelectors = ink === "light" ? ['[data-talos-brand][data-talos-brand-ink="light"]'] : [];
  const vars = scope(css, ["[data-talos-brand]", ...inkSelectors]);
  vars.set("--talos-brand-hsl", brandChannels(brandHex));
  const near = (computed: string, want: Rgba) => {
    const got = parseComputed(computed);
    const off = Math.max(...[0, 1, 2].map((i) => Math.abs(got[i] - want[i])));
    assert.ok(off <= 2 / 255, `${computed} vs resolver rgb(${want.slice(0, 3).map((c) => Math.round(c * 255)).join(" ")})`);
  };
  for (const n of tokens.filter((t) => t !== "--talos-code-tag"))
    check(`brand ${brandHex}: ${n} resolves to the colour tokens-resolve measures`, () => {
      assert.match(r[n], /^(rgb|oklch)/, `computed "${r[n]}"`);
      near(r[n], color(vars, vars.get(n)!));
    });
  check(`brand ${brandHex}: the accent is the brand mixed toward the foreground, not the raw brand`, () => assert.notEqual(r["--talos-accent"], r["--talos-brand"]));
  check(`brand ${brandHex}: .talos-dot (an accent consumer) paints the accent`, () => assert.equal(r.dot, r["--talos-accent"]));
  check(`brand ${brandHex}: --talos-code-tag (a :root alias of the accent) follows the accent`, () => assert.equal(r["--talos-code-tag"], r["--talos-accent"]));
  const light = scope(css, ['[data-talos-scheme="light"]', "[data-talos-brand]", ...inkSelectors]);
  light.set("--talos-brand-hsl", brandChannels(brandHex));
  check(`brand ${brandHex}: a light container mixes the accent with its own scheme's share`, () => near(nested.accent, color(light, light.get("--talos-accent")!)));
  check(`brand ${brandHex}: a light container derives brand-subtle from its own surface-0`, () => near(nested.subtle, color(light, light.get("--talos-brand-subtle")!)));
  check(`brand ${brandHex}: the success band does not move`, () => assert.equal(r["--talos-success"], before["--talos-success"]));
}

/** src/filament/theme.css on a Filament 5 stand-in (filament.html): primary follows
 *  the brand over Filament's unlayered :root palette, and the scheme follows `.dark`. */
export async function filamentChecks(page: Page) {
  await page.goto(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "filament.html")).href);
  const read = () =>
    page.evaluate(() => {
      const cs = (id: string) => getComputedStyle(document.getElementById(id)!);
      const probe = document.body.appendChild(document.createElement("span"));
      probe.style.color = "var(--primary-600)";
      const primary = getComputedStyle(probe).color;
      probe.style.color = "var(--talos-accent)";
      const accent = getComputedStyle(probe).color;
      probe.remove();
      return {
        scheme: getComputedStyle(document.documentElement).colorScheme,
        rootPrimary: getComputedStyle(document.documentElement).getPropertyValue("--primary-600").trim(),
        primary, accent,
        body: getComputedStyle(document.body).backgroundColor,
        btn: cs("fi-btn").backgroundColor,
        ink: cs("fi-btn").color,
        radius: cs("fi-section").borderTopRightRadius,
        clip: cs("fi-section").clipPath,
        inputClip: cs("fi-input").clipPath,
        btnClip: cs("fi-btn").clipPath,
      };
    });
  const brand = hexToRgb("#003b73").map((c) => Math.round(c * 255));
  const light = await read();
  check("filament: without .dark the panel is the talos light scheme (white surface-0, light color-scheme)", () => {
    assert.equal(light.body, "rgb(255, 255, 255)");
    assert.equal(light.scheme, "light");
  });
  check("filament: the primary button fills with the brand, not Filament's :root palette", () => {
    assert.ok(light.rootPrimary.startsWith("oklch(0.511"), light.rootPrimary);
    assert.equal(light.btn, `rgb(${brand.join(", ")})`);
    assert.equal(light.primary, light.btn);
  });
  check("filament: the primary button ink is the brand ink (light on #003b73)", () => assert.equal(light.ink, "rgb(255, 255, 255)"));
  check("filament: sections and inputs are square and unclipped (their dropdowns hang outside), buttons chamfered", () => {
    assert.equal(light.radius, "0px");
    assert.equal(light.clip, "none");
    assert.equal(light.inputClip, "none");
    assert.match(light.btnClip, /^polygon\(/);
  });
  check("filament: in the light scheme the accent is the brand mixed to clear 4.5:1 on white", () => {
    const accent = `rgb(${parseComputed(light.accent).slice(0, 3).map((c) => Math.round(c * 255)).join(", ")})`;
    assert.notEqual(accent, light.btn);
    assert.ok(contrast(accent, light.body) >= 4.5, `${light.accent} on ${light.body}`);
  });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  const dark = await read();
  check("filament: .dark switches the panel to the talos dark scheme", () => {
    assert.equal(dark.body, "rgb(0, 0, 0)");
    assert.equal(dark.scheme, "dark");
    assert.equal(dark.btn, light.btn);
  });
  await page.evaluate(() => {
    const html = document.documentElement;
    html.removeAttribute("data-talos-brand");
    html.removeAttribute("data-talos-brand-ink");
  });
  const plain = await read();
  check("filament: without a brand, primary is the talos accent", () => assert.equal(plain.btn, plain.accent));
}
