/**
 * Real-browser contract for the chamfer engine (src/talos.css "CHAMFER ENGINE").
 * Run: bun run test:visual   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 *
 * Pixel checks on test/visual/kit.html, rendered at 2x:
 *   - every declared corner is cut by exactly its size in CSS px, at any element width
 *   - every other corner stays square
 *   - a hairline (brighter than the fill) runs along the WHOLE diagonal of every cut,
 *     which is the defect clip-path + border alone produces
 * plus computed-style checks for the pieces consumers rely on.
 *
 * The engine has two paths: native (`@supports (corner-shape: bevel)`, the bevelled
 * border draws the diagonal) and fallback (a 1px gradient per cut). The main run is
 * native (Chromium 139+); the corner checks run again on the kit served with the
 * engine's `@supports (corner-shape: bevel)` rewritten to a condition no browser
 * matches (Chromium has no switch to turn the property off), so the fallback
 * gradients are held to the same contract.
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";
import { brandChannels, brandInk, hexToRgb } from "../../src/theme";
import { color, fromOklch, type Rgba, scope } from "../../src/tokens-resolve";
import { formInputChecks } from "./form-inputs";

const DPR = 2;
const BG: [number, number, number] = [24, 56, 96]; // kit.html page background
const TOLERANCE_PX = 2; // device px, anti-aliasing on the clip edge
const MIN_EDGE_LIFT = 12; // hairline luminance above the fill next to it (0-255)

type Corner = "tl" | "tr" | "br" | "bl";
type Cuts = Partial<Record<Corner, number>>;

const kit = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "kit.html")).href;

const parseCuts = (s: string): Cuts =>
  Object.fromEntries(s.split(",").map((p) => [p.split(":")[0], Number(p.split(":")[1])])) as Cuts;

/** Runs in the page: decode the element screenshot and measure cuts and diagonals. */
const analyze = async ({ b64, dpr, cuts, bg, lift }: { b64: string; dpr: number; cuts: Cuts; bg: number[]; lift: boolean }) => {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const { data, width: W, height: H } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const lum = (p: number[]) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  const isBg = (p: number[]) => p.every((v, i) => Math.abs(v - bg[i]) <= 3);
  // Normalise every corner to "bottom-right" so one routine measures all four.
  const flip: Record<string, (x: number, y: number) => [number, number]> = {
    br: (x, y) => [x, y],
    tr: (x, y) => [x, H - 1 - y],
    bl: (x, y) => [W - 1 - x, y],
    tl: (x, y) => [W - 1 - x, H - 1 - y],
  };
  const result: Record<string, { expected: number; measured: number; weakest: number; gaps: number }> = {};
  for (const corner of ["tl", "tr", "br", "bl"]) {
    const f = flip[corner];
    const expected = (cuts[corner as Corner] ?? 0) * dpr;
    // Measure on a row ROW px inside the edge: element heights are fractional, so the
    // outermost screenshot row is a blend. A 45-degree cut shrinks by ROW there.
    const ROW = 4;
    let measured = 0;
    for (let x = W - 1; x >= 0; x--) {
      const [ax, ay] = f(x, H - 1 - ROW);
      if (isBg(px(ax, ay))) measured++;
      else break;
    }
    measured += expected > 0 ? ROW : 0;
    let weakest = 255;
    let gaps = 0;
    if (expected > 0 && lift) {
      const boundary = W + H - expected; // x' + y' on the clip edge
      for (let t = 3; t < expected - 3; t++) {
        const yN = H - expected + t;
        const xb = boundary - yN;
        let best = 0;
        for (let k = -(dpr * 2 + 1); k <= 1; k++) {
          const xN = xb + k;
          if (xN < 0 || xN >= W) continue;
          const [ax, ay] = f(xN, yN);
          best = Math.max(best, lum(px(ax, ay)));
        }
        // Fill reference 5 CSS px inward along the diagonal's normal: a reference on the
        // same row lands on the straight border near the cut's end when the box is fractional.
        const [fx, fy] = f(Math.max(0, xb - dpr * 5), Math.max(0, yN - dpr * 5));
        const lift = best - lum(px(fx, fy));
        weakest = Math.min(weakest, lift);
        if (lift < 12) gaps++;
      }
    }
    result[corner] = { expected, measured, weakest: Math.round(weakest), gaps };
  }
  return result;
};

const failures: string[] = [];
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n")[0]}`);
  }
};

async function cornerChecks(page: Page, selector = "[data-cuts]") {
  const ids = await page.$$eval(selector, (els) => els.map((e) => [e.id, e.getAttribute("data-cuts")!, e.getAttribute("data-edge") ?? ""]));
  for (const [id, spec, edge] of ids) {
    const cuts = parseCuts(spec);
    const png = await page.locator(`#${id}`).screenshot({ animations: "disabled" });
    const r = await page.evaluate(analyze, { b64: png.toString("base64"), dpr: DPR, cuts, bg: BG, lift: edge !== "same-as-fill" });
    for (const corner of ["tl", "tr", "br", "bl"] as Corner[]) {
      const m = r[corner];
      check(`${id} ${corner}: ${m.expected ? `cut ${cuts[corner]}px` : "square"}`, () => {
        assert.ok(Math.abs(m.measured - m.expected) <= TOLERANCE_PX, `measured ${m.measured / DPR}px, expected ${m.expected / DPR}px`);
        if (m.expected && edge !== "same-as-fill") assert.equal(m.gaps, 0, `${m.gaps} diagonal samples without a hairline (weakest lift ${m.weakest}, need ${MIN_EDGE_LIFT})`);
      });
    }
  }
}

/** Native path: the border itself runs round the cut, the clip still holds the children. */
async function bevelChecks(page: Page) {
  const s = await page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById("btn-160")!);
    return {
      supported: CSS.supports("corner-shape", "bevel"),
      shape: cs.getPropertyValue("corner-bottom-right-shape"),
      radius: cs.borderBottomRightRadius,
      image: cs.backgroundImage,
      clip: cs.clipPath,
    };
  });
  check("native path: this Chromium supports corner-shape: bevel", () => assert.ok(s.supported));
  check("native path: the button's cut corner is a bevelled 10px radius", () => assert.deepEqual([s.shape, s.radius], ["bevel", "10px"]));
  check("native path: no cut-line gradients are painted", () => assert.equal(s.image, "none, none, none, none"));
  check("native path: the clip-path stays (it clips the children)", () => assert.match(s.clip, /^polygon/));

  // The pixel at the middle of the diagonal, 1 CSS px inside it, is the border: the
  // same colour as the straight left edge (edge over fill over page), not a blend.
  const png = await page.locator("#btn-160").screenshot({ animations: "disabled" });
  const d = await page.evaluate(async ({ b64, dpr }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    const W = img.width, H = img.height, e = 10 * dpr;
    const edge = at(1, Math.floor(H / 2));
    const fill = at(dpr * 6, Math.floor(H / 2));
    // border centre: half a CSS px in from the outer diagonal, along the inward normal
    const cx = W - e / 2 - dpr / 2 / Math.SQRT2, cy = H - e / 2 - dpr / 2 / Math.SQRT2;
    const dist = (p: number[]) => Math.max(...p.map((v, i) => Math.abs(v - edge[i])));
    let diag = at(Math.floor(cx), Math.floor(cy));
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1]]) {
      const p = at(Math.floor(cx) + dx, Math.floor(cy) + dy);
      if (dist(p) < dist(diag)) diag = p;
    }
    return { edge, fill, diag, delta: dist(diag) };
  }, { b64: png.toString("base64"), dpr: DPR });
  check("native path: the diagonal border pixel is the edge colour", () => {
    assert.ok(Math.max(...d.edge.map((v, i) => Math.abs(v - d.fill[i]))) > 10, `edge ${d.edge} indistinguishable from fill ${d.fill}`);
    assert.ok(d.delta <= 6, `diagonal ${d.diag} vs straight edge ${d.edge}`);
  });
}

/** Fallback path: the kit with the native block switched off, gradients draw the diagonal. */
async function fallbackChecks(browser: Browser) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const path = join(root, decodeURIComponent(new URL(req.url).pathname));
      const file = Bun.file(path);
      if (!path.endsWith("/src/talos.css")) return new Response(file);
      return file.text().then((css) => {
        const off = css.replace(/^@supports \(corner-shape: bevel\)/m, "@supports (corner-shape: talos-unsupported)");
        if (off === css) throw new Error("native @supports block not found in talos.css");
        return new Response(off, { headers: { "content-type": "text/css" } });
      });
    },
  });
  const page = await browser.newPage({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: DPR });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`http://localhost:${server.port}/test/visual/kit.html`);
    await page.evaluate(() => document.fonts.ready);
    const s = await page.evaluate(() => {
      const cs = getComputedStyle(document.getElementById("btn-160")!);
      return { radius: cs.borderBottomRightRadius, image: cs.backgroundImage };
    });
    check("fallback: square radii and four cut-line gradients", () => {
      assert.equal(s.radius, "0px");
      assert.equal(s.image.match(/linear-gradient/g)?.length, 4, s.image);
    });
    await cornerChecks(page);
  } finally {
    await page.close();
    server.stop(true);
  }
}

