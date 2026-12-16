import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import "./index";
import type { TalosContextMenu } from "./talos-context-menu";

/** happy-dom has no Popover API: the same minimal stand-in the menu-button test uses. */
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
afterEach(() => {
  document.body.innerHTML = "";
});

async function mount() {
  document.body.innerHTML = `
    <button id="before">before</button>
    <talos-context-menu id="cm">
      <article id="target" tabindex="0" aria-label="Run 42">Run 42 <button id="inner">inner</button></article>
      <div class="talos-menu" id="menu">
        <button class="talos-menu__item" id="rerun" data-value="rerun">Rerun</button>
        <button class="talos-menu__item" id="copy" data-value="copy-id">Copy ID</button>
      </div>
    </talos-context-menu>`;
  await new Promise((r) => setTimeout(r, 0));
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  return { cm: $("cm") as TalosContextMenu, target: $("target"), menu: $("menu"), $ };
}
const contextmenu = (el: Element, x: number, y: number, shiftKey = false) =>
  el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, shiftKey }));

describe("<talos-context-menu>", () => {
  test("right-click on the target opens the menu at the pointer and focuses the first item", async () => {
    const { cm, target, menu, $ } = await mount();
    expect(target.getAttribute("aria-haspopup")).toBe("menu");
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("aria-labelledby")).toBe("target");
    expect(target.hasAttribute("aria-expanded")).toBe(false);
    const defaultKept = contextmenu($("inner"), 120, 80);
    expect(defaultKept).toBe(false);
    expect(cm.open).toBe(true);
    expect(menu.style.left).toBe("120px");
    expect(menu.style.top).toBe("82px");
    expect(document.activeElement?.id).toBe("rerun");
  });

  test("a Shift right-click keeps the browser menu", async () => {
    const { cm, target } = await mount();
    expect(contextmenu(target, 10, 10, true)).toBe(true);
    expect(cm.open).toBe(false);
  });

  test("Shift+F10 and the ContextMenu key open it from the focused target; Esc returns focus there", async () => {
    const { cm, target } = await mount();
    target.focus();
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true, cancelable: true }));
    expect(cm.open).toBe(true);
    expect(document.activeElement?.id).toBe("rerun");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(cm.open).toBe(false);
    expect(document.activeElement).toBe(target);
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true, cancelable: true }));
    expect(cm.open).toBe(true);
  });

  test("activating an item fires talos:select and closes; a press on the target dismisses", async () => {
    const { cm, target, $ } = await mount();
    const picked: string[] = [];
    cm.addEventListener("talos:select", (e) => picked.push((e as CustomEvent).detail.value));
    contextmenu(target, 5, 5);
    $("copy").click();
    expect(picked).toEqual(["copy-id"]);
    expect(cm.open).toBe(false);
    contextmenu(target, 5, 5);
    expect(cm.open).toBe(true);
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(cm.open).toBe(false);
  });

  test("ArrowDown moves through the items (the menu-button keys)", async () => {
    const { target, $ } = await mount();
    contextmenu(target, 5, 5);
    $("rerun").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(document.activeElement?.id).toBe("copy");
  });
});
