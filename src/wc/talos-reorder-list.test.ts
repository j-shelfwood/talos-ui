import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("<talos-reorder-list>", async () => {
  const { define } = await import("./register");
  const { TalosReorderList } = await import("./talos-reorder-list");
  define("talos-reorder-list", TalosReorderList);
  type R = InstanceType<typeof TalosReorderList>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const row = (v: string, title: string, handle = true) =>
    `<li class="talos-list-row" data-value="${v}">${handle ? '<span class="talos-reorder-list__handle" aria-hidden="true">⠿</span>' : ""}<span class="talos-list-row__title">${title}</span><button class="act">x</button></li>`;

  const mount = async (attrs = `name="priority"`, handle = true) => {
    document.body.innerHTML = `<form><talos-reorder-list ${attrs}><ul class="talos-list">
      ${row("a", "Alpha", handle)}${row("b", "Bravo", handle)}${row("c", "Charlie", handle)}${row("d", "Delta", handle)}</ul></talos-reorder-list></form><button id="after">after</button>`;
    await tick();
    const el = document.querySelector("talos-reorder-list") as R;
    const item = (v: string) => el.querySelector<HTMLElement>(`[data-value="${v}"]`)!;
    const order = () => el.values.join("");
    const live = () => el.querySelector("[data-talos-live]")!.textContent!.trim();
    const key = (k: string, opts: KeyboardEventInit = {}) =>
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...opts }));
    const details: unknown[] = [];
    const events: string[] = [];
    for (const t of ["input", "change", "talos:change"])
      el.addEventListener(t, (e) => {
        events.push(t);
        if (t === "talos:change") details.push((e as CustomEvent).detail);
      });
    const entries = () => {
      const v = internals(el).formValue;
      return v instanceof FormData ? [...v.values()].join("") : v;
    };
    return { el, item, order, live, key, details, events, entries };
  };

  test("items are one roving tab stop, described by the key help; the form submits the order", async () => {
    const { el, item, entries } = await mount();
    expect(["a", "b", "c", "d"].map((v) => item(v).tabIndex)).toEqual([0, -1, -1, -1]);
    const help = document.getElementById(item("a").getAttribute("aria-describedby")!)!;
    expect(help.textContent).toContain("Space");
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-label")).toBe("Reorder list");
    expect(entries()).toBe("abcd");
  });

  test("arrows move focus without moving anything", async () => {
    const { item, key, order, events } = await mount();
    item("a").focus();
    key("ArrowDown");
    expect(document.activeElement).toBe(item("b"));
    expect(item("b").tabIndex).toBe(0);
    expect(item("a").tabIndex).toBe(-1);
    key("End");
    expect(document.activeElement).toBe(item("d"));
    expect(order()).toBe("abcd");
    expect(events).toEqual([]);
  });

  test("Space picks up, arrows move with announcements, Space drops and reports the new order", async () => {
    const { el, item, key, order, live, details, events, entries } = await mount();
    item("a").focus();
    key(" ");
    expect(item("a").hasAttribute("data-grabbed")).toBe(true);
    expect(live()).toBe("Picked up Alpha, position 1 of 4.");
    key("ArrowDown");
    expect(order()).toBe("bacd");
    expect(live()).toBe("Alpha, position 2 of 4.");
    expect(document.activeElement).toBe(item("a"));
    key("ArrowDown");
    expect(order()).toBe("bcad");
    expect(events).toEqual([]);
    key(" ");
    expect(item("a").hasAttribute("data-grabbed")).toBe(false);
    expect(live()).toBe("Dropped Alpha, position 3 of 4.");
    expect(events).toEqual(["input", "change", "talos:change"]);
    expect(details).toEqual([{ value: "b,c,a,d", values: ["b", "c", "a", "d"], item: "a", from: 0, to: 2 }]);
    expect(el.getAttribute("value")).toBe("b,c,a,d");
    expect(entries()).toBe("bcad");
  });

  test("Escape puts the item back and reports nothing", async () => {
    const { item, key, order, live, events } = await mount();
    item("b").focus();
    key("Enter");
    key("End");
    expect(order()).toBe("acdb");
    key("Escape");
    expect(order()).toBe("abcd");
    expect(live()).toBe("Move cancelled. Bravo, position 2 of 4.");
    expect(document.activeElement).toBe(item("b"));
    expect(events).toEqual([]);
  });

  test("Alt+arrow moves the focused item one place at once", async () => {
    const { item, key, order, details } = await mount();
    item("c").focus();
    key("ArrowUp", { altKey: true });
    expect(order()).toBe("acbd");
    expect(item("c").hasAttribute("data-grabbed")).toBe(false);
    expect(details).toEqual([{ value: "a,c,b,d", values: ["a", "c", "b", "d"], item: "c", from: 2, to: 1 }]);
  });

  test("leaving the list while holding an item drops it", async () => {
    const { item, key, details } = await mount();
    item("a").focus();
    key(" ");
    key("ArrowDown");
    document.getElementById("after")!.focus();
    expect(item("a").hasAttribute("data-grabbed")).toBe(false);
    expect(details).toHaveLength(1);
  });

  test("the value attribute orders the items; a form reset restores the first order", async () => {
    const { el, order, item, key } = await mount(`name="p" value="d,b"`);
    expect(order()).toBe("dbac");
    item("d").focus();
    key("ArrowDown", { altKey: true });
    expect(order()).toBe("bdac");
    el.formResetCallback();
    expect(order()).toBe("dbac");
    el.value = "c,a,x";
    expect(order()).toBe("cadb");
  });

  test("horizontal orientation moves with Left/Right; disabled refuses to pick up", async () => {
    const { el, item, key, order } = await mount(`orientation="horizontal"`);
    item("a").focus();
    key("ArrowRight", { altKey: true });
    expect(order()).toBe("bacd");
    el.setAttribute("disabled", "");
    key(" ");
    expect(item("a").hasAttribute("data-grabbed")).toBe(false);
    key("ArrowLeft", { altKey: true });
    expect(order()).toBe("bacd");
  });

  test("dragging the handle moves the item past the midpoints it crosses and drops on release", async () => {
    const { item, order, details } = await mount();
    // happy-dom has no layout: give each row a 40px box stacked in DOM order.
    for (const li of document.querySelectorAll<HTMLElement>("[data-value]"))
      li.getBoundingClientRect = function (this: HTMLElement) {
        const i = [...this.parentElement!.children].indexOf(this);
        return { top: i * 40, height: 40, left: 0, width: 200, bottom: i * 40 + 40, right: 200, x: 0, y: i * 40, toJSON() {} } as DOMRect;
      };
    const handle = item("a").querySelector(".talos-reorder-list__handle")!;
    const ev = (type: string, y: number, target: EventTarget = document) =>
      target.dispatchEvent(new PointerEvent(type, { pointerId: 1, button: 0, clientY: y, bubbles: true, cancelable: true }));
    ev("pointerdown", 20, handle);
    expect(item("a").hasAttribute("data-grabbed")).toBe(true);
    ev("pointermove", 70);
    expect(order()).toBe("bacd");
    ev("pointermove", 130);
    expect(order()).toBe("bcad");
    ev("pointerup", 130);
    expect(item("a").hasAttribute("data-grabbed")).toBe(false);
    expect(details).toEqual([{ value: "b,c,a,d", values: ["b", "c", "a", "d"], item: "a", from: 0, to: 2 }]);
  });

  test("with handles, a press on the row body does not start a drag; without, a row control does not", async () => {
    const { item } = await mount();
    item("a").querySelector(".talos-list-row__title")!.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 2, button: 0, bubbles: true }));
    expect(item("a").hasAttribute("data-grabbed")).toBe(false);
    const bare = await mount(`name="x"`, false);
    bare.item("b").querySelector(".act")!.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 3, button: 0, bubbles: true }));
    expect(bare.item("b").hasAttribute("data-grabbed")).toBe(false);
    bare.item("b").querySelector(".talos-list-row__title")!.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 4, button: 0, bubbles: true }));
    expect(bare.item("b").hasAttribute("data-grabbed")).toBe(true);
  });

  test("a form reset also resets the value attribute, so the moved order can be set again", async () => {
    const { el, item, key, order } = await mount();
    item("a").focus();
    key("ArrowDown", { altKey: true });
    expect(el.getAttribute("value")).toBe("b,a,c,d");
    el.formResetCallback();
    expect(order()).toBe("abcd");
    expect(el.getAttribute("value")).toBe("a,b,c,d");
    el.value = "b,a,c,d";
    expect(order()).toBe("bacd");
  });
});