async function styleChecks(page: Page) {
  const s = await page.evaluate(() => {
    const h = (id: string) => document.getElementById(id)!.getBoundingClientRect().height;
    const cs = (id: string, pseudo?: string) => getComputedStyle(document.getElementById(id)!, pseudo);
    return {
      inputH: h("input-240"),
      selectH: h("select"),
      tabLinkDecoration: cs("tab-link").textDecorationLine,
      hud: { family: cs("hud").fontFamily, transform: cs("hud").textTransform, weight: cs("hud").fontWeight, ls: cs("hud").letterSpacing },
      hudTightLs: cs("hud-tight").letterSpacing,
      panelBefore: cs("panel", "::before").content,
      btnBorder: cs("btn-160").borderTopWidth,
      // the sheen pseudo reads the host's sheen props (registered with inherits:true)
      sheen: (() => {
        const host = document.getElementById("panel")!;
        host.style.setProperty("--talos-sheen", "1");
        host.style.setProperty("--talos-mx", "20%");
        const after = getComputedStyle(host, "::after");
        const out = { sheen: after.getPropertyValue("--talos-sheen").trim(), mx: after.getPropertyValue("--talos-mx").trim() };
        host.style.removeProperty("--talos-sheen");
        host.style.removeProperty("--talos-mx");
        return out;
      })(),
    };
  });
  check("select and input have the same height", () => assert.ok(Math.abs(s.inputH - s.selectH) < 0.5, `${s.inputH} vs ${s.selectH}`));
  check("an <a class=talos-tab> has no text-decoration", () => assert.equal(s.tabLinkDecoration, "none"));
  check(".talos-hud is the uppercase display voice", () => {
    assert.match(s.hud.family, /Oxanium/);
    assert.equal(s.hud.transform, "uppercase");
    assert.equal(s.hud.weight, "300");
  });
  check(".talos-hud--tight tracks tighter than .talos-hud", () => assert.ok(parseFloat(s.hudTightLs) < parseFloat(s.hud.ls), `${s.hudTightLs} vs ${s.hud.ls}`));
  check(".glass-panel draws its fill on the host (no ::before)", () => assert.equal(s.panelBefore, "none"));
  check("engine elements carry a real 1px border", () => assert.equal(s.btnBorder, "1px"));
  check(".glass-panel::after follows the host's --talos-sheen / --talos-mx", () => assert.deepEqual(s.sheen, { sheen: "1", mx: "20%" }));
}

/** talos-window.css + talos-terminal.css: the behaviour the surfaces promise consumers. */
async function windowTerminalChecks(page: Page) {
  const s = await page.evaluate(() => {
    const el = (id: string) => document.getElementById(id)!;
    const cs = (id: string, pseudo?: string) => getComputedStyle(el(id), pseudo);
    const probe = document.createElement("div");
    probe.style.color = "var(--talos-surface-1)";
    document.body.append(probe);
    const surface1 = getComputedStyle(probe).color;
    probe.style.color = "var(--talos-success)";
    const success = getComputedStyle(probe).color;
    probe.remove();
    const copied = (id: string) => {
      const r = document.createRange();
      r.selectNodeContents(el(id));
      const sel = getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
      const text = sel.toString();
      sel.removeAllRanges();
      return text;
    };
    const term = el("term");
    const wrap = el("term-wrap");
    return {
      surface1,
      success,
      prompt: cs("term-cmd", "::before").content,
      copied: copied("term-cmd"),
      termBg: cs("term").backgroundColor,
      noWrap: { ws: cs("term-cmd").whiteSpace, overflows: term.scrollWidth > term.clientWidth },
      hl: { right: el("term-hl").getBoundingClientRect().right - term.getBoundingClientRect().left, cmdRight: el("term-cmd").getBoundingClientRect().right - term.getBoundingClientRect().left },
      wrap: { ws: cs("term-wrap-cmd").whiteSpace, overflows: wrap.scrollWidth > wrap.clientWidth },
      cursorAnim: cs("term-cursor").animationName,
      cursorOpacity: cs("term-cursor").opacity,
      dot: cs("win-dot").backgroundColor,
      bandDot: cs("win-dot-band").backgroundColor,
      hostedTermBg: cs("win-term").backgroundColor,
      winBg: cs("win").backgroundColor,
      winClip: cs("win").clipPath,
      treeActive: cs("tree-active").boxShadow,
    };
  });
  check("terminal command lines show the prompt glyph", () => assert.equal(s.prompt, '"$ "'));
  check("copying a command line yields the command without the prompt", () => assert.ok(s.copied.startsWith("echo "), JSON.stringify(s.copied)));
  check("terminal surface is --talos-terminal-bg (surface-1 by default)", () => assert.equal(s.termBg, s.surface1));
  check("terminal lines do not wrap by default and scroll horizontally", () => {
    assert.equal(s.noWrap.ws, "pre");
    assert.ok(s.noWrap.overflows, "no horizontal overflow");
  });
  check("a short --hl line spans the full scroll width of a wide terminal", () =>
    assert.ok(s.hl.right >= s.hl.cmdRight, `hl ends at ${s.hl.right}px, longest line at ${s.hl.cmdRight}px`));
  check("--wrap wraps lines with no horizontal overflow", () => {
    assert.equal(s.wrap.ws, "pre-wrap");
    assert.ok(!s.wrap.overflows, "still overflows");
  });
  check("cursor holds still under reduced motion", () => {
    assert.equal(s.cursorAnim, "none");
    assert.equal(s.cursorOpacity, "1");
  });
  check("window dots are monochrome (hollow) without a band", () => assert.equal(s.dot, "rgba(0, 0, 0, 0)"));
  check("a band dot takes the band colour", () => assert.equal(s.bandDot, s.success));
  check("a hosted terminal hands its fill to the window", () => {
    assert.equal(s.hostedTermBg, "rgba(0, 0, 0, 0)");
    assert.equal(s.winBg, s.surface1);
  });
  check("window + talos-chamfer rides the engine clip", () => assert.match(s.winClip, /^polygon/));
  check("active tree item carries the leading bar", () => assert.match(s.treeActive, /inset/));
}

async function chipChecks(page: Page) {
  const s = await page.evaluate(() => {
    const cs = (id: string) => getComputedStyle(document.getElementById(id)!);
    const list = [...document.querySelectorAll("#chip-list .talos-chip")].map((c) => c.getBoundingClientRect().top);
    const title = document.querySelector("#chip .talos-chip__title")!;
    return {
      linkDecoration: cs("chip-link").textDecorationLine,
      clip: cs("chip").clipPath,
      rows: new Set(list.map(Math.round)).size,
      titleEllipsis: getComputedStyle(title).textOverflow,
      solidColor: cs("chip-solid").color,
      warnKind: getComputedStyle(document.querySelector("#chip-link .talos-chip__kind")!).color,
      warnToken: (() => {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = "var(--talos-warning)";
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      })(),
    };
  });
  check("a chip link has no text-decoration", () => assert.equal(s.linkDecoration, "none"));
  check("a chip is cut by the chamfer engine", () => assert.match(s.clip, /^polygon/));
  check(".talos-chip-list wraps chips onto rows", () => assert.ok(s.rows >= 2, `${s.rows} row(s)`));
  check("a chip title truncates with an ellipsis", () => assert.equal(s.titleEllipsis, "ellipsis"));
  check("a solid chip's text is the on-accent colour", () => assert.equal(s.solidColor, "rgb(0, 0, 0)"));
  check("a --warning chip's kind is the warning token", () => assert.equal(s.warnKind, s.warnToken));
}

async function popoverChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-popover.ts")], target: "browser" });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-popover") !== undefined);
  const pre = await page.evaluate(() => {
    const pop = document.getElementById("pop-pre") as HTMLElement & { open: boolean };
    const state = { open: pop.open, native: pop.matches(":popover-open") };
    pop.open = false;
    return state;
  });
  check("popover: open in the markup before define() upgrades into the top layer", () => assert.ok(pre.open && pre.native, JSON.stringify(pre)));
  await page.click("#pop-trigger");
  const open = await page.evaluate(() => {
    const pop = document.getElementById("pop")!;
    const t = document.getElementById("pop-trigger")!.getBoundingClientRect();
    const r = pop.getBoundingClientRect();
    return {
      native: pop.matches(":popover-open"),
      expanded: document.getElementById("pop-trigger")!.getAttribute("aria-expanded"),
      side: pop.getAttribute("data-side"),
      gap: r.top - t.bottom,
      dx: r.left - t.left,
      labelled: pop.getAttribute("aria-labelledby") === pop.querySelector("h3")!.id,
      active: document.activeElement === pop,
    };
  });
  check("popover: a trigger click opens it in the top layer", () => assert.ok(open.native && open.expanded === "true", JSON.stringify(open)));
  check("popover: bottom-start sits 8px under the trigger, start edges aligned", () => {
    assert.equal(open.side, "bottom");
    assert.ok(Math.abs(open.gap - 8) <= 1 && Math.abs(open.dx) <= 1, `gap ${open.gap}, dx ${open.dx}`);
  });
  check("popover: named by its heading, focus moved into it", () => assert.ok(open.labelled && open.active, JSON.stringify(open)));
  await page.evaluate(() => document.getElementById("pop")!.setAttribute("data-cuts", "tr:14,bl:14"));
  await page.mouse.move(0, 0);
  await cornerChecks(page, "#pop");
  await page.keyboard.press("Escape");
  const closed = await page.evaluate(() => ({
    open: document.getElementById("pop")!.matches(":popover-open"),
    attr: document.getElementById("pop")!.hasAttribute("open"),
    focus: document.activeElement?.id,
  }));
  check("popover: Esc closes it and returns focus to the trigger", () => assert.deepEqual(closed, { open: false, attr: false, focus: "pop-trigger" }));
  await page.click("#pop-trigger");
  await page.click("#pop-low-trigger");
  const low = await page.evaluate(() => {
    const t = document.getElementById("pop-low-trigger")!.getBoundingClientRect();
    const pop = document.getElementById("pop-low")!;
    return { first: document.getElementById("pop")!.hasAttribute("open"), side: pop.getAttribute("data-side"), above: pop.getBoundingClientRect().bottom <= t.top };
  });
  check("popover: opening a second closes the first", () => assert.equal(low.first, false));
  check("popover: flips above a trigger at the viewport bottom", () => assert.ok(low.side === "top" && low.above, JSON.stringify(low)));
  await page.mouse.click(5, 5);
  const dismissed = await page.evaluate(() => document.getElementById("pop-low")!.hasAttribute("open"));
  check("popover: a click outside closes it", () => assert.equal(dismissed, false));
}

