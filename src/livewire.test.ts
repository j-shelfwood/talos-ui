import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { carryOverlayState, installLivewireAdapter } from "./livewire";
import { fakeLivewire } from "../test/livewire/fake-livewire";
import { define } from "./wc/register";
import { TalosMenuButton } from "./wc/talos-menu-button";
import { TalosPopover } from "./wc/talos-popover";
import { TalosContextMenu } from "./wc/talos-context-menu";

/**
 * Live/incoming pairs per overlay through a fake Livewire hook registry, then a
 * whole component morph with @alpinejs/morph (what Livewire 4 runs) in
 * happy-dom. The top layer, focus and real placement are checked in Chromium
 * (test/visual/chamfer.ts, "livewire morph").
 *
 * happy-dom has no Popover API: the same minimal stub as the menu-button tests.
 */
const shown = new WeakSet<Element>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = { show: proto.showPopover, hide: proto.hidePopover, matches: Element.prototype.matches };
beforeAll(() => {
  proto.showPopover = function (this: HTMLElement) {
    shown.add(this);
  };
  proto.hidePopover = function (this: HTMLElement) {
    shown.delete(this);
  };
  Element.prototype.matches = function (this: Element, sel: string) {
    return sel === ":popover-open" ? shown.has(this) : saved.matches.call(this, sel);
  };
  define("talos-menu-button", TalosMenuButton);
  define("talos-popover", TalosPopover);
  define("talos-context-menu", TalosContextMenu);
});
afterAll(() => {
  proto.showPopover = saved.show;
  proto.hidePopover = saved.hide;
  Element.prototype.matches = saved.matches;
});
afterEach(() => {
  document.body.innerHTML = "";
});

/** Parsed children land after connect in happy-dom; the elements bind on the next mutation record. */
const settle = () => new Promise((r) => setTimeout(r, 0));
/** An incoming element, parsed detached the way Livewire parses the server HTML. */
const incoming = (html: string): HTMLElement => {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = html.trim();
  return wrapper.firstElementChild as HTMLElement;
};
const attrs = (el: Element) => Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));

const MENU = `
  <talos-menu-button>
    <button slot="trigger" class="talos-button">Actions</button>
    <div class="talos-menu">
      <button class="talos-menu__item" data-value="rerun">Rerun</button>
      <button class="talos-menu__item" data-type="checkbox">Wrap</button>
      <button class="talos-menu__item" disabled>Delete</button>
    </div>
  </talos-menu-button>`;

const mountMenu = async (open: boolean) => {
  document.body.innerHTML = MENU;
  await settle();
  const mb = document.querySelector("talos-menu-button") as TalosMenuButton;
  if (open) mb.open = true;
  return mb;
};

describe("installLivewireAdapter", () => {
  test("registers one morph.updating hook, idempotent per Livewire object, and dispose removes it", () => {
    const lw = fakeLivewire();
    const dispose = installLivewireAdapter(lw);
    expect(installLivewireAdapter(lw)).toBe(dispose);
    expect(lw.count("morph.updating")).toBe(1);
    dispose();
    expect(lw.count("morph.updating")).toBe(0);
    const again = installLivewireAdapter(lw);
    expect(again).not.toBe(dispose);
    expect(lw.count("morph.updating")).toBe(1);
    again();
  });
});

