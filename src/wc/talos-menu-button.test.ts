import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

/**
 * happy-dom has no Popover API: a minimal showPopover/hidePopover plus the
 * `:popover-open` match, so the element takes its popover path; `toggle`
 * fires like the browser's, so a light dismiss can be simulated.
 */
const openSet = new WeakSet<Element>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = { show: proto.showPopover, hide: proto.hidePopover, matches: Element.prototype.matches };
beforeAll(() => {
  proto.showPopover = function (this: HTMLElement) {
    openSet.add(this);
  };
  proto.hidePopover = function (this: HTMLElement) {
    openSet.delete(this);
  };
  Element.prototype.matches = function (this: Element, sel: string) {
    return sel === ":popover-open" ? openSet.has(this) : saved.matches.call(this, sel);
  };
});
afterAll(() => {
  proto.showPopover = saved.show;
  proto.hidePopover = saved.hide;
  Element.prototype.matches = saved.matches;
});

describe("<talos-menu-button>", async () => {
  const { define } = await import("./register");
  const { TalosMenuButton } = await import("./talos-menu-button");
  define("talos-menu-button", TalosMenuButton);
  type MB = InstanceType<typeof TalosMenuButton>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  /** Parsed children can land after connect (happy-dom, a streaming parse): the element binds on the next mutation record. */
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const mount = async () => {
    document.body.innerHTML = `
      <talos-menu-button id="mb">
        <button slot="trigger" id="trig">Actions</button>
        <div class="talos-menu" id="menu">
          <div class="talos-menu__label">Run</div>
          <button class="talos-menu__item" id="rerun" data-value="rerun">Rerun <span class="talos-menu__shortcut">R</span></button>
          <button class="talos-menu__item" id="rename">Rename</button>
          <button class="talos-menu__item" id="off" disabled>Retire</button>
          <a class="talos-menu__item" id="open" href="#run-42">Open</a>
          <hr class="talos-menu__sep" id="sep">
          <button class="talos-menu__item" id="wrap" data-type="checkbox" data-value="wrap">Wrap lines</button>
          <div role="group" aria-label="Density">
            <button class="talos-menu__item" id="compact" data-type="radio" data-value="compact" aria-checked="true">Compact</button>
            <button class="talos-menu__item" id="roomy" role="menuitemradio" data-value="roomy">Roomy</button>
          </div>
        </div>
      </talos-menu-button>
      <button id="after">after</button>`;
    await settle();
    const $ = (id: string) => document.getElementById(id) as HTMLElement;
    return { $, mb: $("mb") as unknown as MB, trig: $("trig"), menu: $("menu") };
  };
  const key = (el: Element, k: string, type: "keydown" | "keyup" = "keydown") => {
    const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };
  const active = () => document.activeElement?.id;
  const press = (el: Element) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
  const click = (el: Element) => {
    press(el);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
  };
  const log = (el: Element) => {
    const events: [string, unknown][] = [];
    for (const t of ["talos:open", "talos:close", "talos:select"])
      el.addEventListener(t, (e) => events.push([t, (e as CustomEvent).detail]));
    return events;
  };

  describe("roles", () => {
    test("trigger, menu, items, separator and label get their APG roles", async () => {
      const { $, trig, menu } = await mount();
      expect(trig.getAttribute("aria-haspopup")).toBe("menu");
      expect(trig.getAttribute("aria-expanded")).toBe("false");
      expect(trig.getAttribute("aria-controls")).toBe("menu");
      expect(menu.getAttribute("role")).toBe("menu");
      expect(menu.getAttribute("aria-labelledby")).toBe("trig");
      expect(menu.getAttribute("popover")).toBe("auto");
      expect($("rerun").getAttribute("role")).toBe("menuitem");
      expect($("open").getAttribute("role")).toBe("menuitem");
      expect($("wrap").getAttribute("role")).toBe("menuitemcheckbox");
      expect($("wrap").getAttribute("aria-checked")).toBe("false");
      expect($("compact").getAttribute("role")).toBe("menuitemradio");
      expect($("compact").getAttribute("aria-checked")).toBe("true");
      expect($("roomy").getAttribute("aria-checked")).toBe("false");
      expect($("off").getAttribute("aria-disabled")).toBe("true");
      expect($("sep").getAttribute("role")).toBe("separator");
      expect(menu.querySelector(".talos-menu__label")!.getAttribute("role")).toBe("none");
      for (const id of ["rerun", "open", "wrap"]) expect($(id).tabIndex).toBe(-1);
      expect($("rerun").getAttribute("type")).toBe("button");
    });

    test("the first button child is the trigger when none has slot=trigger; ids are generated", async () => {
      document.body.innerHTML = `<talos-menu-button><button>Go</button><div class="talos-menu"><button class="talos-menu__item">A</button></div></talos-menu-button>`;
      await settle();
      const mb = document.querySelector("talos-menu-button") as unknown as MB;
      const btn = mb.querySelector("button")!;
      expect(mb.trigger).toBe(btn);
      expect(btn.id).toBe(`${mb.id}-trigger`);
      expect(btn.getAttribute("aria-controls")).toBe(mb.menu!.id);
    });

    test("a menu added after connect is bound (server re-render)", async () => {
      document.body.innerHTML = `<talos-menu-button id="late"><button>Go</button></talos-menu-button>`;
      await settle();
      const mb = document.getElementById("late") as unknown as MB;
      expect(mb.menu).toBe(null);
      mb.insertAdjacentHTML("beforeend", `<div class="talos-menu"><button class="talos-menu__item">A</button></div>`);
      await new Promise((r) => setTimeout(r, 0));
      expect(mb.menu?.getAttribute("role")).toBe("menu");
    });
  });

  describe("trigger keys", () => {
    for (const k of ["Enter", " ", "ArrowDown"])
      test(`${JSON.stringify(k)} opens and focuses the first enabled item`, async () => {
        const { mb, trig, menu } = await mount();
        trig.focus();
        const e = key(trig, k);
        expect(e.defaultPrevented).toBe(true);
        expect(mb.open).toBe(true);
        expect(menu.matches(":popover-open")).toBe(true);
        expect(trig.getAttribute("aria-expanded")).toBe("true");
        expect(active()).toBe("rerun");
      });

    test("ArrowUp opens and focuses the last item", async () => {
      const { mb, trig } = await mount();
      key(trig, "ArrowUp");
      expect(mb.open).toBe(true);
      expect(active()).toBe("roomy");
    });

    test("the native click a Space keyup causes does not close the menu again", async () => {
      const { mb, trig } = await mount();
      key(trig, " ");
      key(trig, " ", "keyup");
      trig.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
      expect(mb.open).toBe(true);
    });
  });

  describe("menu keys", () => {
    test("ArrowDown/ArrowUp move, skip disabled items and wrap", async () => {
      const { trig, menu } = await mount();
      key(trig, "ArrowDown");
      const seen = [active()];
      for (let i = 0; i < 6; i++) {
        key(document.activeElement!, "ArrowDown");
        seen.push(active());
      }
      expect(seen).toEqual(["rerun", "rename", "open", "wrap", "compact", "roomy", "rerun"]);
      key(document.activeElement!, "ArrowUp");
      expect(active()).toBe("roomy");
      expect(menu.contains(document.activeElement)).toBe(true);
    });

    test("Home and End go to the first and last item", async () => {
      const { trig } = await mount();
      key(trig, "ArrowDown");
      key(document.activeElement!, "End");
      expect(active()).toBe("roomy");
      key(document.activeElement!, "Home");
      expect(active()).toBe("rerun");
    });

    test("type-ahead moves to the next item by label prefix; a repeated character cycles", async () => {
      const { trig } = await mount();
      key(trig, "ArrowDown");
      key(document.activeElement!, "r");
      key(document.activeElement!, "o");
      expect(active()).toBe("roomy");
      await new Promise((r) => setTimeout(r, 550));
      key(document.activeElement!, "o");
      expect(active()).toBe("open");
      await new Promise((r) => setTimeout(r, 550));
      const cycle = [];
      for (let i = 0; i < 4; i++) {
        key(document.activeElement!, "r");
        cycle.push(active());
      }
      expect(cycle).toEqual(["roomy", "rerun", "rename", "roomy"]);
    });

    test("type-ahead ignores the shortcut text", async () => {
      const { trig } = await mount();
      key(trig, "ArrowUp");
      key(document.activeElement!, "r");
      expect(active()).toBe("rerun");
      key(document.activeElement!, "r");
      expect(active()).toBe("rename");
      await new Promise((r) => setTimeout(r, 550));
      key(document.activeElement!, "w");
      expect(active()).toBe("wrap");
    });

    test("Esc closes and returns focus to the trigger", async () => {
      const { mb, trig, menu } = await mount();
      const events = log(mb);
      key(trig, "ArrowDown");
      const e = key(document.activeElement!, "Escape");
      expect(e.defaultPrevented).toBe(true);
      expect(mb.open).toBe(false);
      expect(menu.matches(":popover-open")).toBe(false);
      expect(trig.getAttribute("aria-expanded")).toBe("false");
      expect(active()).toBe("trig");
      expect(events.map(([t]) => t)).toEqual(["talos:open", "talos:close"]);
    });

    test("Tab closes without holding focus (the browser moves it on)", async () => {
      const { mb, trig } = await mount();
      key(trig, "ArrowDown");
      const e = key(document.activeElement!, "Tab");
      expect(e.defaultPrevented).toBe(false);
      expect(mb.open).toBe(false);
    });

    test("Enter on a menuitem selects, closes and returns focus", async () => {
      const { mb, trig } = await mount();
      const events = log(mb);
      key(trig, "ArrowDown");
      key(document.activeElement!, "Enter");
      expect(mb.open).toBe(false);
      expect(active()).toBe("trig");
      const sel = events.find(([t]) => t === "talos:select")![1] as { value: string; item: HTMLElement };
      expect(sel.value).toBe("rerun");
      expect(sel.item.id).toBe("rerun");
    });

    test("Space on a menuitem selects; the value defaults to the label", async () => {
      const { mb, trig } = await mount();
      const events = log(mb);
      key(trig, "ArrowDown");
      key(document.activeElement!, "ArrowDown");
      key(document.activeElement!, " ");
      expect(mb.open).toBe(false);
      expect((events.find(([t]) => t === "talos:select")![1] as { value: string }).value).toBe("Rename");
    });

    test("Space toggles a checkbox and keeps the menu open; Enter toggles and closes", async () => {
      const { $, mb, trig } = await mount();
      const events = log(mb);
      key(trig, "ArrowDown");
      $("wrap").focus();
      key($("wrap"), " ");
      expect($("wrap").getAttribute("aria-checked")).toBe("true");
      expect(mb.open).toBe(true);
      key($("wrap"), "Enter");
      expect($("wrap").getAttribute("aria-checked")).toBe("false");
      expect(mb.open).toBe(false);
      const checks = events.filter(([t]) => t === "talos:select").map(([, d]) => (d as { checked: boolean }).checked);
      expect(checks).toEqual([true, false]);
    });

    test("a radio checks itself and unchecks its group", async () => {
      const { $, mb, trig } = await mount();
      const events = log(mb);
      key(trig, "ArrowUp");
      key($("roomy"), " ");
      expect($("roomy").getAttribute("aria-checked")).toBe("true");
      expect($("compact").getAttribute("aria-checked")).toBe("false");
      expect($("wrap").getAttribute("aria-checked")).toBe("false");
      expect(mb.open).toBe(true);
      expect(events.at(-1)).toEqual(["talos:select", { value: "roomy", item: $("roomy"), checked: true }]);
    });
  });

  describe("pointer and events", () => {
    test("a click toggles; talos:open and talos:close carry the trigger", async () => {
      const { mb, trig } = await mount();
      const events = log(mb);
      click(trig);
      expect(mb.open).toBe(true);
      expect(active()).toBe("rerun");
      click(trig);
      expect(mb.open).toBe(false);
      expect(events).toEqual([
        ["talos:open", { trigger: trig }],
        ["talos:close", { trigger: trig }],
      ]);
    });

    test("a click after a light dismiss on the trigger press does not reopen", async () => {
      const { mb, trig, menu } = await mount();
      click(trig);
      press(trig);
      menu.dispatchEvent(Object.assign(new Event("toggle"), { newState: "closed" }));
      expect(mb.open).toBe(false);
      trig.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      expect(mb.open).toBe(false);
    });

    test("a press outside closes; a press inside does not", async () => {
      const { $, mb, trig } = await mount();
      click(trig);
      press($("rename"));
      expect(mb.open).toBe(true);
      press($("after"));
      expect(mb.open).toBe(false);
    });

    test("a disabled item is inert to clicks", async () => {
      const { $, mb, trig } = await mount();
      const events = log(mb);
      click(trig);
      $("off").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(mb.open).toBe(true);
      expect(events.some(([t]) => t === "talos:select")).toBe(false);
    });

    test("a link item selects and keeps its native navigation", async () => {
      const { $, mb, trig } = await mount();
      const events = log(mb);
      click(trig);
      const e = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      let prevented = true as boolean;
      document.addEventListener("click", (ev) => {
        prevented = ev.defaultPrevented;
        ev.preventDefault();
      }, { once: true });
      $("open").dispatchEvent(e);
      expect(prevented).toBe(false);
      expect(mb.open).toBe(false);
      expect((events.find(([t]) => t === "talos:select")![1] as { value: string }).value).toBe("Open");
    });

    test("talos:select bubbles and is composed", async () => {
      const { trig } = await mount();
      let seen: CustomEvent | null = null;
      document.addEventListener("talos:select", (e) => (seen = e as CustomEvent), { once: true });
      key(trig, "ArrowDown");
      key(document.activeElement!, "Enter");
      expect(seen!.bubbles).toBe(true);
      expect(seen!.composed).toBe(true);
    });

    test("the open attribute and property drive the state", async () => {
      const { mb, trig, menu } = await mount();
      mb.setAttribute("open", "");
      expect(menu.getAttribute("data-open")).toBe("true");
      expect(trig.getAttribute("aria-expanded")).toBe("true");
      mb.open = false;
      expect(menu.getAttribute("data-open")).toBe("false");
      expect(mb.hasAttribute("open")).toBe(false);
    });

    test("removing the element closes the menu and keeps no document listeners", async () => {
      const { mb, trig, $ } = await mount();
      const events = log(mb);
      click(trig);
      mb.remove();
      expect(events.at(-1)![0]).toBe("talos:close");
      press($("after"));
      expect(events.filter(([t]) => t === "talos:close")).toHaveLength(1);
    });
  });
});