async function comboboxChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-combobox.ts")], target: "browser" });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-combobox") !== undefined);
  await page.evaluate(() => {
    const w = window as unknown as { cbEvents: string[] };
    w.cbEvents = [];
    for (const t of ["input", "change", "talos:change"]) document.getElementById("cb-form")!.addEventListener(t, () => w.cbEvents.push(t));
  });
  await page.focus("#cb");
  await page.keyboard.press("ArrowDown");
  const open = await page.evaluate(() => {
    const host = document.getElementById("cb")!;
    const root = host.shadowRoot!;
    const control = root.querySelector(".control")!;
    const lb = root.querySelector<HTMLElement>("[role=listbox]")!;
    const f = root.querySelector(".field")!.getBoundingClientRect();
    const r = lb.getBoundingClientRect();
    return {
      native: lb.matches(":popover-open"),
      focused: root.activeElement === control,
      expanded: control.getAttribute("aria-expanded"),
      active: root.getElementById(control.getAttribute("aria-activedescendant") ?? "")?.textContent,
      gap: r.top - f.bottom,
      dx: r.left - f.left,
      wider: r.width >= f.width - 1,
    };
  });
  check("combobox: ArrowDown opens the listbox in the top layer, focus stays on the combobox", () =>
    assert.ok(open.native && open.focused && open.expanded === "true", JSON.stringify(open)));
  check("combobox: aria-activedescendant names the first option", () => assert.equal(open.active, "Mercury"));
  check("combobox: the listbox is anchored 4px under the field, start edges aligned, at least as wide", () =>
    assert.ok(Math.abs(open.gap - 4) <= 1 && Math.abs(open.dx) <= 1 && open.wider, JSON.stringify(open)));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const picked = await page.evaluate(() => {
    const host = document.getElementById("cb") as HTMLElement & { value: string };
    return {
      value: host.value,
      closed: !host.shadowRoot!.querySelector("[role=listbox]")!.matches(":popover-open"),
      form: new FormData(document.getElementById("cb-form") as HTMLFormElement).get("planet"),
      events: (window as unknown as { cbEvents: string[] }).cbEvents,
    };
  });
  check("combobox: Enter selects the active option and closes", () => assert.ok(picked.value === "venus" && picked.closed, JSON.stringify(picked)));
  check("combobox: the form submits the selection", () => assert.equal(picked.form, "venus"));
  check("combobox: a selection fires input, change, talos:change", () => assert.deepEqual(picked.events, ["input", "change", "talos:change"]));
  await page.focus("#cb-multi");
  await page.keyboard.type("gam");
  await page.keyboard.press("Enter");
  const multi = await page.evaluate(() => {
    const form = document.getElementById("cb-form") as HTMLFormElement;
    const before = new FormData(form).getAll("tags");
    const host = document.getElementById("cb-multi")!;
    const chips = [...host.shadowRoot!.querySelectorAll(".chip")].map((c) => c.firstChild!.textContent);
    form.reset();
    const cb = document.getElementById("cb")!;
    cb.setAttribute("required", "");
    return { before, chips, after: new FormData(form).getAll("tags"), planet: new FormData(form).get("planet"), valid: form.checkValidity() };
  });
  check("combobox multiple: a filtered Enter adds the value; FormData has one entry per value", () =>
    assert.deepEqual({ before: multi.before, chips: multi.chips }, { before: ["a", "c"], chips: ["Alpha", "Gamma"] }));
  check("combobox: form.reset() restores the initial values", () => assert.ok(multi.after.join() === "a" && multi.planet === null, JSON.stringify(multi)));
  check("combobox: required and empty fails the form's validity", () => assert.equal(multi.valid, false));
  await page.evaluate(() => document.getElementById("cb")!.removeAttribute("required"));
  await page.mouse.click(5, 5);
  const input = page.locator("#cb-multi").locator("input.control");
  await input.click();
  await input.click();
  await page.waitForTimeout(50);
  const kept = await page.evaluate(() => document.getElementById("cb-multi")!.shadowRoot!.querySelector("[role=listbox]")!.matches(":popover-open"));
  check("combobox searchable: a click into the filter while open keeps the listbox open", () => assert.equal(kept, true));
  await page.mouse.click(5, 5);
}

async function menuButtonChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-menu-button.ts")], target: "browser" });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-menu-button") !== undefined);
  await page.focus("#mb-trigger");
  await page.keyboard.press("ArrowDown");
  const open = await page.evaluate(() => {
    const t = document.getElementById("mb-trigger")!.getBoundingClientRect();
    const m = document.getElementById("mb-menu")!;
    const r = m.getBoundingClientRect();
    return {
      native: m.matches(":popover-open"),
      expanded: document.getElementById("mb-trigger")!.getAttribute("aria-expanded"),
      side: m.getAttribute("data-side"),
      gap: r.top - t.bottom,
      dx: r.left - t.left,
      focus: document.activeElement?.id,
    };
  });
  check("menu-button: ArrowDown opens the menu in the top layer, focus on the first item", () =>
    assert.ok(open.native && open.expanded === "true" && open.focus === "mb-first", JSON.stringify(open)));
  check("menu-button: the menu sits 4px under the trigger, start edges aligned", () => {
    assert.equal(open.side, "bottom");
    assert.ok(Math.abs(open.gap - 4) <= 1 && Math.abs(open.dx) <= 1, `gap ${open.gap}, dx ${open.dx}`);
  });
  await page.keyboard.press("ArrowDown");
  const second = await page.evaluate(() => document.activeElement?.textContent);
  check("menu-button: ArrowDown moves to the next item", () => assert.equal(second, "Rename"));
  await page.keyboard.press("Escape");
  const closed = await page.evaluate(() => ({
    open: document.getElementById("mb-menu")!.matches(":popover-open"),
    attr: document.getElementById("mb")!.hasAttribute("open"),
    focus: document.activeElement?.id,
  }));
  check("menu-button: Esc closes the menu and returns focus to the trigger", () => assert.deepEqual(closed, { open: false, attr: false, focus: "mb-trigger" }));
  await page.click("#mb-low-trigger");
  const low = await page.evaluate(() => {
    const t = document.getElementById("mb-low-trigger")!.getBoundingClientRect();
    const m = document.getElementById("mb-low-menu")!;
    return { side: m.getAttribute("data-side"), gap: t.top - m.getBoundingClientRect().bottom, open: m.matches(":popover-open") };
  });
  check("menu-button: flips above a trigger at the viewport bottom", () => assert.ok(low.open && low.side === "top" && Math.abs(low.gap - 4) <= 1, JSON.stringify(low)));
  await page.click("#mb-low-trigger");
  const toggled = await page.evaluate(() => document.getElementById("mb-low-menu")!.matches(":popover-open"));
  check("menu-button: a second trigger click closes it", () => assert.equal(toggled, false));
  await page.click("#mb-low-trigger");
  await page.mouse.click(5, 5);
  const dismissed = await page.evaluate(() => document.getElementById("mb-low")!.hasAttribute("open"));
  check("menu-button: a click outside closes it", () => assert.equal(dismissed, false));
  for (const k of ["Enter", "Space"]) {
    await page.focus("#mb-trigger");
    await page.keyboard.press(k);
    const r = await page.evaluate(() => ({ open: document.getElementById("mb-menu")!.matches(":popover-open"), focus: document.activeElement?.id }));
    check(`menu-button: ${k} on the trigger opens it and focuses the first item`, () => assert.deepEqual(r, { open: true, focus: "mb-first" }));
    await page.keyboard.press("Escape");
  }
}

