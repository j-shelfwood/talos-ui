import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { settle } from "../test/dom/frames";
import { installMedia } from "../test/dom/media";
import { SCHEME_BOOT, SCHEME_KEY, getScheme, getSchemePreference, initScheme, setScheme } from "./scheme";
import "./wc/index";

const root = document.documentElement;
const LIGHT = "(prefers-color-scheme: light)";
let media: ReturnType<typeof installMedia>;
beforeEach(() => {
  media = installMedia();
});
afterEach(() => {
  media.restore();
  root.removeAttribute("data-talos-scheme");
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("scheme (./scheme)", () => {
  test("with no stored choice the scheme follows prefers-color-scheme, live", () => {
    media.flip(LIGHT, true);
    const stop = initScheme();
    expect(getScheme()).toBe("light");
    media.flip(LIGHT, false);
    expect(root.getAttribute("data-talos-scheme")).toBe("dark");
    stop();
  });

  test("a chosen scheme persists, fires talos:scheme and stops following the system until 'system'", () => {
    const stop = initScheme();
    const seen: unknown[] = [];
    root.addEventListener("talos:scheme", (e) => seen.push((e as CustomEvent).detail));
    setScheme("light");
    expect(localStorage.getItem(SCHEME_KEY)).toBe("light");
    media.flip(LIGHT, false);
    expect(getScheme()).toBe("light");
    setScheme("system");
    expect(getSchemePreference()).toBe("system");
    expect(getScheme()).toBe("dark");
    expect(seen).toEqual([
      { scheme: "light", preference: "light" },
      { scheme: "dark", preference: "system" },
    ]);
    stop();
  });

  test("the inline boot script applies the stored choice, else the system scheme, before any module loads", () => {
    localStorage.setItem(SCHEME_KEY, "light");
    new Function(SCHEME_BOOT)();
    expect(root.getAttribute("data-talos-scheme")).toBe("light");
    localStorage.clear();
    media.flip(LIGHT, false);
    new Function(SCHEME_BOOT)();
    expect(root.getAttribute("data-talos-scheme")).toBe("dark");
  });
});

describe("<talos-theme-toggle>", () => {
  test("a press switches to light and back, stores it, and every toggle follows", async () => {
    initScheme()();
    document.body.innerHTML = `<talos-theme-toggle></talos-theme-toggle><talos-theme-toggle label="Day"></talos-theme-toggle>`;
    const [a, b] = [...document.querySelectorAll("talos-theme-toggle")].map((el) => el.shadowRoot!.querySelector("button")!);
    expect(a.getAttribute("role")).toBe("switch");
    expect(a.getAttribute("aria-checked")).toBe("false");
    expect(b.textContent).toContain("Day");
    a.click();
    await settle();
    expect(getScheme()).toBe("light");
    expect(localStorage.getItem(SCHEME_KEY)).toBe("light");
    expect(a.getAttribute("aria-checked")).toBe("true");
    expect(b.getAttribute("aria-checked")).toBe("true");
    expect(a.querySelector('svg[data-on]')!.getAttribute("data-state")).toBe("on");
    b.click();
    await settle();
    expect(getScheme()).toBe("dark");
    expect(a.getAttribute("aria-checked")).toBe("false");
  });
});
