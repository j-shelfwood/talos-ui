import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { PanelShapeBuilder, type Segment } from "./PanelShapeBuilder";
import { TalosPanel } from "./talos-panel";
import { TalosCorner } from "./talos-corner";
import { TalosNotch } from "./talos-notch";
import { TalosSheen } from "./talos-sheen";

define("talos-panel", TalosPanel);
define("talos-sheen", TalosSheen);

const DECORATORS = ["talos-corner", "talos-notch"];

let frames: ReturnType<typeof installFrames>;
let renders = 0;
const proto = TalosPanel.prototype as unknown as { render(): void };
const realRender = proto.render;

beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
  renders = 0;
  proto.render = function (this: TalosPanel) {
    renders++;
    realRender.call(this);
  };
});

afterEach(() => {
  document.body.innerHTML = "";
  proto.render = realRender;
  const reg = customElements as unknown as Record<string, unknown>;
  delete reg.get;
  delete reg.whenDefined;
  frames?.restore();
});

/**
 * Make talos-corner / talos-notch look undefined to the panel, with a
 * whenDefined promise the test resolves. Other test files share the registry
 * (instruments.test.ts imports the barrel), so the real state is not usable.
 */
function decoratorsPending() {
  const reg = customElements;
  const realGet = reg.get.bind(reg);
  const realWhen = reg.whenDefined.bind(reg);
  let resolve!: () => void;
  const pending = new Promise<void>((r) => (resolve = () => r()));
  Object.defineProperty(reg, "get", {
    configurable: true,
    value: (name: string) => (DECORATORS.includes(name) ? undefined : realGet(name)),
  });
  Object.defineProperty(reg, "whenDefined", {
    configurable: true,
    value: (name: string) =>
      DECORATORS.includes(name) ? pending.then(() => TalosCorner) : realWhen(name),
  });
  return { resolve };
}

function decoratorsDefined() {
  define("talos-corner", TalosCorner);
  define("talos-notch", TalosNotch);
}

function mount<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html;
  return document.body.firstElementChild as T;
}

const outline = (el: HTMLElement) =>
  el.shadowRoot!.querySelector("path.outline")!.getAttribute("d") ?? "";

function coords(d: string): Array<[number, number]> {
  return [...d.matchAll(/[ML](-?[\d.eE+-]+|NaN|-?Infinity),(-?[\d.eE+-]+|NaN|-?Infinity)/g)].map(
    (m) => [Number(m[1]), Number(m[2])],
  );
}

describe("PanelShapeBuilder clamping", () => {
  test("radius and notch larger than a tiny box stay inside [0,w]x[0,h]", () => {
    const w = 20;
    const h = 10;
    const segs: Segment[] = [
      { type: "corner", edge: "top-left", radius: 40 },
      { type: "corner", edge: "top-right", radius: 40 },
      { type: "corner", edge: "bottom-right", radius: 40 },
      { type: "corner", edge: "bottom-left", radius: 40 },
      { type: "notch", edge: "top", width: 200, depth: 200 },
      { type: "notch", edge: "right", width: 200, depth: 200 },
      { type: "notch", edge: "bottom", width: 200, depth: 200 },
      { type: "notch", edge: "left", width: 200, depth: 200 },
    ];
    const pts = coords(new PanelShapeBuilder({ width: w, height: h }).buildPath(segs));
    expect(pts.length).toBeGreaterThan(4);
    for (const [x, y] of pts) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(w);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(h);
    }
  });

  test("a notch wider than its edge between the corners is narrowed to fit", () => {
    const d = new PanelShapeBuilder({ width: 100, height: 50 }).buildPath([
      { type: "corner", edge: "top-left", radius: 10 },
      { type: "notch", edge: "top", width: 500, depth: 5 },
    ]);
    const top = coords(d).filter(([, y]) => y === 5);
    // the notch floor runs between the chamfer ends, never past them
    for (const [x] of top) {
      expect(x).toBeGreaterThanOrEqual(10);
      expect(x).toBeLessThanOrEqual(90);
    }
  });

  test("an in-range shape is unchanged", () => {
    const d = new PanelShapeBuilder({ width: 400, height: 200 }).buildPath([
      { type: "corner", edge: "top-left", radius: 16 },
      { type: "notch", edge: "top", width: 60, depth: 20 },
    ]);
    expect(d).toBe("M16,0 L170,0 L170,20 L230,20 L230,0 L400,0 L400,0 L400,200 L400,200 L0,200 L0,200 L0,16 L16,0 Z");
  });
});