/** <talos-calendar> and <talos-date-picker> on a page of their own (no pixel fixture moves). */
async function datePickerChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-date-picker.ts")], target: "browser" });
  await page.goto(kit);
  await page.evaluate(() => {
    document.body.innerHTML = `
      <form id="df" style="position:fixed;left:40px;top:40px;display:grid;gap:24px;width:320px">
        <talos-calendar id="cal" name="start" value="2026-12-14" locale="en-GB" min="2026-11-20" label="Start"></talos-calendar>
        <talos-date-picker id="dp" name="due" value="2026-12-14" locale="nl-NL" required weekdays-only label="Due date">
          <input class="talos-input" id="dp-input">
        </talos-date-picker>
        <button id="df-after" type="button">after</button>
      </form>
      <talos-date-picker id="dp-pre" open value="2026-12-14" style="position:fixed;left:420px;top:40px"></talos-date-picker>`;
  });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-date-picker") !== undefined && customElements.get("talos-calendar") !== undefined);
  const pre = await page.evaluate(() => {
    const dp = document.getElementById("dp-pre") as HTMLElement & { open: boolean };
    const state = { open: dp.open, native: dp.shadowRoot!.querySelector('[part="popover"]')!.matches(":popover-open") };
    dp.remove();
    return state;
  });
  check("date picker: open in the markup before define() upgrades into the top layer", () => assert.ok(pre.open && pre.native, JSON.stringify(pre)));
  await page.evaluate(() => {
    (window as unknown as { seen: string[] }).seen = [];
    for (const t of ["input", "change", "talos:change"])
      document.getElementById("df")!.addEventListener(t, (e) => (window as unknown as { seen: string[] }).seen.push(`${t}:${(e.target as Element).id}`));
  });
  /** The focused element through shadow roots: its id, or a day's data-date. */
  const deep = () =>
    page.evaluate(() => {
      let a: Element | null = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      const h = a as HTMLElement | null;
      return h?.dataset?.date ?? h?.getAttribute("part") ?? h?.id ?? null;
    });

  await page.evaluate(() => (document.getElementById("cal") as HTMLElement).focus());
  // en-GB (Monday first), min 2026-11-20 (a Friday): Shift+PageUp and Home clamp to min.
  const seq: [string, string][] = [
    ["ArrowRight", "2026-12-15"], ["ArrowDown", "2026-12-22"], ["PageDown", "2027-01-22"], ["Shift+PageUp", "2026-11-20"],
    ["Home", "2026-11-20"], ["End", "2026-11-22"], ["PageDown", "2026-12-22"], ["ArrowUp", "2026-12-15"],
  ];
  const path: string[] = [];
  for (const [k] of seq) {
    await page.keyboard.press(k);
    path.push((await deep()) ?? "");
  }
  check("calendar: arrows, PageUp/PageDown, Shift+PageUp, Home/End move focus in real Chromium, clamped to min", () =>
    assert.deepEqual(path, seq.map(([, d]) => d)));
  const ring = await page.evaluate(() => {
    const cal = document.getElementById("cal")!;
    const cell = cal.shadowRoot!.activeElement as HTMLElement;
    const cs = getComputedStyle(cell);
    return { matches: cell.matches(":focus-visible"), style: cs.outlineStyle, width: cs.outlineWidth, tab: cell.tabIndex };
  });
  check("calendar: the focused day shows the focus ring and holds the one tab stop", () =>
    assert.ok(ring.matches && ring.style === "solid" && ring.width !== "0px" && ring.tab === 0, JSON.stringify(ring)));
  await page.keyboard.press("Enter");
  const picked = await page.evaluate(() => ({
    value: (document.getElementById("cal") as HTMLInputElement).value,
    form: new FormData(document.getElementById("df") as HTMLFormElement).get("start"),
    seen: (window as unknown as { seen: string[] }).seen.splice(0),
  }));
  check("calendar: Enter selects; FormData carries start=Y-m-d; native input and change bubble to the form", () =>
    assert.deepEqual(picked, { value: "2026-12-15", form: "2026-12-15", seen: ["input:cal", "change:cal", "talos:change:cal"] }));

  await page.click("#dp >> [part=button]");
  const open = await page.evaluate(() => {
    const dp = document.getElementById("dp")!;
    const field = dp.shadowRoot!.querySelector('[part="field"]')!.getBoundingClientRect();
    const pop = dp.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
    const r = pop.getBoundingClientRect();
    return { native: pop.matches(":popover-open"), side: pop.getAttribute("data-side"), gap: r.top - field.bottom, dx: r.left - field.left, h: r.height };
  });
  check("date-picker: the button opens the calendar in the top layer, 4px under the field, start edges aligned", () =>
    assert.ok(open.native && open.side === "bottom" && Math.abs(open.gap - 4) <= 1 && Math.abs(open.dx) <= 1 && open.h > 200, JSON.stringify(open)));
  const onDay = await deep();
  check("date-picker: opening focuses the selected day", () => assert.equal(onDay, "2026-12-14"));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  const esc = await page.evaluate(() => {
    const dp = document.getElementById("dp") as HTMLElement & { value: string; open: boolean };
    return { open: dp.open, native: dp.shadowRoot!.querySelector('[part="popover"]')!.matches(":popover-open"), value: dp.value };
  });
  const escFocus = await deep();
  check("date-picker: Esc closes without a change and returns focus to the button", () =>
    assert.deepEqual({ ...esc, escFocus }, { open: false, native: false, value: "2026-12-14", escFocus: "button" }));

  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const chosen = await page.evaluate(() => ({
    value: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    form: [...new FormData(document.getElementById("df") as HTMLFormElement).entries()].map(([k, v]) => `${k}=${v}`),
    seen: (window as unknown as { seen: string[] }).seen.splice(0),
  }));
  const chosenFocus = await deep();
  check("date-picker: Enter on the button opens, arrows move, Enter picks, closes and focuses the button", () =>
    assert.deepEqual({ ...chosen, chosenFocus }, {
      value: "2026-12-16", text: "2026-12-16", form: ["start=2026-12-15", "due=2026-12-16"],
      seen: ["input:dp", "change:dp", "talos:change:dp"], chosenFocus: "button",
    }, JSON.stringify({ ...chosen, chosenFocus })));

  await page.fill("#dp-input", "18-12-2026");
  await page.click("#df-after");
  const typed = await page.evaluate(() => ({
    value: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    form: new FormData(document.getElementById("df") as HTMLFormElement).get("due"),
  }));
  check("date-picker: typed nl short form commits on blur, rewritten as Y-m-d", () =>
    assert.deepEqual(typed, { value: "2026-12-18", text: "2026-12-18", form: "2026-12-18" }));
  await page.fill("#dp-input", "19-12-2026");
  await page.click("#df-after");
  const weekend = await page.evaluate(() => {
    const dp = document.getElementById("dp") as unknown as { validity: ValidityState; checkValidity(): boolean };
    return { pattern: dp.validity.patternMismatch, ok: (document.getElementById("df") as HTMLFormElement).checkValidity() };
  });
  check("date-picker: a typed weekend under weekdays-only makes the form invalid", () => assert.deepEqual(weekend, { pattern: true, ok: false }));
  await page.fill("#dp-input", "not a date");
  await page.click("#df-after");
  const bad = await page.evaluate(() => {
    const dp = document.getElementById("dp") as unknown as { validity: ValidityState; value: string };
    return { badInput: dp.validity.badInput, value: dp.value, form: new FormData(document.getElementById("df") as HTMLFormElement).has("due") };
  });
  check("date-picker: unparseable text is badInput and submits nothing", () => assert.deepEqual(bad, { badInput: true, value: "", form: false }));
  await page.evaluate(() => (document.getElementById("df") as HTMLFormElement).reset());
  const reset = await page.evaluate(() => ({
    cal: (document.getElementById("cal") as HTMLInputElement).value,
    dp: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    valid: (document.getElementById("df") as HTMLFormElement).checkValidity(),
  }));
  check("form.reset() restores both initial values and clears the bad text", () =>
    assert.deepEqual(reset, { cal: "2026-12-14", dp: "2026-12-14", text: "2026-12-14", valid: true }));
}

/** talos-list.css: rows lay out as one line, a stretched title link covers the row, and the task-list counters count. */
async function listChecks(page: Page) {
  await page.goto(kit);
  await page.evaluate(() => {
    const task = (i: number) => `<li class="talos-list-row"><label class="talos-task"><input type="checkbox" class="talos-checkbox" id="task-${i}"><span class="talos-list-row__title">Task ${i}</span></label></li>`;
    document.body.innerHTML = `
      <ul class="talos-list" style="width:480px">
        <li id="row" class="talos-list-row"><span class="talos-list-row__media">◆</span>
          <span class="talos-list-row__body"><a id="row-link" class="talos-list-row__title talos-list-row__link" href="#r">nightly backup</a><span class="talos-list-row__meta">4m</span></span>
          <span class="talos-list-row__actions"><button id="row-action" class="talos-button talos-button--sm">Retry</button></span></li>
      </ul>
      <div class="talos-task-list"><ul class="talos-list">${Array.from({ length: 10 }, (_, i) => task(i)).join("")}</ul>
        <p class="talos-task-list__count"><span id="remaining" class="talos-task-list__remaining"></span> of <span id="total" class="talos-task-list__total"></span> left</p></div>`;
  });
  const s = await page.evaluate(() => {
    const box = (id: string) => document.getElementById(id)!.getBoundingClientRect();
    const row = box("row"), action = box("row-action");
    const at = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.id || (document.elementFromPoint(x, y) as HTMLElement | null)?.className;
    const before = box("remaining").width;
    const total = box("total").width;
    (document.getElementById("task-0") as HTMLInputElement).click();
    const after = box("remaining").width;
    const title = getComputedStyle(document.querySelector("#task-0 + .talos-list-row__title")!);
    return {
      display: getComputedStyle(document.getElementById("row")!).display,
      oneLine: action.top < row.bottom && action.top >= row.top,
      rowHit: at(row.left + 4, row.top + row.height / 2),
      actionHit: at(action.left + action.width / 2, action.top + action.height / 2),
      before, total, after,
      struck: title.textDecorationLine,
    };
  });
  check("an <li> list row is a flex row with its actions on the same line", () => assert.ok(s.display === "flex" && s.oneLine, JSON.stringify(s)));
  check("a __link title covers the row; the row's actions stay their own target", () => {
    assert.equal(s.rowHit, "row-link");
    assert.equal(s.actionHit, "row-action");
  });
  check("the task-list counters render remaining and total (10 of 10, then 9 after a tick)", () => {
    assert.ok(s.before > 0 && Math.abs(s.before - s.total) < 0.5, `remaining ${s.before}px vs total ${s.total}px`);
    assert.ok(s.after < s.before - 2, `remaining ${s.before}px → ${s.after}px`);
  });
  check("a ticked task's title is struck through", () => assert.equal(s.struck, "line-through"));
}

