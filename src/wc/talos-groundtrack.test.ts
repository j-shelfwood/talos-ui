import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosGroundtrack } from "./talos-groundtrack";

// happy-dom has no 2D context: record calls on a fake one. The context is taken in
// the constructor, so the stub is in place before any instance exists.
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
  define("talos-groundtrack", TalosGroundtrack);
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = origGetContext;
  (globalThis as { ResizeObserver: unknown }).ResizeObserver = origRO;
});
afterEach(() => {
  document.body.innerHTML = "";
  FakeRO.live.clear();
});

function make(attrs: Record<string, string> = {}): TalosGroundtrack {
  const el = new TalosGroundtrack();
  Object.defineProperty(el, "clientWidth", { get: () => 360, configurable: true });
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const ctx = (el: TalosGroundtrack) => ctxOf.get(el.shadowRoot!.querySelector("canvas")!)!;

describe("<talos-groundtrack> property API", () => {
  test("sats and gateways set before upgrade are applied on connect", () => {
    const el = make();
    const sats = [{ lon: 0, lat: 0, band: 2 }, { lon: 10, lat: 5, band: 0 }];
    const gateways = [{ lon: 4, lat: 52, active: true }];
    Object.defineProperty(el, "sats", { value: sats, writable: true, configurable: true, enumerable: true });
    Object.defineProperty(el, "gateways", { value: gateways, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "sats")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(el, "gateways")).toBe(false);
    expect(el.sats).toBe(sats);
    expect(el.gateways).toBe(gateways);
    expect(el.getAttribute("aria-label")).toBe("2 satellites, 1 of 1 gateways in view");
  });
});

describe("<talos-groundtrack> lifecycle", () => {
  test("attribute change repaints on the next frame; disconnect leaks nothing", () => {
    const frames = installFrames();
    try {
      const el = make({ tracks: "0" });
      document.body.appendChild(el);
      expect(FakeRO.live.size).toBe(1);
      const strokes = () => ctx(el).calls.filter((k) => k === "stroke").length;
      const before = strokes(); // graticule + equator
      el.setAttribute("tracks", "3");
      expect(frames.pending).toBe(1);
      frames.flush();
      expect(strokes() - before).toBe(2 + 3);

      el.setAttribute("label", "Fleet");
      el.remove();
      expect(frames.pending).toBe(0);
      expect(FakeRO.live.size).toBe(0);
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-groundtrack> no data", () => {
  test("no sats is unknown and announced as no data", () => {
    const frames = installFrames();
    try {
      const el = make();
      el.gateways = [{ lon: 4, lat: 52, active: true }];
      document.body.appendChild(el);
      expect(el.getAttribute("data-state")).toBe("unknown");
      expect(el.getAttribute("aria-label")).toBe("no data, 1 of 1 gateways in view");
      el.sats = [{ lon: 0, lat: 0, band: 0 }];
      frames.flush();
      expect(el.getAttribute("data-state")).toBe("live");
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-groundtrack> a sat with no band", () => {
  test("is painted idle, never nominal", () => {
    const el = make();
    (el as unknown as { colour: (v: string) => string }).colour = (v) => v;
    el.sats = [{ lon: 0, lat: 0 }];
    document.body.appendChild(el);
    expect(ctx(el).fillStyle).toBe("--talos-muted-foreground");
  });
});

describe("<talos-groundtrack> tracks", () => {
  test("tracks is clamped to MAX_TRACKS (64)", () => {
    const el = make({ tracks: "100000" });
    document.body.appendChild(el);
    expect(ctx(el).calls.filter((k) => k === "stroke").length).toBe(2 + 64);
  });
});
