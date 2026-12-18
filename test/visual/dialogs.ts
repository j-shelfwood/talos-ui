/** Real-browser checks for the modal layers: the <dialog> component, the declarative dialog opener (src/dialog.ts) and <talos-command>. Called from chamfer.ts. */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { check } from "./harness";
import { cornerChecks } from "./corners";

export async function dialogChecks(page: Page) {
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

export async function commandChecks(page: Page) {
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

export async function dialogOpenerChecks(page: Page) {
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