describe("<talos-panel>", () => {
  test("renders its outline on connect while corner/notch are not defined", () => {
    decoratorsPending();
    const el = mount(`<talos-panel panel-width="300" panel-height="100"></talos-panel>`);
    expect(outline(el)).toMatch(/^M.* Z$/);
    expect(el.shadowRoot!.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 300 100");
  });

  test("re-renders once corner/notch get defined", async () => {
    const gate = decoratorsPending();
    mount(`<talos-panel><talos-corner edge="top-left" radius="8"></talos-corner></talos-panel>`);
    const before = renders;
    gate.resolve();
    await settle();
    frames.flush(1);
    expect(renders).toBeGreaterThan(before);
    expect(frames.pending).toBe(0);
  });

  test("disconnect before whenDefined resolves performs no render", async () => {
    const gate = decoratorsPending();
    const el = mount(`<talos-panel></talos-panel>`);
    el.remove();
    renders = 0;
    gate.resolve();
    await settle();
    frames.flush(5);
    expect(renders).toBe(0);
    expect(frames.pending).toBe(0);
  });

  test("connect/disconnect/connect does not stack the decorator listener", async () => {
    decoratorsDefined();
    const el = document.createElement("talos-panel");
    let live = 0;
    const add = el.addEventListener.bind(el);
    const remove = el.removeEventListener.bind(el);
    el.addEventListener = ((type: string, ...rest: [EventListener, unknown?]) => {
      if (type === "talos:decorator-changed") live++;
      return add(type, ...(rest as [EventListener]));
    }) as typeof el.addEventListener;
    el.removeEventListener = ((type: string, ...rest: [EventListener, unknown?]) => {
      if (type === "talos:decorator-changed") live--;
      return remove(type, ...(rest as [EventListener]));
    }) as typeof el.removeEventListener;
    document.body.append(el);
    el.remove();
    document.body.append(el);
    await settle();
    expect(live).toBe(1);
    el.remove();
    await settle();
    expect(live).toBe(0);
  });

  test("an attribute set after connect re-renders; unmount leaves no frame", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel panel-width="400" panel-height="200"></talos-panel>`);
    await settle();
    frames.flush(1);
    el.setAttribute("panel-width", "120");
    frames.flush(1);
    expect(el.shadowRoot!.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 120 200");
    expect(outline(el)).toContain("L120,0");
    el.setAttribute("panel-height", "90");
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("an attribute change while detached schedules no frame", () => {
    decoratorsDefined();
    const el = document.createElement("talos-panel");
    el.setAttribute("panel-width", "50");
    expect(frames.pending).toBe(0);
  });

  test("the animate stroke-draw stops when the panel is removed", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel animate animation-duration="1000"></talos-panel>`);
    await settle();
    frames.flush(2);
    expect(frames.pending).toBe(1);
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("an interrupted stroke-draw leaves the outline fully drawn", async () => {
    decoratorsDefined();
    const el = document.createElement("talos-panel");
    el.setAttribute("animate", "");
    el.setAttribute("animation-duration", "1000");
    const path = el.shadowRoot!.querySelector("path.outline") as SVGPathElement;
    path.getTotalLength = () => 100;
    document.body.append(el);
    await settle();
    frames.flush(2);
    expect(Number(path.style.strokeDashoffset)).toBeGreaterThan(0);
    el.remove();
    expect(path.style.strokeDashoffset).toBe("0");
  });

  test("animate added after connect runs the stroke-draw", async () => {
    decoratorsDefined();
    const el = document.createElement("talos-panel");
    const path = el.shadowRoot!.querySelector("path.outline") as SVGPathElement;
    path.getTotalLength = () => 100;
    document.body.append(el);
    await settle();
    frames.flush(2);
    expect(frames.pending).toBe(0);
    el.setAttribute("animate", "");
    frames.flush(3);
    expect(Number(path.style.strokeDashoffset)).toBeGreaterThan(0);
  });

  test("the animate stroke-draw settles to offset 0", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel animate animation-duration="100"></talos-panel>`);
    await settle();
    frames.flush(20);
    expect(frames.pending).toBe(0);
    const path = el.shadowRoot!.querySelector("path.outline") as SVGPathElement;
    expect(path.style.strokeDashoffset).toBe("0");
  });
});

describe("<talos-corner> / <talos-notch>", () => {
  test("a corner radius set after connect reshapes the panel outline", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel><talos-corner edge="top-left" radius="10"></talos-corner></talos-panel>`);
    await settle();
    frames.flush(1);
    expect(outline(el).startsWith("M10,0")).toBe(true);
    el.querySelector("talos-corner")!.setAttribute("radius", "30");
    frames.flush(1);
    expect(outline(el).startsWith("M30,0")).toBe(true);
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("a notch depth set after connect reshapes the outline and pads content", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel><talos-notch edge="top" width="60" depth="20"></talos-notch></talos-panel>`);
    await settle();
    frames.flush(1);
    expect(outline(el)).toContain("L170,20");
    el.querySelector("talos-notch")!.setAttribute("depth", "40");
    frames.flush(1);
    expect(outline(el)).toContain("L170,40");
    expect(outline(el)).not.toContain("L170,20");
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("removing a decorator restores the plain rectangle", async () => {
    decoratorsDefined();
    const el = mount(`<talos-panel><talos-corner edge="top-left" radius="10"></talos-corner></talos-panel>`);
    await settle();
    frames.flush(1);
    el.querySelector("talos-corner")!.remove();
    await settle();
    frames.flush(1);
    expect(outline(el).startsWith("M0,0")).toBe(true);
    el.remove();
    expect(frames.pending).toBe(0);
  });

  test("a detached decorator attribute change dispatches nothing", () => {
    decoratorsDefined();
    const corner = document.createElement("talos-corner") as TalosCorner;
    let fired = 0;
    document.addEventListener("talos:decorator-changed", () => fired++);
    corner.setAttribute("radius", "4");
    expect(fired).toBe(0);
    expect(corner.toSegment()).toBeNull();
    corner.setAttribute("edge", "top-right");
    expect(corner.toSegment()).toEqual({ type: "corner", edge: "top-right", radius: 4 });
  });
});

describe("<talos-sheen>", () => {
  const move = (target: Element, x: number, y: number) =>
    target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y }));

  test("pointer moves write the sheen props; a selector change clears the lit panel", () => {
    const el = mount(`<talos-sheen><div class="glass-panel"><span>x</span></div><div class="card"></div></talos-sheen>`);
    const panel = el.querySelector(".glass-panel") as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
    move(panel.querySelector("span")!, 50, 25);
    expect(panel.style.getPropertyValue("--talos-mx")).toBe("25.00%");
    expect(panel.style.getPropertyValue("--talos-my")).toBe("25.00%");
    expect(panel.style.getPropertyValue("--talos-sheen")).toBe("1");
    el.setAttribute("selector", ".card");
    expect(panel.style.getPropertyValue("--talos-sheen")).toBe("0");
    move(panel, 10, 10);
    expect(panel.style.getPropertyValue("--talos-sheen")).toBe("0");
    expect(frames.pending).toBe(0);
  });

  test("removal dims the lit panel and detaches the pointer listener", () => {
    const el = mount(`<talos-sheen><div class="glass-panel"></div></talos-sheen>`);
    const panel = el.querySelector(".glass-panel") as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    move(panel, 10, 10);
    expect(panel.style.getPropertyValue("--talos-sheen")).toBe("1");
    el.remove();
    expect(panel.style.getPropertyValue("--talos-sheen")).toBe("0");
    move(panel, 90, 90);
    expect(panel.style.getPropertyValue("--talos-mx")).toBe("10.00%");
    expect(frames.pending).toBe(0);
  });

  test("reconnecting does not double-bind", () => {
    const el = mount(`<talos-sheen><div class="glass-panel"></div></talos-sheen>`);
    let live = 1;
    const add = el.addEventListener.bind(el);
    const remove = el.removeEventListener.bind(el);
    el.addEventListener = ((type: string, ...rest: [EventListener, unknown?]) => {
      if (type === "pointermove") live++;
      return add(type, ...(rest as [EventListener]));
    }) as typeof el.addEventListener;
    el.removeEventListener = ((type: string, ...rest: [EventListener, unknown?]) => {
      if (type === "pointermove") live--;
      return remove(type, ...(rest as [EventListener]));
    }) as typeof el.removeEventListener;
    el.remove();
    document.body.append(el);
    document.body.append(el);
    expect(live).toBe(1);
    el.remove();
    expect(live).toBe(0);
  });
});

describe("register/talos-panel entry", () => {
  test("defines the panel together with its corner and notch decorators", async () => {
    const real = globalThis.customElements;
    const defined: string[] = [];
    const stub = {
      get: (name: string) => (defined.includes(name) ? TalosPanel : undefined),
      define: (name: string) => void defined.push(name),
    };
    Object.defineProperty(globalThis, "customElements", { value: stub, configurable: true, writable: true });
    try {
      await import(`./register/talos-panel.ts?case=entry-${Date.now()}`);
    } finally {
      Object.defineProperty(globalThis, "customElements", { value: real, configurable: true, writable: true });
    }
    expect(defined.sort()).toEqual(["talos-corner", "talos-notch", "talos-panel"]);
  });
});