/** The collection elements in a real engine: a mouse drag and a keyboard move keep focus, and the bulk bar's empty state. */
async function collectionChecks(page: Page) {
  const here = dirname(fileURLToPath(import.meta.url));
  const bundle = await Bun.build({ entrypoints: ["talos-reorder-list", "talos-bulk-actions"].map((t) => join(here, `../../src/wc/register/${t}.ts`)), target: "browser" });
  await page.goto(kit);
  await page.evaluate(() => {
    const row = (v: string) => `<li class="talos-list-row" data-value="${v}" style="height:40px"><span class="talos-reorder-list__handle" aria-hidden="true">::</span><span class="talos-list-row__title">${v}</span></li>`;
    document.body.innerHTML = `
      <talos-reorder-list id="rl" style="display:block;width:300px;margin:40px"><ul class="talos-list">${["a", "b", "c", "d"].map(row).join("")}</ul></talos-reorder-list>
      <table id="bt" class="talos-table"><tbody><tr><td><input type="checkbox" id="bx" value="1"></td><td>one</td></tr></tbody></table>
      <talos-bulk-actions for="bt" id="ba"><button>Archive</button><button data-clear id="bclear">Clear</button></talos-bulk-actions>`;
  });
  for (const out of bundle.outputs) await page.addScriptTag({ content: await out.text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-reorder-list") !== undefined && customElements.get("talos-bulk-actions") !== undefined);
  const order = () => page.evaluate(() => (document.getElementById("rl") as unknown as { value: string }).value);

  const h = await page.locator('[data-value="a"] .talos-reorder-list__handle').boundingBox();
  await page.mouse.move(h!.x + h!.width / 2, h!.y + h!.height / 2);
  await page.mouse.down();
  await page.mouse.move(h!.x + 4, h!.y + 50, { steps: 4 });
  await page.mouse.move(h!.x + 4, h!.y + 95, { steps: 4 });
  await page.mouse.up();
  const dragged = await order();
  check("reorder-list: a mouse drag on the handle moves the item two places", () => assert.equal(dragged, "b,c,a,d"));

  await page.focus('[data-value="d"]');
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  const held = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.value);
  await page.keyboard.press("Space");
  const keyed = await order();
  check("reorder-list: Space, ArrowUp ×2, Space moves the item and focus stays on it through the moves", () => {
    assert.equal(held, "d");
    assert.equal(keyed, "b,d,c,a");
  });

  await page.click("#bx");
  const shown = await page.evaluate(() => ({ display: getComputedStyle(document.getElementById("ba")!).display, clip: getComputedStyle(document.getElementById("ba")!).clipPath }));
  await page.click("#bclear");
  const cleared = await page.evaluate(() => {
    const bar = document.getElementById("ba")!;
    const live = bar.querySelector<HTMLElement>("[data-talos-live]")!;
    return { display: getComputedStyle(bar).display, clear: getComputedStyle(document.getElementById("bclear")!).display, live: live.textContent, liveRendered: live.getClientRects().length > 0, focus: document.activeElement?.id };
  });
  check("bulk-actions: a selection shows the chamfered bar", () => {
    assert.equal(shown.display, "flex");
    assert.match(shown.clip, /^polygon/);
  });
  check("bulk-actions: clear hides the bar but keeps its live region rendered, and focus returns to the rows", () => {
    assert.equal(cleared.display, "contents");
    assert.equal(cleared.clear, "none");
    assert.ok(cleared.liveRendered, "live region not rendered");
    assert.equal(cleared.live, "Selection cleared");
    assert.equal(cleared.focus, "bx");
  });
}

async function focusChecks(page: Page) {
  const ids = ["focus-util", "focus-replay", "focus-toc-button", "focus-toc-link", "focus-footer-link", "focus-footer-contact", "focus-tl-event"];
  for (const id of ids) {
    // keyboard focus, so :focus-visible matches
    await page.evaluate((i) => (document.getElementById(i)!.tabIndex = 0), id);
    await page.focus(`#${id}`);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const r = await page.evaluate((i) => {
      const el = document.getElementById(i)!;
      const cs = getComputedStyle(el);
      return { focused: document.activeElement === el && el.matches(":focus-visible"), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
    }, id);
    check(`#${id} draws the house ring on :focus-visible`, () => {
      assert.ok(r.focused, "not keyboard-focused");
      // "solid" = the house ring; the UA default is "auto" (browser blue, off-palette)
      assert.ok(r.style === "solid" && r.width >= 1, `outline ${r.style} ${r.width}px`);
    });
  }
}

async function motionChecks(page: Page) {
  await page.focus("#motion-panel");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const r = await page.evaluate(() => {
    const cs = (sel: string) => getComputedStyle(document.querySelector(sel)!);
    return {
      panelFocused: document.activeElement?.id === "motion-panel",
      panelAnim: cs("#motion-panel").animationName,
      tocLink: cs("#focus-toc-link").transitionDuration,
      footer: cs("#motion-footer-link").transitionDuration,
      glyph: cs("#motion-toc-glyph .talos-toc-glyph").transitionDuration,
    };
  });
  check("reduced motion: focused panel does not pulse", () => {
    assert.ok(r.panelFocused, "panel not focused");
    assert.equal(r.panelAnim, "none");
  });
  for (const k of ["tocLink", "footer", "glyph"] as const)
    check(`reduced motion: marketing ${k} has no transition`, () => assert.ok(r[k].split(",").every((d) => parseFloat(d) === 0), r[k]));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const on = await page.evaluate(() => getComputedStyle(document.querySelector("#motion-toc-glyph .talos-toc-glyph")!).transitionDuration);
  await page.emulateMedia({ reducedMotion: "reduce" });
  check("no motion preference: marketing transitions still run", () => assert.ok(parseFloat(on) > 0, on));
}

async function forcedColorChecks(page: Page) {
  const hidden = await page.evaluate(() => getComputedStyle(document.getElementById("hidden-flag")!).display);
  check("[hidden] hides a component that sets its own display", () => assert.equal(hidden, "none"));
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  await page.focus("#btn-solid");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const r = await page.evaluate(() =>
    ["btn-160", "panel", "input-240", "flag", "alert", "chip", "win", "btn-solid"].map((id) => {
      const cs = getComputedStyle(document.getElementById(id)!);
      const radius = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].join(" ");
      return { id, clip: cs.clipPath, radius, border: cs.borderTopStyle + " " + cs.borderTopWidth + " " + cs.borderLeftStyle, outline: cs.outlineStyle };
    }),
  );
  await page.focus("#fc-range");
  await page.keyboard.press("ArrowRight");
  const range = await page.evaluate(() => getComputedStyle(document.getElementById("fc-range")!).outlineStyle);
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "none" });
  for (const e of r.slice(0, 7))
    check(`forced colors: #${e.id} drops the clip and the bevel, keeps a full border`, () => {
      assert.equal(e.clip, "none");
      assert.equal(e.radius, "0px 0px 0px 0px");
      assert.equal(e.border, "solid 1px solid");
    });
  check("forced colors: a focused engine button shows an outline", () => assert.notEqual(r[7].outline, "none"));
  check("forced colors: a focused range shows an outline", () => assert.equal(range, "solid"));
}

async function bandCueChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/index.ts")], target: "browser" });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-led") !== undefined);
  await page.evaluate(() => {
    (document.getElementById("cue-orbital") as unknown as { nodes: unknown[] }).nodes = [
      { id: "db", ring: 1, value: 95, load: 0.5, rate: 0, label: "DB" },
    ];
  });
  await page.waitForTimeout(100);
  const r = await page.evaluate(() => {
    const shadow = (id: string) => document.getElementById(id)!.shadowRoot!;
    const cue = (id: string) => {
      const el = shadow(id).querySelector('[part~="cue"]')!;
      return { display: getComputedStyle(el).display, content: getComputedStyle(el, "::before").content };
    };
    const before = (id: string, part: string) => {
      const el = document.getElementById(id)!.shadowRoot!.querySelector(`[part~="${part}"]`)!;
      return getComputedStyle(el, "::before").content;
    };
    const dot = (id: string) => {
      const cs = getComputedStyle(document.getElementById(id)!.shadowRoot!.querySelector(".dot")!);
      return { radius: cs.borderTopLeftRadius, clip: cs.clipPath };
    };
    return {
      gauge: before("cue-gauge", "readout"),
      meter: before("cue-meter", "readout"),
      stat: before("cue-stat", "num"),
      spark: getComputedStyle(document.getElementById("cue-spark")!, "::after").content,
      warn: dot("cue-led-warn"),
      crit: dot("cue-led-crit"),
      ok: dot("cue-led-ok"),
      range: before("cue-range", "readout"),
      compass: before("cue-compass", "readout"),
      dots: cue("cue-dots"),
      dotsOk: cue("cue-dots-ok"),
      flow: cue("cue-flow"),
      percentile: shadow("cue-percentile").querySelector(".lbl.p99")!.textContent,
      orbital: shadow("cue-orbital").querySelector(".node .label")!.textContent,
    };
  });
  check("band cue: a critical gauge readout is prefixed with ■", () => assert.equal(r.gauge, '"■"'));
  check("band cue: a warning meter readout is prefixed with ▲", () => assert.equal(r.meter, '"▲"'));
  check("band cue: a critical stat number is prefixed with ■", () => assert.equal(r.stat, '"■"'));
  check("band cue: a critical spark shows ■ in its gutter", () => assert.equal(r.spark, '"■"'));
  check("band cue: a warning led is a triangle", () => assert.match(r.warn.clip, /^polygon/));
  check("band cue: a critical led is square", () => assert.ok(r.crit.radius === "0px" && r.crit.clip === "none", JSON.stringify(r.crit)));
  check("band cue: a nominal led stays round", () => assert.equal(r.ok.radius, "50%"));
  check("band cue: a warning range readout is prefixed with ▲", () => assert.equal(r.range, '"▲"'));
  check("band cue: a critical compass readout is prefixed with ■", () => assert.equal(r.compass, '"■"'));
  check("band cue: critical dots show ■ in their cue part", () => assert.ok(r.dots.display !== "none" && r.dots.content === '"■"', JSON.stringify(r.dots)));
  check("band cue: nominal dots hide the cue part", () => assert.equal(r.dotsOk.display, "none"));
  check("band cue: a critical flow shows ■ on its path", () => assert.equal(r.flow.content, '"■"'));
  check("band cue: a critical p99 label leads with ■", () => assert.match(r.percentile ?? "", /^■ p99/));
  check("band cue: a critical orbital node label leads with ■", () => assert.equal(r.orbital, "■ DB"));
}

