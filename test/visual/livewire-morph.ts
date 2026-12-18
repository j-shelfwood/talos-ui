/** Real-browser check that a Livewire morph keeps open talos elements open, placed and focused. Called from chamfer.ts. */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Browser } from "playwright-core";
import { check } from "./harness";

/**
 * A Livewire 4 morph (@alpinejs/morph with Livewire's morph config, test/livewire/fake-livewire.ts) of
 * test/visual/livewire.html. Without the adapter it closes the open menu and the open dialog (the control that
 * proves the fixture reproduces the defect); with it the menu, the dialog and the accordion section stay open,
 * in the top layer, focused and placed, while their text updates.
 */
export async function livewireChecks(browser: Browser) {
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
