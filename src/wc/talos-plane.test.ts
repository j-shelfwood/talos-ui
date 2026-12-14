import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosPlane } from "./talos-plane";

beforeAll(() => define("talos-plane", TalosPlane));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}): TalosPlane {
  const el = new TalosPlane();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const sats = (el: TalosPlane) => el.shadowRoot!.querySelectorAll("circle.sat");
const listbox = (el: TalosPlane) => el.shadowRoot!.querySelector<SVGElement>('[role="listbox"]');
const key = (target: Element, k: string) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));

describe("<talos-plane> slots", () => {
  // 2000 rather than 100000: unclamped, 100000 slots build ~400k SVG nodes and
  // stall the run (observed before the clamp existed).
  test("slots is clamped to MAX_SLOTS (512)", () => {
    const el = make({ slots: "2000" });
    document.body.appendChild(el);
    expect(sats(el).length).toBe(512);
  });
});

describe("<talos-plane> keyboard a11y", () => {
  test("arrow keys move an active descendant whose name is the focused satellite", () => {
    const el = make({ slots: "4", "plane-label": "P3" });
    el.sats = [{ band: 0 }, { band: 2, eclipse: true }, { band: 1 }, { band: 0 }];
    document.body.appendChild(el);
    expect(el.getAttribute("role")).not.toBe("img");
    const lb = listbox(el)!;
    expect(lb).not.toBeNull();
    expect(lb.getAttribute("tabindex")).toBe("0");
    expect(lb.getAttribute("aria-label")).toContain("Orbital plane P3");

    key(lb, "ArrowRight"); // -> slot 0
    key(lb, "ArrowRight"); // -> slot 1
    const id = listbox(el)!.getAttribute("aria-activedescendant")!;
    const opt = el.shadowRoot!.getElementById(id)!;
    expect(opt.getAttribute("role")).toBe("option");
    expect(opt.getAttribute("aria-selected")).toBe("true");
    expect(opt.getAttribute("aria-label")).toBe("Satellite 2 of 4: critical, in eclipse");

    key(listbox(el)!, "ArrowRight");
    const id2 = listbox(el)!.getAttribute("aria-activedescendant")!;
    expect(el.shadowRoot!.getElementById(id2)!.getAttribute("aria-label")).toBe("Satellite 3 of 4: warning");
  });
});

describe("<talos-plane> property API", () => {
  test("sats set before upgrade are applied on connect", () => {
    const el = make({ slots: "3" });
    const v = [{ band: 2 }, { band: 0 }, { band: 0 }];
    Object.defineProperty(el, "sats", { value: v, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "sats")).toBe(false);
    expect(el.sats).toBe(v);
    expect(sats(el)[0].getAttribute("fill")).toBe("var(--_critical)");
  });
});

describe("<talos-plane> lifecycle", () => {
  test("attribute change re-renders; disconnect leaks no frames or listeners", () => {
    const frames = installFrames();
    try {
      const el = make({ slots: "3" });
      const added = new Set<string>();
      const add = el.addEventListener.bind(el);
      const remove = el.removeEventListener.bind(el);
      el.addEventListener = ((t: string, f: EventListener, o?: unknown) => (added.add(t), add(t, f, o as boolean))) as typeof el.addEventListener;
      el.removeEventListener = ((t: string, f: EventListener, o?: unknown) => (added.delete(t), remove(t, f, o as boolean))) as typeof el.removeEventListener;
      document.body.appendChild(el);
      el.setAttribute("slots", "5");
      expect(sats(el).length).toBe(5);
      el.remove();
      expect(frames.pending).toBe(0);
      expect([...added]).toEqual([]);
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-plane> no data", () => {
  test("no sats is unknown and the listbox says no data", () => {
    const el = make({ label: "P1" });
    document.body.appendChild(el);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(listbox(el)!.getAttribute("aria-label")).toContain("no data");
    el.sats = [{ band: 0 }];
    expect(el.getAttribute("data-state")).toBe("live");
    expect(listbox(el)!.getAttribute("aria-label")).not.toContain("no data");
  });
});

describe("<talos-plane> a sat with no band", () => {
  test("reads idle and announces no data, never nominal", () => {
    const el = make({ slots: "3" });
    el.sats = [{ band: 0 }];
    document.body.appendChild(el);
    const dots = sats(el);
    expect(dots[0].getAttribute("fill")).toBe("var(--_nominal)");
    expect(dots[1].getAttribute("fill")).toBe("var(--talos-muted-foreground, hsl(0 0% 60%))");
    expect(dots[1].getAttribute("aria-label")).toBe("Satellite 2 of 3: no data");
    expect(dots[2].getAttribute("aria-label")).toBe("Satellite 3 of 3: no data");
  });
});

describe("<talos-plane> Home / End", () => {
  test("jump to the first and last satellite", () => {
    const el = make({ slots: "5" });
    el.sats = [{ band: 0 }, { band: 0 }, { band: 0 }, { band: 0 }, { band: 2 }];
    document.body.appendChild(el);
    const active = () => listbox(el)!.getAttribute("aria-activedescendant");
    key(listbox(el)!, "End");
    expect(active()).toBe("slot-4");
    key(listbox(el)!, "Home");
    expect(active()).toBe("slot-0");
  });
});
