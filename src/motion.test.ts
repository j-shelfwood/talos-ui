import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { installFrames, settle } from "../test/dom/frames";
import { installMedia } from "../test/dom/media";
import { MOTION_BOOT, MOTION_KEY, getMotion, initMotion, setMotion } from "./motion";
import { initAmbientCursor } from "./ambient";
import { motionOff, pageStill, watchPageMotion } from "./wc/bands";
import "./wc/index";

const root = document.documentElement;
let media: ReturnType<typeof installMedia>;
beforeEach(() => {
  media = installMedia();
});
afterEach(() => {
  media.restore();
  root.removeAttribute("data-talos-motion");
  root.removeAttribute("data-talos-speed");
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("page motion switch (./motion)", () => {
  test("setMotion('off') sets the root attribute, persists, fires talos:motion; 'on' clears both", () => {
    const seen: unknown[] = [];
    root.addEventListener("talos:motion", (e) => seen.push((e as CustomEvent).detail.motion));
    setMotion("off");
    expect(root.getAttribute("data-talos-motion")).toBe("off");
    expect(localStorage.getItem(MOTION_KEY)).toBe("off");
    expect(getMotion()).toBe("off");
    setMotion("on");
    expect(root.hasAttribute("data-talos-motion")).toBe(false);
    expect(localStorage.getItem(MOTION_KEY)).toBeNull();
    expect(seen).toEqual(["off", "on"]);
  });

  test("initMotion and the inline boot script re-apply a stored off", () => {
    localStorage.setItem(MOTION_KEY, "off");
    expect(initMotion()).toBe("off");
    root.removeAttribute("data-talos-motion");
    new Function(MOTION_BOOT)();
    expect(root.getAttribute("data-talos-motion")).toBe("off");
  });

  test("motionOff holds every element still under the switch and under the speed guard", () => {
    const el = document.createElement("div");
    expect(motionOff(el)).toBe(false);
    setMotion("off", { persist: false });
    expect(pageStill()).toBe(true);
    expect(motionOff(el)).toBe(true);
    setMotion("on", { persist: false });
    root.setAttribute("data-talos-speed", "low");
    expect(motionOff(el)).toBe(true);
  });

  test("watchPageMotion fires on a root attribute flip and on the reduced-motion query", async () => {
    const seen: boolean[] = [];
    const stop = watchPageMotion((off) => seen.push(off));
    setMotion("off", { persist: false });
    await settle();
    media.flip("(prefers-reduced-motion: reduce)", true);
    stop();
    setMotion("on", { persist: false });
    await settle();
    expect(seen).toEqual([true, true]);
  });

  test("the ambient crosshair parks and stops its loop when the page switch turns off", async () => {
    const frames = installFrames();
    const target = document.createElement("div");
    const dispose = initAmbientCursor({ target });
    window.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: 10, clientY: 10 }));
    frames.flush(2);
    setMotion("off", { persist: false });
    await settle();
    expect(frames.pending).toBe(0);
    expect(target.style.getPropertyValue("--talos-cursor-x")).toBe(`${(window.innerWidth / 2).toFixed(1)}px`);
    dispose();
    frames.restore();
  });
});

describe("the CSS honours the root switch", () => {
  const SRC = import.meta.dir;
  test("every shadow-root animation and transition falls back through --talos-still", () => {
    const offenders: string[] = [];
    for (const f of readdirSync(join(SRC, "wc")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))) {
      const src = readFileSync(join(SRC, "wc", f), "utf8");
      for (const m of src.matchAll(/(?<![-\w.])(animation|transition):\s*((?:\$\{[^}]*\}|[^;{}`])+);/g)) {
        if (!/^(none\b|var\(--talos-still,)/.test(m[2].trim())) offenders.push(`${f}: ${m[0].slice(0, 60)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("tokens.css sets --talos-still: none under either root attribute; talos.css stops light-DOM motion", () => {
    const tokens = readFileSync(join(SRC, "tokens.css"), "utf8");
    expect(tokens).toMatch(/\[data-talos-motion="off"\],\s*\[data-talos-speed="low"\]\s*\{\s*--talos-still: none;/);
    const talos = readFileSync(join(SRC, "talos.css"), "utf8");
    expect(talos).toMatch(/:root:is\(\[data-talos-motion="off"\], \[data-talos-speed="low"\]\) \*::after \{\s*animation: none !important;\s*transition: none !important;/);
    expect(talos).toMatch(/:root\[data-talos-speed="low"\] \* \{[^}]*backdrop-filter: none !important;/);
  });
});

describe("<talos-motion-switch>", () => {
  const button = (el: Element) => el.shadowRoot!.querySelector("button")!;

  test("is a labelled switch that turns page motion off and on, and follows a change made elsewhere", async () => {
    document.body.innerHTML = `<talos-motion-switch></talos-motion-switch>`;
    const el = document.querySelector("talos-motion-switch")!;
    const b = button(el);
    expect(b.getAttribute("role")).toBe("switch");
    expect(b.textContent).toContain("Motion");
    expect(b.getAttribute("aria-checked")).toBe("true");
    b.click();
    await settle();
    expect(root.getAttribute("data-talos-motion")).toBe("off");
    expect(b.getAttribute("aria-checked")).toBe("false");
    setMotion("on");
    await settle();
    expect(b.getAttribute("aria-checked")).toBe("true");
  });

  test("is disabled, off and titled while the system asks for reduced motion", () => {
    media.flip("(prefers-reduced-motion: reduce)", true);
    document.body.innerHTML = `<talos-motion-switch label="Animations"></talos-motion-switch>`;
    const b = button(document.querySelector("talos-motion-switch")!);
    expect(b.disabled).toBe(true);
    expect(b.getAttribute("aria-checked")).toBe("false");
    expect(b.title).toMatch(/reduced motion/i);
    expect(b.textContent).toContain("Animations");
  });
});
