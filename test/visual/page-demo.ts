/**
 * Bundled into test/visual/page.html by page.ts: registers the elements the page uses and exposes the page
 * modules. Defined by hand because package.json `sideEffects` lets the bundler drop a bare `import "…/index"`.
 */
import { TalosBackToTop, TalosCover, TalosIcon, TalosLed, TalosMotionSwitch, TalosTextReveal, TalosThemeToggle } from "../../src/wc/index";
import { define } from "../../src/wc/register";
import { ICON_NAMES } from "../../src/icons";
import { setMotion } from "../../src/motion";
import { setScheme } from "../../src/scheme";
import { glowFromImage } from "../../src/ambient";
import { gestures } from "../../src/gestures";

const tags: Array<[string, CustomElementConstructor]> = [
  ["talos-icon", TalosIcon],
  ["talos-theme-toggle", TalosThemeToggle],
  ["talos-motion-switch", TalosMotionSwitch],
  ["talos-back-to-top", TalosBackToTop],
  ["talos-cover", TalosCover],
  ["talos-text-reveal", TalosTextReveal],
  ["talos-led", TalosLed],
];
const grid = document.getElementById("icons")!;
grid.innerHTML = ICON_NAMES.map((n) => `<figure><talos-icon name="${n}"></talos-icon><figcaption>${n}</figcaption></figure>`).join("");
for (const [tag, ctor] of tags) define(tag, ctor);
const swiper = document.getElementById("swiper")!;
gestures(swiper);
const log: string[] = [];
document.getElementById("inner")!.addEventListener("click", () => log.push("inner-click"));
swiper.addEventListener("talos:swipe", (e) => log.push(`swipe ${(e as CustomEvent).detail.direction}`));
Object.assign(window, { talos: { setMotion, setScheme, glowFromImage }, gestureLog: log });
