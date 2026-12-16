import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import "./index";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BAND_CUE_CSS, BAND_GLYPH, bandCue } from "./bands";

/**
 * WCAG 1.4.1: warning and critical must read without colour. The host carries
 * data-band, and the shadow CSS turns it into a glyph before the readout
 * (▲ / ■), a glyph in a `part="cue"` element, a glyph in the spark gutter, or
 * a led shape; SVG text (percentile, orbital) leads with the glyph itself.
 */

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  frames.flush(3);
  return document.body.firstElementChild as HTMLElement;
}
const css = (el: HTMLElement) =>
  [...el.shadowRoot!.querySelectorAll("style")].map((s) => s.textContent).join("\n");

/** How an instrument shows its band without colour. */
type Cue = "readout" | "part" | "text" | "gutter" | "shape";

/**
 * Every instrument that calls emitBand, with markup that puts it in the
 * critical band and the cue it shows there. The derived-list test below fails
 * when an instrument calls emitBand and has no row here.
 */
const CUES: Record<string, { html: string; cue: Cue; setup?: (el: HTMLElement) => void }> = {
  "talos-gauge": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-arc-picker": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-meter": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-readout": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-stat": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-trend": { html: `data="10 50 95" warn="70" crit="90"`, cue: "readout" },
  "talos-chart": { html: `data="10 50 95" warn="70" crit="90"`, cue: "readout" },
  "talos-stat-chart": { html: `data="10 50 95" warn="70" crit="90"`, cue: "readout" },
  "talos-range": { html: `value="120" low="40" high="60"`, cue: "readout" },
  "talos-compass": { html: `heading="120" target="0" warn="20" crit="90"`, cue: "readout" },
  "talos-dots": { html: `value="7" total="8" warn="4" crit="6"`, cue: "part" },
  "talos-flow": { html: `rate="95" warn="70" crit="90"`, cue: "part" },
  "talos-percentile": { html: `p50="20" p90="60" p99="95" warn="70" crit="90"`, cue: "text" },
  "talos-orbital": {
    html: ``,
    cue: "text",
    setup: (el) => {
      (el as unknown as { nodes: unknown[] }).nodes = [{ id: "db", ring: 1, value: 95, load: 0.5, rate: 0, label: "DB" }];
    },
  },
  "talos-spark": { html: `data="10 95" crit="90"`, cue: "gutter" },
  "talos-led": { html: `value="95" warn="70" crit="90"`, cue: "shape" },
  "talos-share": { html: `value="95" warn="70" crit="90"`, cue: "readout" },
  "talos-journey": {
    html: `current="0"`,
    cue: "text",
    setup: (el) => {
      (el as unknown as { stages: unknown[] }).stages = [{ label: "Held at customs", severity: "critical" }, { label: "Delivered" }];
    },
  },
  "talos-waterfall": {
    html: `warn="70" crit="90"`,
    cue: "readout",
    setup: (el) => {
      (el as unknown as { items: unknown[] }).items = [{ label: "a", value: 60 }, { label: "b", value: 35 }];
    },
  },
};

/** The instruments whose source calls emitBand, read from src/wc. */
function bandEmitters(): string[] {
  const dir = dirname(fileURLToPath(import.meta.url));
  return readdirSync(dir)
    .filter((f) => /^talos-[\w-]+\.ts$/.test(f) && !f.endsWith(".test.ts"))
    .filter((f) => readFileSync(join(dir, f), "utf8").includes("emitBand("))
    .map((f) => f.slice(0, -3))
    .sort();
}

const READOUTS: [string, string][] = [
  ["talos-gauge", `value="95" warn="70" crit="90"`],
  ["talos-meter", `value="95" warn="70" crit="90"`],
  ["talos-readout", `value="95" warn="70" crit="90"`],
  ["talos-stat", `value="95" warn="70" crit="90"`],
  ["talos-trend", `data="10 50 95" warn="70" crit="90"`],
];