async function densityChecks(page: Page) {
  const h = await page.evaluate(() =>
    Object.fromEntries(
      ["density-btn", "density-btn-compact", "density-input", "density-input-compact"].map((id) => [
        id,
        document.getElementById(id)!.getBoundingClientRect().height,
      ]),
    ),
  );
  // tokens.css: --talos-density-scale 0.85 under compact; md 2.5rem, sm 2.25rem at 16px.
  check("a button inside [data-talos-density=compact] is 0.85x one outside", () => {
    assert.equal(h["density-btn"], 40);
    assert.equal(h["density-btn-compact"], 34);
  });
  check("a sized input inside [data-talos-density=compact] is 0.85x one outside", () => {
    assert.equal(h["density-input"], 36);
    assert.ok(Math.abs(h["density-input-compact"] - 30.6) < 0.1, String(h["density-input-compact"])); // 1/64px layout units
  });
}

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
async function lightSchemeChecks(page: Page) {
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

async function sizeChecks(page: Page) {
  const r = await page.evaluate(() => {
    const q = (sel: string) => document.querySelector(sel)!;
    const fs = (sel: string) => parseFloat(getComputedStyle(q(sel)).fontSize);
    const flag = getComputedStyle(q("#flag-sm"));
    const probe = document.body.appendChild(document.createElement("span"));
    probe.style.fontSize = "var(--talos-text-2xs)";
    const xs2 = getComputedStyle(probe).fontSize;
    probe.remove();
    return {
      label: [fs("#stat-full .talos-stat__label"), fs("#stat-compact .talos-stat__label")],
      value: [fs("#stat-full .talos-stat__value"), fs("#stat-compact .talos-stat__value")],
      sub: getComputedStyle(q("#stat-compact .talos-stat__sub")).display,
      height: [q("#stat-full").getBoundingClientRect().height, q("#stat-compact").getBoundingClientRect().height],
      flag: { pad: `${flag.paddingTop} ${flag.paddingLeft}`, fs: flag.fontSize, xs2, h: q("#flag-sm").getBoundingClientRect().height, base: q("#flag").getBoundingClientRect().height },
    };
  });
  check(".talos-stat--compact: smaller label and value, no sub, shorter tile", () => {
    assert.ok(r.label[1] < r.label[0], `label ${r.label}`);
    assert.ok(r.value[1] < r.value[0], `value ${r.value}`);
    assert.equal(r.sub, "none");
    assert.ok(r.height[1] < r.height[0], `height ${r.height}`);
  });
  check(".talos-flag--sm: 1px 8px padding, 2xs text, shorter than a flag", () => {
    assert.equal(r.flag.pad, "1px 8px");
    assert.equal(r.flag.fs, r.flag.xs2);
    assert.ok(r.flag.h < r.flag.base, `${r.flag.h} vs ${r.flag.base}`);
  });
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
async function brandChecks(page: Page, brandHex: string) {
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

async function dialogChecks(page: Page) {
  await page.focus("#dlg-open");
  await page.keyboard.press("Enter");
  const open = await page.evaluate(() => {
    const d = document.getElementById("dlg") as HTMLDialogElement;
    const r = d.getBoundingClientRect();
    // a fixed layer at the maximum z-index must still sit under a top-layer dialog
    const block = document.body.appendChild(document.createElement("div"));
    block.style.cssText = "position:fixed;inset:0;z-index:2147483647";
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    block.remove();
    const cs = getComputedStyle(d);
    return {
      modal: d.matches(":modal"),
      topmost: d.contains(hit),
      backdrop: getComputedStyle(d, "::backdrop").backgroundColor,
      display: cs.display,
      clip: cs.clipPath !== "none",
      form: getComputedStyle(d.querySelector("form")!).display,
      width: r.width,
      focus: document.activeElement?.id,
    };
  });
  check("dialog: showModal() puts it in the top layer, above a max z-index layer", () => assert.ok(open.modal && open.topmost, JSON.stringify(open)));
  check("dialog: ::backdrop paints --talos-overlay-scrim", () => assert.equal(open.backdrop, "rgba(0, 0, 0, 0.66)"));
  check("dialog: open panel is a chamfered flex column, its form display: contents, 32rem wide", () => {
    assert.ok(open.display === "flex" && open.clip && open.form === "contents", JSON.stringify(open));
    assert.equal(open.width, 512);
  });
  check("dialog: focus moves to the first control inside", () => assert.equal(open.focus, "dlg-cancel"));
  await page.addStyleTag({ content: "#dlg::backdrop { background: transparent }" });
  await page.evaluate(() => document.getElementById("dlg")!.setAttribute("data-cuts", "tr:14,bl:14"));
  await cornerChecks(page, "#dlg");
  await page.keyboard.press("Escape");
  const closed = await page.evaluate(() => ({ open: (document.getElementById("dlg") as HTMLDialogElement).open, focus: document.activeElement?.id }));
  check("dialog: Esc closes it and returns focus to the opener", () => assert.deepEqual(closed, { open: false, focus: "dlg-open" }));

  await page.click("#dlg-open");
  await page.click("#dlg-ok");
  const submitted = await page.evaluate(() => {
    const d = document.getElementById("dlg") as HTMLDialogElement;
    return { open: d.open, value: d.returnValue };
  });
  check("dialog: a <form method=dialog> submitter closes it with its value", () => assert.deepEqual(submitted, { open: false, value: "confirm" }));

  await page.click("#dlg-open");
  await page.mouse.click(5, 5);
  const dismissed = await page.evaluate(() => (document.getElementById("dlg") as HTMLDialogElement).open);
  check("dialog: closedby=any closes on a backdrop click", () => assert.equal(dismissed, false));

  const widths = await page.evaluate(() => {
    const d = document.getElementById("dlg") as HTMLDialogElement;
    const w = (cls: string) => {
      d.className = `talos-dialog ${cls}`;
      d.showModal();
      const r = d.getBoundingClientRect().width;
      d.close();
      return r;
    };
    const out = { sm: w("talos-dialog--sm"), lg: w("talos-dialog--lg"), full: w("talos-dialog--full") };
    d.className = "talos-dialog";
    return out;
  });
  check("dialog: --sm 24rem, --lg 48rem, --full is --lg on a wide viewport", () => assert.deepEqual(widths, { sm: 384, lg: 768, full: 768 }));
  await page.setViewportSize({ width: 390, height: 700 });
  const narrow = await page.evaluate(() => {
    const d = document.getElementById("dlg") as HTMLDialogElement;
    const box = (cls: string) => {
      d.className = `talos-dialog ${cls}`;
      d.showModal();
      const r = d.getBoundingClientRect();
      const clip = getComputedStyle(d).clipPath;
      d.close();
      return { w: r.width, h: r.height, x: r.left, y: r.top, clip };
    };
    const out = { full: box("talos-dialog--full"), lg: box("talos-dialog--lg") };
    d.className = "talos-dialog";
    return out;
  });
  await page.setViewportSize({ width: 1300, height: 1200 });
  check("dialog: --full fills a 390x700 viewport with no cuts", () => {
    const f = narrow.full;
    assert.ok(f.w === 390 && f.h === 700 && f.x === 0 && f.y === 0, JSON.stringify(f));
    assert.ok(!/calc\(100% - 14px\)/.test(f.clip), f.clip);
  });
  check("dialog: --lg stays inside a 390px viewport (16px inset)", () => assert.equal(narrow.lg.w, 358));

  const motion = async () =>
    page.evaluate(() => {
      const d = document.getElementById("dlg") as HTMLDialogElement;
      d.showModal();
      const cs = getComputedStyle(d);
      const r = { duration: cs.transitionDuration, behavior: cs.transitionBehavior, props: cs.transitionProperty };
      d.close();
      return r;
    });
  const reduced = await motion();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const full = await motion();
  await page.emulateMedia({ reducedMotion: "reduce" });
  check("dialog: reduced motion opens and closes at once", () => assert.ok(reduced.duration.split(",").every((d) => parseFloat(d) === 0), reduced.duration));
  check("dialog: otherwise it transitions opacity, transform, overlay and display (allow-discrete)", () => {
    assert.ok(parseFloat(full.duration) > 0, full.duration);
    assert.equal(full.props, "opacity, transform, overlay, display");
    assert.ok(full.behavior.includes("allow-discrete"), full.behavior);
  });

  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  const fc = await page.evaluate(() => {
    const d = document.getElementById("dlg") as HTMLDialogElement;
    d.showModal();
    const cs = getComputedStyle(d);
    const r = { clip: cs.clipPath, border: `${cs.borderTopStyle} ${cs.borderTopWidth}` };
    d.close();
    return r;
  });
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "none" });
  check("forced colors: the dialog drops the clip and keeps a full border", () => assert.deepEqual(fc, { clip: "none", border: "solid 1px" }));
}

async function accordionChecks(page: Page) {
  const state = () => page.evaluate(() => ["acc-a", "acc-b", "acc-c"].map((id) => (document.getElementById(id) as HTMLDetailsElement).open));
  const chevron = () => page.evaluate(() => ["acc-a", "acc-b"].map((id) => getComputedStyle(document.querySelector(`#${id} > summary`)!, "::after").transform));
  const before = await chevron();
  await page.click("#acc-b > summary");
  const afterClick = await state();
  const after = await chevron();
  check("accordion: opening one item of a named group closes the open one", () => assert.deepEqual(afterClick, [false, true, false]));
  check("accordion: the chevron turns when its item opens", () => {
    assert.notEqual(before[0], before[1]);
    assert.deepEqual(after, [before[1], before[0]]);
  });
  await page.focus("#acc-c > summary");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const s = document.querySelector("#acc-c > summary")!;
    const cs = getComputedStyle(s);
    return { visible: s.matches(":focus-visible"), style: cs.outlineStyle, display: cs.display, marker: getComputedStyle(s, "::marker").content };
  });
  check("accordion: a keyboard-focused summary draws the house ring", () => assert.ok(ring.visible && ring.style === "solid", JSON.stringify(ring)));
  check("accordion: the summary row is flex with no native marker", () => assert.equal(ring.display, "flex"));
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  const fcRing = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector("#acc-c > summary")!);
    return { style: cs.outlineStyle, color: cs.outlineColor };
  });
  const highlight = await page.evaluate(() => {
    const p = document.body.appendChild(document.createElement("span"));
    p.style.color = "Highlight";
    const c = getComputedStyle(p).color;
    p.remove();
    return c;
  });
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "none" });
  check("forced colors: a focused summary keeps a Highlight ring", () => assert.deepEqual(fcRing, { style: "solid", color: highlight }, JSON.stringify({ fcRing, highlight })));
  await page.keyboard.press("Enter");
  const afterKey = await state();
  check("accordion: Enter on a summary opens it and closes the others", () => assert.deepEqual(afterKey, [false, false, true]));

  const content = () =>
    page.evaluate(() => {
      const cs = getComputedStyle(document.getElementById("acc-a")!, "::details-content");
      return { duration: cs.transitionDuration, props: cs.transitionProperty, size: cs.blockSize };
    });
  const reduced = await content();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const animated = await content();
  // getAnimations() does not list ::details-content transitions, so sample the height,
  // after the transitions the media switch itself started have settled.
  const heights = await page.evaluate(async () => {
    const d = document.getElementById("acc-a") as HTMLDetailsElement;
    await new Promise((r) => setTimeout(r, 500));
    const h = [d.getBoundingClientRect().height];
    d.open = true;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 40));
      h.push(d.getBoundingClientRect().height);
    }
    return h;
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  check("accordion: reduced motion opens a section at once", () => assert.ok(parseFloat(reduced.duration) === 0, JSON.stringify(reduced)));
  check("accordion: otherwise a closed section's content is 0 tall and transitions block-size", () => {
    assert.equal(animated.size, "0px");
    assert.ok(animated.props.startsWith("block-size") && parseFloat(animated.duration) > 0, JSON.stringify(animated));
  });
  check("accordion: opening grows the section through intermediate heights", () => {
    const [start, end] = [heights[0], heights.at(-1)!];
    assert.ok(end > start && heights.some((h) => h > start + 1 && h < end - 1), JSON.stringify(heights));
  });

  const edges = await page.evaluate(() => {
    const read = (id: string) => {
      const cs = getComputedStyle(document.getElementById(id)!);
      return { top: `${cs.borderTopWidth} ${cs.borderTopColor}`, bottom: `${cs.borderBottomWidth} ${cs.borderBottomColor}`, clip: cs.clipPath };
    };
    const probe = document.body.appendChild(document.createElement("span"));
    probe.style.color = "var(--talos-edge-subtle)";
    const subtle = getComputedStyle(probe).color;
    probe.remove();
    return { chamfer: read("acc-chamfer"), plain: read("acc-b"), subtle };
  });
  check("accordion: a chamfered item keeps the engine's edge on every side", () => {
    assert.equal(edges.chamfer.bottom, edges.chamfer.top, JSON.stringify(edges));
    assert.ok(edges.chamfer.clip.startsWith("polygon"), JSON.stringify(edges));
  });
  check("accordion: a plain item keeps its 1px subtle hairline below and no clip", () => {
    assert.equal(edges.plain.bottom, `1px ${edges.subtle}`, JSON.stringify(edges));
    assert.equal(edges.plain.clip, "none");
  });
}

