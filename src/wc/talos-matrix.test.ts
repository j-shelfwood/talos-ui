import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosMatrix } from "./talos-matrix";

// happy-dom has no 2D context: record calls on a fake one. The matrix takes its
// context in the constructor, so the stub is in place before any instance exists.
type FakeCtx = { calls: string[] } & Record<string, unknown>;
const ctxOf = new WeakMap<HTMLCanvasElement, FakeCtx>();
function fakeCtx(): FakeCtx {
  const calls: string[] = [];
  return new Proxy({ calls } as FakeCtx, {
    get: (t, k) => (k in t ? t[k as string] : () => calls.push(String(k))),
    set: (t, k, v) => ((t[k as string] = v), true),
  });
}

class FakeRO {
  static live = new Set<FakeRO>();
  constructor(readonly cb: ResizeObserverCallback) {}
  observe(): void { FakeRO.live.add(this); }
  unobserve(): void {}
  disconnect(): void { FakeRO.live.delete(this); }
}

const origGetContext = HTMLCanvasElement.prototype.getContext;
const origRO = globalThis.ResizeObserver;
beforeAll(() => {
  (HTMLCanvasElement.prototype as unknown as { getContext: () => FakeCtx }).getContext = function (
    this: HTMLCanvasElement,
  ) {
    let c = ctxOf.get(this);
    if (!c) ctxOf.set(this, (c = fakeCtx()));
    return c;
  };
  (globalThis as { ResizeObserver: unknown }).ResizeObserver = FakeRO;
  define("talos-matrix", TalosMatrix);
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = origGetContext;
  (globalThis as { ResizeObserver: unknown }).ResizeObserver = origRO;
});
afterEach(() => {
  document.body.innerHTML = "";
  FakeRO.live.clear();
});

function make(width: number, attrs: Record<string, string> = {}): TalosMatrix {
  const el = new TalosMatrix();
  Object.defineProperty(el, "clientWidth", { get: () => width, configurable: true });
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const canvas = (el: TalosMatrix) => el.shadowRoot!.querySelector("canvas")!;
const ctx = (el: TalosMatrix) => ctxOf.get(canvas(el))!;
const listbox = (el: TalosMatrix) => el.shadowRoot!.querySelector<HTMLElement>('[role="listbox"]');
const key = (target: Element, k: string) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));

describe("<talos-matrix> geometry", () => {
  test.each([0, 10])("container width %p draws no negative-size canvas or cells", (w) => {
    const el = make(w);
    document.body.appendChild(el);
    const c = canvas(el);
    expect(c.width).toBeGreaterThanOrEqual(0);
    expect(c.height).toBeGreaterThanOrEqual(0);
    expect(parseFloat(c.style.height)).toBeGreaterThanOrEqual(0);
    expect(ctx(el).calls.filter((k) => k === "fill")).toHaveLength(0);
  });

  test("a width that fits the grid still draws every cell", () => {
    const el = make(400, { cols: "4", rows: "2" });
    document.body.appendChild(el);
    expect(ctx(el).calls.filter((k) => k === "fill")).toHaveLength(8);
    expect(parseFloat(canvas(el).style.height)).toBeGreaterThan(0);
  });
});

describe("<talos-matrix> bands", () => {
  test("invert flips the band direction (bandOf)", () => {
    const el = make(400, { cols: "3", rows: "1", warn: "40", crit: "20", invert: "" });
    el.cells = [10, 30, 90];
    document.body.appendChild(el);
    expect(listbox(el)?.getAttribute("aria-label") ?? el.getAttribute("aria-label")).toContain(
      "1 critical, 1 warning",
    );
  });
});

describe("<talos-matrix> keyboard a11y", () => {
  test("arrow keys move an active descendant whose name is the focused cell", () => {
    const el = make(400, { cols: "3", rows: "2", warn: "50", crit: "90" });
    el.cells = [10, 60, 95, 20, 30, 40];
    document.body.appendChild(el);
    expect(el.getAttribute("role")).not.toBe("img");
    const lb = listbox(el)!;
    expect(lb).not.toBeNull();
    expect(lb.getAttribute("tabindex")).toBe("0");

    key(lb, "ArrowRight"); // -> cell 0
    key(lb, "ArrowRight"); // -> cell 1
    const id = lb.getAttribute("aria-activedescendant")!;
    const opt = el.shadowRoot!.getElementById(id)!;
    expect(opt.getAttribute("role")).toBe("option");
    expect(opt.getAttribute("aria-label")).toBe("Column 2, row 1: 60, warning");

    key(lb, "ArrowDown"); // -> cell 4
    const id2 = lb.getAttribute("aria-activedescendant")!;
    expect(id2).not.toBe(id);
    expect(el.shadowRoot!.getElementById(id2)!.getAttribute("aria-label")).toBe("Column 2, row 2: 30, nominal");
  });
});

describe("<talos-matrix> property API", () => {
  test("cells and highlight set before upgrade are applied on connect", () => {
    const el = make(400, { cols: "2", rows: "1", crit: "90" });
    const cells = [95, 10];
    Object.defineProperty(el, "cells", { value: cells, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(el, "highlight", { value: { index: 1 }, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "cells")).toBe(false);
    expect(el.cells).toBe(cells);
    expect(el.highlight).toEqual({ index: 1 });
    expect(listbox(el)!.getAttribute("aria-label")).toContain("1 critical");
    expect(ctx(el).calls).toContain("strokeRect");
  });
});

describe("<talos-matrix> lifecycle", () => {
  test("attribute change repaints on the next frame; disconnect leaks nothing", () => {
    const frames = installFrames();
    try {
      const el = make(400, { cols: "2", rows: "1" });
      el.cells = [95, 10];
      const added = new Set<string>();
      const add = el.addEventListener.bind(el);
      const remove = el.removeEventListener.bind(el);
      el.addEventListener = ((t: string, f: EventListener, o?: unknown) => (added.add(t), add(t, f, o as boolean))) as typeof el.addEventListener;
      el.removeEventListener = ((t: string, f: EventListener, o?: unknown) => (added.delete(t), remove(t, f, o as boolean))) as typeof el.removeEventListener;
      document.body.appendChild(el);
      frames.flush(5);
      expect(FakeRO.live.size).toBe(1);

      el.setAttribute("crit", "90");
      expect(frames.pending).toBe(1);
      frames.flush();
      expect(listbox(el)!.getAttribute("aria-label")).toContain("1 critical");

      el.setAttribute("warn", "5");
      el.remove();
      expect(frames.pending).toBe(0);
      expect(FakeRO.live.size).toBe(0);
      expect([...added]).toEqual([]);
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-matrix> Home / End", () => {
  test("jump to the first and last cell", () => {
    const el = make(400, { cols: "3", rows: "2" });
    el.cells = [1, 2, 3, 4, 5, 6];
    document.body.appendChild(el);
    const lb = listbox(el)!;
    const label = () => el.shadowRoot!.getElementById(lb.getAttribute("aria-activedescendant")!)!.getAttribute("aria-label");
    key(lb, "End");
    expect(label()).toStartWith("Column 3, row 2");
    key(lb, "Home");
    expect(label()).toStartWith("Column 1, row 1");
  });
});

describe("<talos-matrix> dimensions", () => {
  test("cols and rows are clamped to MAX_COLS / MAX_ROWS (1024)", () => {
    const el = make(400, { cols: "100000", rows: "100000" });
    document.body.appendChild(el);
    expect(listbox(el)!.getAttribute("aria-label")).toContain("1024");
  });
});