describe("band cue", () => {
  test("the shared cue maps warning to ▲ and critical to ■ before the readout", () => {
    expect(BAND_CUE_CSS).toContain(`:host([data-band="warning"]) { --_cue: "\\25B2";`);
    expect(BAND_CUE_CSS).toContain(`:host([data-band="critical"]) { --_cue: "\\25A0";`);
    expect(BAND_CUE_CSS).toMatch(/\[part~="readout"\], \[part~="num"\]\)::before \{\s*content: var\(--_cue\);/);
  });

  test("every instrument that emits a band has a non-colour cue", () => {
    expect(bandEmitters().length).toBeGreaterThan(10);
    expect(Object.keys(CUES).sort()).toEqual(bandEmitters());
  });

  test.each(Object.entries(CUES))("%s shows its critical band without colour", (tag, { html, cue, setup }) => {
    const el = mount(`<${tag} ${html}></${tag}>`);
    if (setup) {
      setup(el);
      frames.flush(3);
    }
    expect(el.getAttribute("data-band")).toBe("critical");
    const root = el.shadowRoot!;
    if (cue === "readout" || cue === "part") {
      expect(css(el)).toContain(BAND_CUE_CSS.trim());
      const part = cue === "readout" ? '[part~="readout"], [part~="num"]' : '[part~="cue"]';
      expect(root.querySelector(part)).not.toBeNull();
    } else if (cue === "text") {
      expect(root.textContent).toContain(bandCue("critical"));
    } else if (cue === "gutter") {
      expect(css(el)).toMatch(/:host\(\[data-band\]\)::after \{\s*content: var\(--_cue\);/);
    } else {
      expect(css(el)).toContain(`:host([data-band="critical"]) .dot { border-radius: 0;`);
    }
  });

  test("bandCue leads with the glyph and is empty without a band", () => {
    expect(bandCue("warning")).toBe(`${BAND_GLYPH.warning} `);
    expect(bandCue("critical")).toBe(`${BAND_GLYPH.critical} `);
    expect(bandCue("nominal")).toBe("");
    expect(bandCue(null)).toBe("");
  });

  test("a nominal percentile p99 label has no glyph; a warning one has ▲", () => {
    const el = mount(`<talos-percentile p50="20" p99="50" warn="70" crit="90"></talos-percentile>`);
    expect(el.shadowRoot!.querySelector(".lbl.p99")!.textContent).toBe("p99 50");
    el.setAttribute("p99", "75");
    frames.flush(3);
    expect(el.shadowRoot!.querySelector(".lbl.p99")!.textContent).toBe("\u25B2 p99 75");
    expect(el.getAttribute("aria-label")).not.toContain("\u25B2");
  });

  test("orbital prefixes each banded node label and the core label", () => {
    const el = mount(`<talos-orbital></talos-orbital>`);
    (el as unknown as { nodes: unknown[] }).nodes = [
      { id: "a", ring: 1, value: 10, load: 0.2, rate: 0, label: "OK" },
      { id: "b", ring: 1, value: 80, load: 0.2, rate: 0, label: "WARM" },
    ];
    frames.flush(3);
    const labels = [...el.shadowRoot!.querySelectorAll(".node .label")].map((l) => l.textContent);
    expect(labels.sort()).toEqual(["OK", "\u25B2 WARM"]);
    expect(el.shadowRoot!.querySelector(".core-label")!.textContent).toBe("\u25B2 CORE");
  });

  test("flow places its cue on the path midpoint, curve included", async () => {
    const el = mount(`<talos-flow rate="95" crit="90" width="200" height="40" x1="0" y1="20" x2="100" y2="20"></talos-flow>`);
    const cue = el.shadowRoot!.querySelector('[part~="cue"]') as HTMLElement;
    expect([cue.style.left, cue.style.top]).toEqual(["25.00%", "50.00%"]);
    el.setAttribute("curve", "16");
    await settle();
    expect([cue.style.left, cue.style.top]).toEqual(["25.00%", "30.00%"]);
  });

  test.each(["talos-dots", "talos-flow"])("%s hides its cue part while there is no band", (tag) => {
    const el = mount(`<${tag}></${tag}>`);
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(BAND_CUE_CSS).toContain(`:host(:not([data-band])) [part~="cue"] { display: none; }`);
  });

  test.each(READOUTS)("%s at a critical value carries the cue on its readout", (tag, attrs) => {
    const el = mount(`<${tag} ${attrs}></${tag}>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect(css(el)).toContain(BAND_CUE_CSS.trim());
    expect(el.shadowRoot!.querySelector('[part~="readout"], [part~="num"]')).not.toBeNull();
  });

  test.each(READOUTS)("%s at a nominal value has no cue", (tag, attrs) => {
    const el = mount(`<${tag} ${attrs.replace(/95"/, '5"')}></${tag}>`);
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("a value going back to no data drops the cue", async () => {
    const el = mount(`<talos-gauge value="95" crit="90"></talos-gauge>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    el.removeAttribute("value");
    await settle();
    frames.flush(3);
    expect(el.hasAttribute("data-band")).toBe(false);
  });

  test("spark puts the glyph in a right gutter", () => {
    const el = mount(`<talos-spark data="10 95" crit="90"></talos-spark>`);
    expect(el.getAttribute("data-band")).toBe("critical");
    expect(css(el)).toMatch(/:host\(\[data-band\]\)::after \{\s*content: var\(--_cue\);/);
  });

  test.each([
    [`value="95" warn="70" crit="90"`, "critical"],
    [`state="crit"`, "critical"],
    [`state="warn"`, "warning"],
  ])("led %s changes shape (%s)", (attrs, band) => {
    const el = mount(`<talos-led ${attrs}></talos-led>`);
    expect(el.getAttribute("data-band")).toBe(band);
    expect(css(el)).toContain(`:host([data-band="${band}"]) .dot { border-radius: 0;`);
  });

  test.each([`state="ok"`, `state="idle"`, ""])("led %s stays round", (attrs) => {
    expect(mount(`<talos-led ${attrs}></talos-led>`).hasAttribute("data-band")).toBe(false);
  });
});