describe("live/incoming pairs", () => {
  const lw = fakeLivewire();
  beforeAll(() => {
    installLivewireAdapter(lw);
  });

  test("an open .talos-dialog keeps open; a closed one does not take the server's open", () => {
    document.body.innerHTML = `<dialog class="talos-dialog" id="d"></dialog>`;
    const d = document.getElementById("d") as HTMLDialogElement;
    d.showModal();
    const to = incoming(`<dialog class="talos-dialog" id="d"></dialog>`);
    lw.updating(d, to);
    expect(to.hasAttribute("open")).toBe(true);
    d.close();
    const opened = incoming(`<dialog class="talos-dialog" id="d" open></dialog>`);
    lw.updating(d, opened);
    expect(opened.hasAttribute("open")).toBe(false);
  });

  test("a dialog without .talos-dialog is left to Livewire", () => {
    document.body.innerHTML = `<dialog id="d"></dialog>`;
    const d = document.getElementById("d") as HTMLDialogElement;
    d.showModal();
    const to = incoming(`<dialog id="d"></dialog>`);
    lw.updating(d, to);
    expect(to.hasAttribute("open")).toBe(false);
  });

  test("an accordion <details> keeps the user's open or closed state", () => {
    document.body.innerHTML = `<div class="talos-accordion"><details name="g"><summary>A</summary></details><details name="g" open><summary>B</summary></details></div>`;
    const [a, b] = document.querySelectorAll("details");
    a.open = true;
    b.open = false;
    const toA = incoming(`<details name="g"><summary>A</summary></details>`);
    const toB = incoming(`<details name="g" open><summary>B</summary></details>`);
    lw.updating(a, toA);
    lw.updating(b, toB);
    expect([toA.hasAttribute("open"), toB.hasAttribute("open")]).toEqual([true, false]);
  });

  test("a <details> outside an accordion is left to Livewire", () => {
    document.body.innerHTML = `<details open><summary>A</summary></details>`;
    const to = incoming(`<details><summary>A</summary></details>`);
    lw.updating(document.querySelector("details")!, to);
    expect(to.hasAttribute("open")).toBe(false);
  });

  test("an open menu button: host open, trigger aria wiring, menu popover state and placement, item roles", async () => {
    const mb = await mountMenu(true);
    const t = mb.trigger!;
    const m = mb.menu!;
    expect(m.style.getPropertyValue("position-area")).not.toBe("");

    const toHost = incoming(MENU);
    lw.updating(mb, toHost);
    expect(toHost.hasAttribute("open")).toBe(true);

    const toTrigger = toHost.querySelector("button")!;
    lw.updating(t, toTrigger);
    expect(attrs(toTrigger)).toMatchObject({ "aria-expanded": "true", "aria-haspopup": "menu", "aria-controls": m.id });
    expect(toTrigger.style.getPropertyValue("anchor-name")).toBe(t.style.getPropertyValue("anchor-name"));

    const toMenu = toHost.querySelector(".talos-menu") as HTMLElement;
    lw.updating(m, toMenu);
    expect(attrs(toMenu)).toMatchObject({ role: "menu", popover: "auto", "data-open": "true", "data-side": m.getAttribute("data-side")!, "aria-labelledby": t.id });
    const placement = (el: HTMLElement) => ["position-anchor", "position-area", "position-try-fallbacks", "margin-block-start"].map((p) => el.style.getPropertyValue(p));
    expect(placement(toMenu)).toEqual(placement(m));

    const [item, check, off] = m.querySelectorAll(".talos-menu__item");
    const [toItem, toCheck, toOff] = toMenu.querySelectorAll(".talos-menu__item");
    lw.updating(item, toItem);
    lw.updating(check, toCheck);
    lw.updating(off, toOff);
    expect(toOff.getAttribute("aria-disabled")).toBe("true");
    expect(attrs(toItem)).toMatchObject({ role: "menuitem", tabindex: "-1", type: "button" });
    expect(attrs(toCheck)).toMatchObject({ role: "menuitemcheckbox", "aria-checked": "false" });
  });

  test("a closed menu button stays closed: no open, aria-expanded false", async () => {
    const mb = await mountMenu(false);
    const toHost = incoming(MENU.replace("<talos-menu-button>", "<talos-menu-button open>"));
    lw.updating(mb, toHost);
    const toTrigger = toHost.querySelector("button")!;
    lw.updating(mb.trigger!, toTrigger);
    expect([toHost.hasAttribute("open"), toTrigger.getAttribute("aria-expanded")]).toEqual([false, "false"]);
  });

  test("a value the server renders wins over a decoration: aria-checked, and the server's own style is kept", async () => {
    const mb = await mountMenu(true);
    const check = mb.menu!.querySelectorAll(".talos-menu__item")[1];
    const toCheck = incoming(`<button class="talos-menu__item" data-type="checkbox" aria-checked="true">Wrap</button>`);
    lw.updating(check, toCheck);
    expect(toCheck.getAttribute("aria-checked")).toBe("true");
    const toMenu = incoming(`<div class="talos-menu" style="max-height: 20rem">…</div>`);
    lw.updating(mb.menu!, toMenu);
    expect([toMenu.style.maxHeight, toMenu.style.getPropertyValue("position-area")]).toEqual(["20rem", mb.menu!.style.getPropertyValue("position-area")]);
  });

  test("an open popover: open, popover, role, label, arrow offset; its sibling trigger keeps aria-expanded", async () => {
    document.body.innerHTML = `<button id="chip">Run</button><talos-popover><h3>Run 42</h3><p>ok</p></talos-popover>`;
    await settle();
    const pop = document.querySelector("talos-popover") as TalosPopover;
    pop.open = true;
    const chip = document.getElementById("chip")!;
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    pop.style.setProperty("--_arrow-x", "24px");

    const toChip = incoming(`<button id="chip">Run</button>`);
    lw.updating(chip, toChip);
    expect(attrs(toChip)).toMatchObject({ "aria-expanded": "true", "aria-haspopup": "dialog", "aria-controls": pop.id });

    const toPop = incoming(`<talos-popover><h3>Run 43</h3><p>ok</p></talos-popover>`);
    lw.updating(pop, toPop);
    expect(attrs(toPop)).toMatchObject({ open: "", popover: "auto", role: "dialog", "aria-labelledby": `${pop.id}-title` });
    expect(toPop.style.getPropertyValue("--_arrow-x")).toBe("24px");
  });

  test("generated ids reach the incoming children, so the morph keys them the same; a server id is kept", async () => {
    document.body.innerHTML = `<section>${MENU}${MENU.replace("<talos-menu-button>", `<talos-menu-button id="mine">`)}<talos-popover><h3>T</h3></talos-popover></section>`;
    await settle();
    const section = document.querySelector("section")!;
    const [a] = section.querySelectorAll("talos-menu-button") as NodeListOf<TalosMenuButton>;
    const pop = section.querySelector("talos-popover") as TalosPopover;
    pop.open = true;
    const to = incoming(`<section>${MENU}${MENU.replace("<talos-menu-button>", `<talos-menu-button id="theirs">`)}<talos-popover><h3>T</h3></talos-popover></section>`);
    carryOverlayState(section, to);
    const [toA, toB] = to.querySelectorAll("talos-menu-button");
    expect([toA.id, toB.id, to.querySelector("talos-popover")!.id]).toEqual([a.id, "theirs", pop.id]);

    carryOverlayState(a, toA);
    expect([toA.querySelector("button")!.id, toA.querySelector(".talos-menu")!.id]).toEqual([a.trigger!.id, a.menu!.id]);
    const toPop = to.querySelector("talos-popover")!;
    carryOverlayState(pop, toPop);
    expect(toPop.querySelector("h3")!.id).toBe(`${pop.id}-title`);
  });

  test("a closed context menu keeps its ids, its target's wiring, the menu's popover and the item roles", async () => {
    const CTX = `
  <talos-context-menu>
    <article tabindex="0">Run 42</article>
    <div class="talos-menu">
      <button class="talos-menu__item" data-value="rerun">Rerun</button>
    </div>
  </talos-context-menu>`;
    document.body.innerHTML = `<section>${CTX}</section>`;
    await settle();
    const cm = document.querySelector("talos-context-menu") as TalosContextMenu;
    const toSection = incoming(`<section>${CTX}</section>`);
    carryOverlayState(cm.parentElement!, toSection);
    const toHost = toSection.querySelector("talos-context-menu")!;
    expect(toHost.id).toBe(cm.id);
    carryOverlayState(cm, toHost);

    const toTarget = toHost.querySelector("article")!;
    carryOverlayState(cm.trigger!, toTarget);
    expect(attrs(toTarget)).toMatchObject({ id: cm.trigger!.id, "aria-haspopup": "menu" });

    const toMenu = toHost.querySelector(".talos-menu") as HTMLElement;
    carryOverlayState(cm.menu!, toMenu);
    expect(attrs(toMenu)).toMatchObject({ id: cm.menu!.id, role: "menu", popover: cm.menu!.getAttribute("popover")!, "aria-labelledby": cm.trigger!.id });

    const toItem = toMenu.querySelector(".talos-menu__item")!;
    carryOverlayState(cm.menu!.querySelector(".talos-menu__item")!, toItem);
    expect(attrs(toItem)).toMatchObject({ role: "menuitem", tabindex: "-1" });
  });

  test("an element that is no talos overlay part is untouched", () => {
    document.body.innerHTML = `<div id="x" aria-expanded="true" style="left: 3px"><span id="y"></span></div>`;
    const to = incoming(`<div id="x"><span></span></div>`);
    lw.updating(document.getElementById("x")!, to);
    expect(to.outerHTML).toBe(`<div id="x"><span></span></div>`);
  });
});

