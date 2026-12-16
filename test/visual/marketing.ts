/**
 * Real-browser contract for the marketing page sections (src/talos-marketing.css)
 * on test/visual/marketing.html, which uses the CSS alone (no Astro wrapper).
 * Run: bun run test:visual:marketing   (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to reuse a cached Chromium)
 *
 * Screenshots every section, desktop and phone width, into TALOS_MARKETING_SHOTS
 * (default test/visual/.shots/marketing), then checks the behaviour the sections
 * promise: chamfered surfaces, the highlighted plan's weight with and without
 * colour, the logo marquee under each motion preference, the stretched article
 * link, release anchors clearing the navbar, the stacked phone layout, and the
 * two composed web components.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = pathToFileURL(join(here, "marketing.html")).href;
const out = process.env.TALOS_MARKETING_SHOTS || join(here, ".shots/marketing");
mkdirSync(out, { recursive: true });

const SECTIONS = [
  "page-heading", "call-to-action", "feature-grid", "pricing-card", "testimonials", "logo-row",
  "article-grid", "contact-form-section", "sign-in-form", "page-not-found", "release-notes", "preview-card",
];

let failed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n")[0]}`);
  }
}

async function inject(page: Page) {
  for (const tag of ["talos-password-field", "talos-popover"]) {
    const bundle = await Bun.build({ entrypoints: [join(here, `../../src/wc/register/${tag}.ts`)], target: "browser" });
    await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  }
  await page.waitForFunction(() => customElements.get("talos-password-field") && customElements.get("talos-popover"));
  await page.evaluate(() => document.fonts.ready);
}

async function shoot(page: Page, suffix: string) {
  for (const s of SECTIONS) {
    const el = page.locator(`#s-${s}`);
    const box = await el.boundingBox();
    check(`${s} renders (${suffix})`, () => assert.ok(box && box.height > 40 && box.width > 200, JSON.stringify(box)));
    await el.screenshot({ path: join(out, `${s}-${suffix}.png`), animations: "disabled" });
  }
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(fixture);
  await inject(page);

  console.log("desktop");
  const surfaces = await page.evaluate(() =>
    [".talos-cta", ".talos-feature", ".talos-plan", ".talos-testimonial", ".talos-article-card", ".talos-contact__aside", ".talos-signin"].map((sel) => [sel, getComputedStyle(document.querySelector(sel)!).clipPath]),
  );
  for (const [sel, clip] of surfaces) check(`${sel} is chamfered by the engine`, () => assert.match(clip, /^polygon/));

  const plans = await page.evaluate(() => {
    const cs = (id: string) => getComputedStyle(document.getElementById(id)!);
    const ex = getComputedStyle(document.getElementById("excluded")!, "::before");
    return { free: cs("plan-free").borderTopColor, pro: cs("plan-pro").borderTopColor, flag: document.querySelector("#plan-pro .talos-plan__flag")!.textContent, exGlyph: ex.content, exText: document.getElementById("excluded")!.textContent!.trim() };
  });
  check("featured plan has a stronger edge than a standard plan", () => assert.notEqual(plans.pro, plans.free));
  check("featured plan names itself in text, not colour alone", () => assert.equal(plans.flag, "Recommended"));
  check("excluded feature: dash glyph with empty alt, spoken as Not included", () => {
    assert.match(plans.exGlyph, /–/);
    assert.match(plans.exText, /^Not included:/);
  });

  const marquee = await page.evaluate(() => {
    const lists = document.querySelectorAll("#logos-marquee .talos-logos__list");
    return { anim: getComputedStyle(lists[0]).animationName, copy: getComputedStyle(lists[1]).display, wrapAnim: getComputedStyle(document.querySelector("#logos-wrap .talos-logos__list")!).animationName };
  });
  check("marquee scrolls when motion is allowed; the plain row does not", () => assert.deepEqual(marquee, { anim: "talos-logos-scroll", copy: "flex", wrapAnim: "none" }));

  const article = await page.evaluate(() => {
    const card = document.getElementById("article-1")!;
    card.scrollIntoView({ block: "center" });
    const r = card.querySelector(".talos-article-card__media")!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit?.closest("a")?.className ?? hit?.className;
  });
  check("a press anywhere on the article card lands on its title link", () => assert.equal(article, "talos-article-card__link"));

  const release = await page.evaluate(() => ({
    margin: getComputedStyle(document.getElementById("v0-18-0")!).scrollMarginTop,
    navH: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--talos-nav-h")) * parseFloat(getComputedStyle(document.documentElement).fontSize),
  }));
  check("release anchors land below the fixed navbar", () => assert.equal(parseFloat(release.margin), release.navH));

  const pw = await page.evaluate(() => {
    const el = document.getElementById("si-pw")!;
    return { upgraded: !!el.shadowRoot?.querySelector('[part~="reveal"]'), input: el.querySelector("input")!.type };
  });
  check("sign-in password field upgrades around the native input", () => assert.deepEqual(pw, { upgraded: true, input: "password" }));

  await shoot(page, "desktop");

  await page.hover("#peek-trigger");
  await page.waitForFunction(() => document.getElementById("peek")!.hasAttribute("open"));
  const card = await page.evaluate(() => {
    const r = document.querySelector("#peek .talos-preview-card")!.getBoundingClientRect();
    return { w: r.width, h: r.height, inPara: document.getElementById("peek")!.parentElement!.id };
  });
  check("preview card opens in the popover on hover", () => assert.ok(card.w > 200 && card.h > 60, JSON.stringify(card)));
  check("preview card markup stays inside its paragraph", () => assert.equal(card.inPara, "peek-para"));
  await page.screenshot({ path: join(out, "preview-card-open.png"), animations: "disabled", clip: await page.locator("#s-preview-card").boundingBox().then((b) => ({ x: b!.x, y: b!.y, width: b!.width, height: 240 })) });
  await page.mouse.move(0, 0);

  console.log("reduced motion");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await page.evaluate(() => {
    const lists = document.querySelectorAll("#logos-marquee .talos-logos__list");
    return { anim: getComputedStyle(lists[0]).animationName, copy: getComputedStyle(lists[1]).display, wrap: getComputedStyle(lists[0]).flexWrap, arrow: getComputedStyle(document.querySelector(".talos-article-card__arrow")!).transitionDuration };
  });
  check("reduced motion: marquee stops, the copy hides, the row wraps", () => assert.deepEqual({ ...reduced, arrow: undefined }, { anim: "none", copy: "none", wrap: "wrap", arrow: undefined }));
  check("reduced motion: article arrow has no transition", () => assert.ok(reduced.arrow.split(",").every((d) => parseFloat(d) === 0), reduced.arrow));
  await page.locator("#s-logo-row").screenshot({ path: join(out, "logo-row-reduced.png") });

  console.log("forced colors");
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  const forced = await page.evaluate(() => {
    const cs = (id: string) => getComputedStyle(document.getElementById(id)!);
    return { pro: cs("plan-pro").borderTopWidth, free: cs("plan-free").borderTopWidth, clip: cs("plan-pro").clipPath };
  });
  check("forced colors: squared box, featured plan keeps a heavier border", () => assert.deepEqual(forced, { pro: "3px", free: "1px", clip: "none" }));
  await page.locator("#s-pricing-card").screenshot({ path: join(out, "pricing-card-forced.png") });
  await page.emulateMedia({ forcedColors: "none", reducedMotion: "no-preference" });

  console.log("phone");
  await page.setViewportSize({ width: 390, height: 900 });
  const phone = await page.evaluate(() => {
    const cols = (sel: string) => getComputedStyle(document.querySelector(sel)!).gridTemplateColumns.split(" ").length;
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return { contact: cols(".talos-contact"), release: cols(".talos-release"), pricing: cols(".talos-pricing"), overflow };
  });
  check("phone: contact, release and pricing stack to one column, no sideways scroll", () => assert.deepEqual(phone, { contact: 1, release: 1, pricing: 1, overflow: 0 }));
  await shoot(page, "phone");
} finally {
  await browser.close();
}

console.log(`\nshots: ${out}`);
if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("marketing: all checks pass");
