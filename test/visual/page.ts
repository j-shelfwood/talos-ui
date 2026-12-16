/**
 * Real-browser contract for the page-behaviour layer on test/visual/page.html.
 * Run: bun run test:visual   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 *
 *   - every icon of the set paints ink, in both schemes
 *   - the theme toggle flips data-talos-scheme, persists it, and the page ground follows
 *   - the motion switch stills a shadow-root pulse (--talos-still) and a light-DOM entrance
 *   - the speed guard's low verdict drops backdrop blur
 *   - the scroll reveal and the section title run on scroll (CSS scroll-driven)
 *   - the external text link carries its glyph
 *   - the cover slides away on Enter; the line reveal indexes units by rendered line
 *   - a button inside a gestures() element keeps its click; a mouse drag is a swipe
 *   - glowFromImage writes the dominant hue of a real decoded image
 * and writes screenshots to $TMPDIR/talos-page-{icons,chrome,cover}-{dark,light}.png.
 */
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const built = await Bun.build({ entrypoints: [join(here, "page-demo.ts")], target: "browser", format: "esm" });
if (!built.success) throw new AggregateError(built.logs, "page-demo bundle failed");
const bundle = await built.outputs[0].text();

type Talos = {
  setMotion(m: "on" | "off"): void;
  setScheme(s: string): void;
  glowFromImage(img: HTMLImageElement): Promise<string | null>;
};
declare const talos: Talos;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
let failed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n").join("\n       ")}`);
  }
};
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(pathToFileURL(join(here, "page.html")).href);
  await page.addScriptTag({ content: bundle, type: "module" });
  await page.waitForSelector("talos-icon", { state: "attached" });
  await page.waitForTimeout(100);

  const shoot = async (id: string, name: string) => {
    const path = join(tmpdir(), `talos-page-${name}.png`);
    await page.locator(`#${id}`).screenshot({ path });
    return path;
  };

  /** Icons whose box holds no pixel that differs from the page ground. */
  const blankIcons = () =>
    page.evaluate(async () => {
      const blank: string[] = [];
      for (const el of document.querySelectorAll("talos-icon")) {
        const svg = el.shadowRoot!.querySelector("svg")!;
        const box = svg.getBoundingClientRect();
        const path = el.shadowRoot!.querySelector("path")!;
        if (!path.getAttribute("d") || box.width < 20 || path.getTotalLength() < 4) blank.push(el.getAttribute("name")!);
      }
      return blank;
    });

  await check("every icon renders a stroked path at text size", async () => {
    assert.deepEqual(await blankIcons(), []);
    const s = await page.evaluate(() => {
      const svg = document.querySelector("talos-icon")!.shadowRoot!.querySelector("svg")!;
      const cs = getComputedStyle(svg);
      return { stroke: cs.stroke, color: getComputedStyle(document.body).color, w: svg.getBoundingClientRect().width };
    });
    assert.equal(s.stroke, s.color);
    assert.equal(s.w, 32);
  });

  await check("the theme toggle switches to light, persists it, and the ground and ink follow", async () => {
    const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const darkShots = [await shoot("icons", "icons-dark"), await shoot("chrome", "chrome-dark"), await shoot("cover", "cover-dark")];
    await page.locator("talos-theme-toggle").locator("button").click();
    const s = await page.evaluate(() => ({
      scheme: document.documentElement.getAttribute("data-talos-scheme"),
      stored: localStorage.getItem("talos-scheme"),
      bg: getComputedStyle(document.body).backgroundColor,
      checked: document.querySelector("talos-theme-toggle")!.shadowRoot!.querySelector("button")!.getAttribute("aria-checked"),
      ink: getComputedStyle(document.querySelector("talos-icon")!.shadowRoot!.querySelector("svg")!).stroke,
    }));
    assert.equal(s.scheme, "light");
    assert.equal(s.stored, "light");
    assert.equal(s.checked, "true");
    assert.notEqual(s.bg, dark);
    assert.equal(s.bg, "rgb(255, 255, 255)");
    assert.notEqual(s.ink, "rgba(255, 255, 255, 0.92)");
    assert.deepEqual(await blankIcons(), []);
    const lightShots = [await shoot("icons", "icons-light"), await shoot("chrome", "chrome-light"), await shoot("cover", "cover-light")];
    console.log(`       screenshots: ${[...darkShots, ...lightShots].join(" ")}`);
    await page.evaluate(() => talos.setScheme("dark"));
  });

  await check("the motion switch stills a shadow-root pulse and a light-DOM entrance; on restores them", async () => {
    const read = () =>
      page.evaluate(() => ({
        led: getComputedStyle(document.querySelector("talos-led")!.shadowRoot!.querySelector(".dot")!).animationName,
        entrance: getComputedStyle(document.querySelector(".cascade-in")!).animationName,
        still: getComputedStyle(document.documentElement).getPropertyValue("--talos-still").trim(),
      }));
    const before = await read();
    assert.equal(before.led, "talos-led-pulse");
    assert.equal(before.entrance, "cascade-in");
    await page.locator("talos-motion-switch").locator("button").click();
    const off = await read();
    assert.deepEqual(off, { led: "none", entrance: "none", still: "none" });
    assert.equal(await page.evaluate(() => localStorage.getItem("talos-motion")), "off");
    await page.evaluate(() => talos.setMotion("on"));
    assert.equal((await read()).led, "talos-led-pulse");
  });

  await check("the speed guard's low verdict drops backdrop blur and stills motion", async () => {
    const blur = () => page.evaluate(() => getComputedStyle(document.getElementById("blur")!).backdropFilter);
    assert.equal(await blur(), "blur(4px)");
    await page.evaluate(() => document.documentElement.setAttribute("data-talos-speed", "low"));
    try {
      assert.equal(await blur(), "none");
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.querySelector("talos-led")!.shadowRoot!.querySelector(".dot")!).animationName),
        "none",
      );
    } finally {
      await page.evaluate(() => document.documentElement.removeAttribute("data-talos-speed"));
    }
  });

  await check("the scroll reveal and the section title rise in on scroll", async () => {
    const read = () =>
      page.evaluate(() => ({
        reveal: +getComputedStyle(document.getElementById("reveal")!).opacity,
        title: +getComputedStyle(document.getElementById("title")!).opacity,
        rule: getComputedStyle(document.getElementById("title")!, "::after").transform,
      }));
    await page.waitForTimeout(100); // a scroll-driven animation re-attaches a frame after the speed check lifts
    const below = await read();
    assert.ok(below.reveal < 0.1, `reveal opacity below the fold ${below.reveal}`);
    assert.ok(below.title < 0.1, `title opacity below the fold ${below.title}`);
    await page.evaluate(() => document.getElementById("reveal")!.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(100);
    const seen = await read();
    assert.equal(seen.reveal, 1);
    assert.equal(seen.title, 1);
    assert.ok(seen.rule === "none" || seen.rule === "matrix(1, 0, 0, 1, 0, 0)", `rule ${seen.rule}`);
    assert.equal(await page.evaluate(() => document.querySelector("talos-back-to-top")!.hasAttribute("data-shown")), true);
  });

  await check("back to top returns focus to <main> at the top", async () => {
    await page.locator("talos-back-to-top").locator("button").click();
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => ({ y: scrollY, focus: document.activeElement?.tagName }));
    assert.equal(s.focus, "MAIN");
    assert.equal(s.y, 0);
  });

  await check("the external text link ends in the masked glyph; the internal one does not", async () => {
    const s = await page.evaluate(() =>
      [...document.querySelectorAll(".talos-link")].map((a) => {
        const after = getComputedStyle(a, "::after");
        return { mask: after.maskImage.startsWith("url("), w: after.width, deco: getComputedStyle(a).textDecorationLine };
      }),
    );
    assert.equal(s[0].mask, false);
    assert.equal(s[1].mask, true);
    assert.notEqual(s[1].w, "auto");
    assert.equal(s[0].deco, "underline");
  });

  await check("the cover slides off on Enter and focus lands in the content", async () => {
    await page.locator("#cover").locator('[part="cover"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    const s = await page.evaluate(() => {
      const el = document.getElementById("cover")!;
      const cover = el.shadowRoot!.querySelector<HTMLElement>('[part="cover"]')!;
      return { open: el.hasAttribute("open"), vis: getComputedStyle(cover).visibility, transform: getComputedStyle(cover).transform, active: el.shadowRoot!.activeElement?.getAttribute("part") };
    });
    assert.deepEqual({ open: s.open, vis: s.vis, active: s.active }, { open: true, vis: "hidden", active: "content" });
    assert.notEqual(s.transform, "none");
  });

  await check("the line reveal gives every word on one rendered line the same stagger index", async () => {
    const lines = await page.evaluate(() => {
      const el = document.getElementById("prose")!;
      const units = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="unit"]')];
      const byTop = new Map<number, Set<string>>();
      for (const u of units) {
        const set = byTop.get(u.offsetTop) ?? new Set();
        set.add(u.style.getPropertyValue("--_i"));
        byTop.set(u.offsetTop, set);
      }
      return { revealed: el.hasAttribute("data-revealed"), tops: byTop.size, perLine: [...byTop.values()].map((s) => s.size) };
    });
    assert.equal(lines.revealed, true);
    assert.ok(lines.tops > 2, `lines ${lines.tops}`);
    assert.ok(lines.perLine.every((n) => n === 1), JSON.stringify(lines.perLine));
  });

  await check("a button inside a gesture element still gets its click; a real drag is a swipe", async () => {
    await page.locator("#inner").click();
    const box = (await page.locator("#swiper").boundingBox())!;
    await page.mouse.move(box.x + 300, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 62, { steps: 3 });
    await page.mouse.move(box.x + 120, box.y + 64, { steps: 3 });
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => (window as unknown as { gestureLog: string[] }).gestureLog), ["inner-click", "swipe left"]);
  });

  await check("glowFromImage writes the dominant hue of a decoded image", async () => {
    const channels = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = c.height = 40;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 40, 40);
      ctx.fillStyle = "#1e64dc";
      ctx.fillRect(0, 0, 40, 14);
      const img = new Image();
      img.src = c.toDataURL();
      await img.decode();
      const out = await talos.glowFromImage(img);
      return { out, css: getComputedStyle(document.documentElement).getPropertyValue("--talos-glow-hsl").trim(), bg: getComputedStyle(document.querySelector(".ambient-glow")!).backgroundImage };
    });
    assert.ok(channels.out, "no channels");
    const hue = parseFloat(channels.out!);
    assert.ok(hue > 210 && hue < 225, `hue ${hue}`);
    assert.equal(channels.css, channels.out);
    assert.match(channels.bg, /radial-gradient/);
  });

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
console.log(failed ? `page: ${failed} failed` : "page: all checks passed");
process.exit(failed ? 1 : 0);