async function commandChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-command.ts")], target: "browser" });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-command") !== undefined);
  await page.evaluate(() => {
    const w = window as unknown as { cmdSelected: string[] };
    w.cmdSelected = [];
    document.addEventListener("talos:select", (e) => w.cmdSelected.push((e as CustomEvent<{ value: string }>).detail.value));
  });
  const state = () =>
    page.evaluate(() => {
      const dialog = document.getElementById("cmd-dialog") as HTMLDialogElement;
      const host = document.getElementById("cmd")!;
      const root = host.shadowRoot!;
      const input = root.querySelector("input")!;
      const active = root.getElementById(input.getAttribute("aria-activedescendant") ?? "");
      return {
        open: dialog.open,
        modal: dialog.matches(":modal"),
        focus: document.activeElement?.id,
        inInput: root.activeElement === input,
        visible: [...root.querySelectorAll<HTMLElement>(".option")].filter((o) => o.offsetParent !== null).map((o) => (o.querySelector(".label") ?? o).textContent),
        active: active ? (active.querySelector(".label") ?? active).textContent : null,
        hash: location.hash,
        selected: (window as unknown as { cmdSelected: string[] }).cmdSelected.splice(0),
      };
    });

  await page.focus("#cmd-opener");
  await page.keyboard.press("ControlOrMeta+k");
  // A max-z fixed cover over the whole page: only a top-layer dialog is still hit at its centre.
  const top = await page.evaluate(() => {
    const cover = document.createElement("div");
    cover.style.cssText = "position:fixed;inset:0;z-index:2147483647";
    document.body.append(cover);
    const r = document.getElementById("cmd-dialog")!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
    cover.remove();
    return document.getElementById("cmd-dialog")!.contains(hit);
  });
  const opened = await state();
  check("command: mod+k opens the palette modal, focus in the search field", () =>
    assert.ok(opened.open && opened.modal && opened.focus === "cmd" && opened.inInput, JSON.stringify(opened)));
  check("command: the dialog paints in the top layer, above a max z-index cover", () => assert.equal(top, true));
  check("command: all items listed, the first active", () =>
    assert.deepEqual({ visible: opened.visible, active: opened.active }, { visible: ["Rerun last", "Start run", "Settings", "Logs"], active: "Rerun last" }));
  await page.keyboard.type("set");
  const filtered = await state();
  check("command: typing filters the items and activates the first match", () =>
    assert.deepEqual({ visible: filtered.visible, active: filtered.active }, { visible: ["Settings"], active: "Settings" }, JSON.stringify(filtered)));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash === "#cmd-settings", null, { timeout: 2000 }).catch(() => {});
  const chosen = await state();
  check("command: Enter fires talos:select, closes, navigates the link and returns focus", () =>
    assert.deepEqual({ open: chosen.open, selected: chosen.selected, hash: chosen.hash, focus: chosen.focus }, { open: false, selected: ["#cmd-settings"], hash: "#cmd-settings", focus: "cmd-opener" }, JSON.stringify(chosen)));
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("ArrowDown");
  const moved = await state();
  check("command: reopening starts from an empty query; ArrowDown moves to the second item", () =>
    assert.deepEqual({ visible: moved.visible, active: moved.active }, { visible: ["Rerun last", "Start run", "Settings", "Logs"], active: "Start run" }, JSON.stringify(moved)));
  await page.keyboard.press("Escape");
  const escaped = await state();
  check("command: Esc closes it and returns focus to the opener", () => assert.deepEqual({ open: escaped.open, focus: escaped.focus }, { open: false, focus: "cmd-opener" }));
  await page.click("#cmd-trigger");
  const viaOpener = await state();
  check("command: data-talos-dialog-open opens it with focus in the search field", () => assert.ok(viaOpener.open && viaOpener.inInput, JSON.stringify(viaOpener)));
  await page.keyboard.press("Escape");
  await page.evaluate(() => history.replaceState(null, "", location.pathname));
}

