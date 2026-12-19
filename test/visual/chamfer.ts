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
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { formInputChecks } from "./form-inputs";
import { DPR, check, failures, kit } from "./harness";
import { cornerChecks } from "./corners";
import { shadowCutChecks } from "./shadow-cuts";
import { comboboxChecks, menuButtonChecks, popoverChecks } from "./overlays";
import { datePickerChecks } from "./date-picker";
import { brandChecks, filamentChecks, lightSchemeChecks } from "./theming";
import { commandChecks, dialogChecks, dialogOpenerChecks } from "./dialogs";
import { livewireChecks } from "./livewire-morph";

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
  await shadowCutChecks(browser);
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
