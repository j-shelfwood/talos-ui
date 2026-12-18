/**
 * Real-browser checks for the anchored top-layer elements on kit.html:
 * <talos-popover>, <talos-combobox> and <talos-menu-button> open into the top
 * layer, sit against their trigger, flip at the viewport edge, and close on
 * Esc and an outside click. Called from chamfer.ts.
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { check } from "./harness";
import { cornerChecks } from "./corners";

export async function popoverChecks(page: Page) {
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

export async function comboboxChecks(page: Page) {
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

export async function menuButtonChecks(page: Page) {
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