async function dialogOpenerChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/dialog.ts")], target: "browser", format: "esm" });
  const src = (await bundle.outputs[0].text()).replace(/^export\s*\{[^}]*\};?\s*$/m, "");
  await page.addScriptTag({ content: `${src}\nwindow.__talosEvents = [];\nfor (const t of ["talos:open", "talos:close"]) document.addEventListener(t, (e) => window.__talosEvents.push([t, e.target.id, e.detail.returnValue ?? e.detail.opener?.id]));\ninstallDialogOpener();` });
  /** Waits for `n` events (the browser fires `close` in a later task), then drains them. */
  const events = async (n = 2) => {
    await page.waitForFunction((n) => (window as unknown as { __talosEvents: unknown[] }).__talosEvents.length >= n, n, { timeout: 2000 }).catch(() => {});
    return page.evaluate(() => (window as unknown as { __talosEvents: string[][] }).__talosEvents.splice(0));
  };
  const state = (id: string) => page.evaluate((id) => ({ open: (document.getElementById(id) as HTMLDialogElement).open, focus: document.activeElement?.id }), id);

  await page.focus("#op-open");
  await page.keyboard.press("Enter");
  const opened = await state("op");
  check("opener: data-talos-dialog-open opens it modal and emits talos:open once", () => assert.ok(opened.open, JSON.stringify(opened)));
  const inside: (string | undefined)[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    inside.push(await page.evaluate(() => {
      const a = document.activeElement;
      if (a === document.body) return "browser-ui";
      return document.getElementById("op")!.contains(a) ? a!.id : `outside:${a?.id}`;
    }));
  }
  // Chromium lets Tab leave the document for the browser's own UI (activeElement is body) and cycles
  // back; the trap is that no control of the inert page behind the dialog ever takes focus.
  check("opener: Tab never reaches the page behind the open dialog (focus trap)", () => assert.ok(inside.every((id) => id && !id.startsWith("outside:")), JSON.stringify(inside)));
  await page.keyboard.press("Escape");
  const escaped = await state("op");
  check("opener: Esc closes it and focus returns to the opener", () => assert.deepEqual(escaped, { open: false, focus: "op-open" }));
  const escEvents = await events();
  check("opener: talos:open then talos:close fire once each", () => assert.deepEqual(escEvents, [["talos:open", "op", "op-open"], ["talos:close", "op", ""]], JSON.stringify(escEvents)));

  await page.click("#op-open");
  await page.click("#op-save");
  const saved = { ...(await state("op")), value: await page.evaluate(() => (document.getElementById("op") as HTMLDialogElement).returnValue), events: await events() };
  check("opener: data-talos-dialog-close value becomes returnValue and talos:close detail", () =>
    assert.deepEqual(saved, { open: false, focus: "op-open", value: "save", events: [["talos:open", "op", "op-open"], ["talos:close", "op", "save"]] }, JSON.stringify(saved)));

  await page.click("#op-open");
  await page.mouse.click(5, 5);
  const dismissed = { ...(await state("op")), events: await events() };
  check("opener: a closedby=any backdrop click closes it and emits talos:close once", () =>
    assert.deepEqual(dismissed, { open: false, focus: "op-open", events: [["talos:open", "op", "op-open"], ["talos:close", "op", ""]] }, JSON.stringify(dismissed)));

  const native = await page.evaluate(() => "commandForElement" in HTMLButtonElement.prototype);
  await page.click("#op-invoke");
  await page.keyboard.press("Escape");
  const invoked = { ...(await state("op")), events: await events() };
  check(`opener: commandfor/command="show-modal" (${native ? "native" : "polyfilled"}) opens, emits and returns focus`, () =>
    assert.deepEqual(invoked, { open: false, focus: "op-invoke", events: [["talos:open", "op", "op-invoke"], ["talos:close", "op", ""]] }, JSON.stringify(invoked)));

  await page.click("#al-open");
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  const alert = await state("al");
  check("opener: an alertdialog with closedby=none ignores Esc and the backdrop", () => assert.equal(alert.open, true));
  await page.click("#al-discard");
  const answered = { ...(await state("al")), events: await events() };
  check("opener: the alertdialog closes on its answer and returns focus", () =>
    assert.deepEqual(answered, { open: false, focus: "al-open", events: [["talos:open", "al", "al-open"], ["talos:close", "al", "discard"]] }, JSON.stringify(answered)));
  await page.waitForTimeout(150);
  const stray = await events(0);
  check("opener: no duplicate talos:open/talos:close arrives late", () => assert.deepEqual(stray, [], JSON.stringify(stray)));
}

/** src/filament/theme.css on a Filament 5 stand-in (filament.html): primary follows
 *  the brand over Filament's unlayered :root palette, and the scheme follows `.dark`. */
async function filamentChecks(page: Page) {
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

/**
 * A Livewire 4 morph (@alpinejs/morph with Livewire's morph config, test/livewire/fake-livewire.ts) of
 * test/visual/livewire.html. Without the adapter it closes the open menu and the open dialog (the control that
 * proves the fixture reproduces the defect); with it the menu, the dialog and the accordion section stay open,
 * in the top layer, focused and placed, while their text updates.
 */
async function livewireChecks(browser: Browser) {
  const here = dirname(fileURLToPath(import.meta.url));
  const bundle = await Bun.build({ entrypoints: [join(here, "livewire-demo.ts")], target: "browser", format: "esm" });
  const src = await bundle.outputs[0].text();
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const load = async (adapter: boolean) => {
    await page.goto(`${pathToFileURL(join(here, "livewire.html")).href}${adapter ? "" : "?adapter=0"}`);
    await page.addScriptTag({ content: src, type: "module" });
    await page.waitForFunction(() => "__lw" in window && document.querySelector("talos-menu-button [role=menu]") !== null);
  };
  const morph = (n: number) => page.evaluate((n) => (window as unknown as { __lw: { morph(n: number): void } }).__lw.morph(n), n);
  type W = Window & { __host?: Element; __focus?: Element | null; __rect?: DOMRect };

  try {
    await load(false);
    await page.focus("talos-menu-button button");
    await page.keyboard.press("ArrowDown");
    await page.evaluate(() => ((window as W).__host = document.querySelector("talos-menu-button")!));
    await morph(2);
    const menuControl = await page.evaluate(() => {
      const host = document.querySelector("talos-menu-button")!;
      return { same: host === (window as W).__host, open: host.hasAttribute("open"), shown: host.querySelector(".talos-menu")!.matches(":popover-open") };
    });
    await page.evaluate(() => (document.getElementById("lw-dialog") as HTMLDialogElement).showModal());
    await morph(3);
    const dialogControl = await page.evaluate(() => (document.getElementById("lw-dialog") as HTMLDialogElement).open);
    check("livewire morph: without the adapter it replaces the open menu and closes the open dialog", () =>
      assert.deepEqual({ ...menuControl, dialog: dialogControl }, { same: false, open: false, shown: false, dialog: false }));

    await load(true);
    await page.click("#lw-summary");
    await page.focus("talos-menu-button button");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.evaluate(() => {
      const w = window as W;
      w.__host = document.querySelector("talos-menu-button")!;
      w.__focus = document.activeElement;
      w.__rect = w.__host.querySelector(".talos-menu")!.getBoundingClientRect();
    });
    await morph(2);
    const menu = await page.evaluate(() => {
      const w = window as W;
      const host = document.querySelector("talos-menu-button")!;
      const m = host.querySelector(".talos-menu")!;
      const r = m.getBoundingClientRect();
      return {
        same: host === w.__host,
        open: host.hasAttribute("open"),
        shown: m.matches(":popover-open"),
        expanded: host.querySelector("button[slot=trigger]")!.getAttribute("aria-expanded"),
        focusKept: document.activeElement === w.__focus,
        focus: document.activeElement?.textContent,
        placed: Math.abs(r.top - w.__rect!.top) < 0.5 && Math.abs(r.left - w.__rect!.left) < 0.5,
        trigger: host.querySelector("button[slot=trigger]")!.textContent,
        section: (document.querySelector("#lw-section-text")!.parentElement as HTMLDetailsElement).open,
        sectionText: document.getElementById("lw-section-text")!.textContent,
        count: document.getElementById("lw-count")!.textContent,
      };
    });
    check("livewire morph: an open menu stays open in the top layer, placed, with focus on the same item, while its text updates", () =>
      assert.deepEqual(menu, { same: true, open: true, shown: true, expanded: "true", focusKept: true, focus: "Rename 2", placed: true, trigger: "Actions 2", section: true, sectionText: "Section 2", count: "render 2" }));

    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      (document.getElementById("lw-dialog") as HTMLDialogElement).showModal();
      document.getElementById("lw-dialog-input")!.focus();
      (window as W).__focus = document.activeElement;
    });
    await morph(3);
    const dialog = await page.evaluate(() => {
      const d = document.getElementById("lw-dialog") as HTMLDialogElement;
      const r = d.getBoundingClientRect();
      const host = document.querySelector("talos-menu-button")!;
      return {
        open: d.open,
        modal: d.matches(":modal"),
        topmost: d.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
        focusKept: document.activeElement === (window as W).__focus,
        text: document.getElementById("lw-dialog-text")!.textContent,
        section: (document.querySelector("#lw-section-text")!.parentElement as HTMLDetailsElement).open,
        menuClosed: !host.hasAttribute("open") && host.querySelector("button[slot=trigger]")!.getAttribute("aria-expanded") === "false",
        trigger: host.querySelector("button[slot=trigger]")!.textContent,
      };
    });
    check("livewire morph: an open modal dialog stays modal on top with its focus, its text updates; a closed menu stays closed and morphs", () =>
      assert.deepEqual(dialog, { open: true, modal: true, topmost: true, focusKept: true, text: "Dialog 3", section: true, menuClosed: true, trigger: "Actions 3" }));
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: DPR });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(kit);
  await page.evaluate(() => document.fonts.ready);
  console.log("corners (native bevel)");
  await cornerChecks(page);
  await bevelChecks(page);
  console.log("corners (fallback gradients)");
  await fallbackChecks(browser);
  console.log("styles");
  await styleChecks(page);
  console.log("window + terminal");
  await windowTerminalChecks(page);
  console.log("chips");
  await chipChecks(page);
  console.log("popover");
  await popoverChecks(page);
  console.log("combobox");
  await comboboxChecks(page);
  console.log("menu button");
  await menuButtonChecks(page);
  console.log("lists");
  await listChecks(await browser.newPage({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: DPR }));
  console.log("collections");
  await collectionChecks(await browser.newPage({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: DPR }));
  console.log("focus");
  await focusChecks(page);
  console.log("motion");
  await motionChecks(page);
  console.log("forced colors / hidden");
  await forcedColorChecks(page);
  console.log("band cue");
  await bandCueChecks(page);
  console.log("light scheme");
  await lightSchemeChecks(page);
  console.log("sizes");
  await sizeChecks(page);
  console.log("density");
  await densityChecks(page);
  console.log("brand");
  await brandChecks(page, "#0273aa");
  await brandChecks(page, "#f59e0b");
  console.log("dialog");
  await dialogChecks(page);
  console.log("dialog opener");
  await dialogOpenerChecks(page);
  console.log("command palette");
  await commandChecks(page);
  console.log("accordion");
  await accordionChecks(page);
  console.log("filament theme");
  await filamentChecks(page);
  console.log("date picker");
  await datePickerChecks(await browser.newPage({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: DPR }));
  console.log("livewire morph");
  await livewireChecks(browser);
  console.log("form inputs");
  await formInputChecks(browser, check);
} finally {
  await browser.close();
}
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall chamfer contract checks passed");
