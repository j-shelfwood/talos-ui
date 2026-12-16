import { afterEach, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosPictureViewer } from "./talos-picture-viewer";

define("talos-picture-viewer", TalosPictureViewer);

const ITEMS = [
  { src: "data:image/svg+xml,a", alt: "Array A", caption: "Array A, 04:10" },
  { src: "data:image/svg+xml,b", alt: "Array B" },
  { src: "data:image/svg+xml,c", alt: "Array C" },
];

describe("<talos-picture-viewer>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = "", items: typeof ITEMS | null = ITEMS) => {
    document.body.innerHTML = `<button id="trigger">View</button><talos-picture-viewer ${attrs}></talos-picture-viewer>`;
    const el = document.querySelector("talos-picture-viewer")!;
    if (items) el.items = items;
    const root = el.shadowRoot!;
    const $ = (p: string) => root.querySelector<HTMLElement>(`[part="${p}"]`)!;
    $("stage").getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON() {} });
    const key = (k: string) => $("stage").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const events: string[] = [];
    for (const t of ["talos:open", "talos:close", "talos:select", "talos:zoom"]) {
      el.addEventListener(t, (e) => events.push(`${t} ${JSON.stringify((e as CustomEvent).detail ?? null)}`));
    }
    return { el, $, key, events };
  };

  test("show() opens a modal dialog on the given picture, focus on the stage, the counter and caption filled", () => {
    const { el, $, events } = mount();
    document.getElementById("trigger")!.focus();
    el.show(1);
    expect(el.open).toBe(true);
    expect(($("dialog") as HTMLDialogElement).open).toBe(true);
    expect(el.shadowRoot!.activeElement).toBe($("stage"));
    expect($("counter").textContent).toBe("2 / 3");
    expect(($("image") as HTMLImageElement).alt).toBe("Array B");
    expect($("live").textContent).toBe("Picture 2 of 3: Array B");
    expect(events).toEqual(['talos:open {"index":1}']);
  });

  test("unzoomed, Left/Right step through the pictures and stop at the ends; Home/End jump", () => {
    const { el, $, key, events } = mount();
    el.show(0);
    key("ArrowLeft");
    expect(el.index).toBe(0);
    key("ArrowRight");
    key("ArrowRight");
    key("ArrowRight");
    expect(el.index).toBe(2);
    expect(($("next") as HTMLButtonElement).disabled).toBe(true);
    key("Home");
    expect(el.index).toBe(0);
    expect($("caption").textContent).toBe("Array A, 04:10");
    expect(events.filter((e) => e.startsWith("talos:select"))).toEqual(['talos:select {"index":1}', 'talos:select {"index":2}', 'talos:select {"index":0}']);
  });

  test("+ zooms, arrows then pan inside the limits, 0 fits; the zoom is announced and capped by max-zoom", () => {
    const { el, $, key, events } = mount(`max-zoom="2"`);
    el.show(0);
    key("+");
    expect(el.zoom).toBe(1.5);
    key("+");
    expect(el.zoom).toBe(2);
    expect(($("zoom-in") as HTMLButtonElement).disabled).toBe(true);
    expect($("live").textContent).toBe("Zoom 200%");
    key("ArrowLeft");
    expect(el.index).toBe(0);
    expect($("image").style.getPropertyValue("--_px")).toBe("40.00px");
    for (let i = 0; i < 20; i++) key("ArrowLeft");
    // (zoom - 1) * width / 2 = 400: the picture's edge stops at the stage edge.
    expect($("image").style.getPropertyValue("--_px")).toBe("400.00px");
    key("0");
    expect(el.zoom).toBe(1);
    expect($("image").style.getPropertyValue("--_px")).toBe("0.00px");
    expect(events.filter((e) => e.startsWith("talos:zoom"))).toEqual(['talos:zoom {"zoom":1.5}', 'talos:zoom {"zoom":2}', 'talos:zoom {"zoom":1}']);
  });

  test("a drag pans a zoomed picture; the wheel zooms about the pointer", () => {
    const { el, $ } = mount();
    el.show(0);
    const stage = $("stage");
    const p = (type: string, x: number, y: number) => stage.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1 }));
    p("pointerdown", 400, 300);
    p("pointermove", 500, 300);
    expect($("image").style.getPropertyValue("--_px")).toBe("0.00px");
    p("pointerup", 500, 300);
    const wheel = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
    Object.defineProperties(wheel, { clientX: { value: 600 }, clientY: { value: 300 } });
    stage.dispatchEvent(wheel);
    expect(el.zoom).toBeCloseTo(1.2);
    // The point 200px right of centre stays put: pan = 200 - 200 * 1.2.
    expect($("image").style.getPropertyValue("--_px")).toBe("-40.00px");
    p("pointerdown", 400, 300);
    p("pointermove", 420, 310);
    expect($("image").style.getPropertyValue("--_px")).toBe("-20.00px");
    expect($("image").style.getPropertyValue("--_py")).toBe("10.00px");
  });

  test("close (Escape's native close event) resets the zoom, returns focus and fires talos:close", () => {
    const { el, $, key, events } = mount();
    const trigger = document.getElementById("trigger")!;
    trigger.focus();
    el.show(0);
    key("+");
    el.close();
    expect(el.open).toBe(false);
    expect(el.zoom).toBe(1);
    expect(document.activeElement).toBe(trigger);
    expect(events.at(-1)).toBe("talos:close null");
  });

  test("a single src works without items; nothing to show never opens", () => {
    const { el, $ } = mount(`src="data:image/svg+xml,x" alt="Deck"`, null);
    expect($("prev").hidden).toBe(true);
    el.show();
    expect(el.open).toBe(true);
    expect(($("dialog") as HTMLElement).getAttribute("aria-label")).toBe("Deck");
    el.close();
    const empty = mount("", null).el;
    empty.show();
    expect(empty.open).toBe(false);
  });
});