describe("a Livewire morph of a component (happy-dom)", () => {
  const page = (n: number, extra = "") => `
    <div wire:id="c1">
      <p class="count">${n}</p>
      ${MENU.replace("Rerun", `Rerun ${n}`).replace('class="talos-button"', `class="talos-button${extra}"`)}
      <dialog class="talos-dialog" id="dlg"><p class="body">Dialog ${n}</p></dialog>
      <div class="talos-accordion"><details class="talos-accordion__item"><summary>S</summary><div class="body">Section ${n}</div></details></div>
    </div>`;

  const mount = async () => {
    document.body.innerHTML = page(1);
    await settle();
    const root = document.querySelector("[wire\\:id]")!;
    const mb = root.querySelector("talos-menu-button") as TalosMenuButton;
    const dlg = root.querySelector("dialog")!;
    const det = root.querySelector("details")!;
    return { root, mb, dlg, det };
  };

  test("without the adapter the morph replaces the open menu and closes the dialog and the section", async () => {
    const { root, mb, dlg, det } = await mount();
    mb.open = true;
    dlg.showModal();
    det.open = true;
    fakeLivewire().morph(root, page(2));
    expect([root.querySelector("talos-menu-button") === mb, dlg.open, det.open]).toEqual([false, false, false]);
  });

  test("with the adapter the same nodes stay open while their content updates", async () => {
    const { root, mb, dlg, det } = await mount();
    mb.open = true;
    dlg.showModal();
    det.open = true;
    const trigger = mb.trigger!;
    const lw = fakeLivewire();
    const dispose = installLivewireAdapter(lw);
    lw.morph(root, page(2));
    dispose();
    await settle();
    expect(root.querySelector("talos-menu-button")).toBe(mb);
    expect(mb.trigger).toBe(trigger);
    expect({ open: mb.open, expanded: trigger.getAttribute("aria-expanded"), shown: shown.has(mb.menu!), item: mb.menu!.querySelector(".talos-menu__item")!.textContent }).toEqual({
      open: true,
      expanded: "true",
      shown: true,
      item: "Rerun 2",
    });
    expect([dlg.open, dlg.querySelector(".body")!.textContent]).toEqual([true, "Dialog 2"]);
    expect([det.open, det.querySelector(".body")!.textContent]).toEqual([true, "Section 2"]);
    expect(root.querySelector(".count")!.textContent).toBe("2");
  });

  test("a closed menu still morphs: new content and the server's attribute changes land, and it stays closed", async () => {
    const { root, mb } = await mount();
    const lw = fakeLivewire();
    const dispose = installLivewireAdapter(lw);
    lw.morph(root, page(3, " is-busy"));
    dispose();
    expect(root.querySelector("talos-menu-button")).toBe(mb);
    expect([mb.open, mb.trigger!.className, mb.trigger!.getAttribute("aria-expanded"), mb.menu!.textContent!.includes("Rerun 3")]).toEqual([false, "talos-button is-busy", "false", true]);
  });
});
