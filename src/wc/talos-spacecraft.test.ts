import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { installFrames } from "../../test/dom/frames";
import { define } from "./register";
import { TalosSpacecraft } from "./talos-spacecraft";

beforeAll(() => define("talos-spacecraft", TalosSpacecraft));
afterEach(() => {
  document.body.innerHTML = "";
});

const listbox = (el: TalosSpacecraft) => el.shadowRoot!.querySelector<SVGElement>('[role="listbox"]');
const part = (el: TalosSpacecraft, id: string) => el.shadowRoot!.querySelector<SVGGElement>(`[data-part="${id}"]`)!;
const key = (target: Element, k: string) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));

describe("<talos-spacecraft> keyboard a11y", () => {
  test("arrow keys move an active descendant whose name is the focused part", () => {
    const el = new TalosSpacecraft();
    el.setAttribute("label", "SAT-7");
    el.parts = { bus: { band: 0 }, gpu: { band: 2, value: 91 } };
    document.body.appendChild(el);
    expect(el.getAttribute("role")).not.toBe("img");
    const lb = listbox(el)!;
    expect(lb).not.toBeNull();
    expect(lb.getAttribute("tabindex")).toBe("0");
    expect(lb.getAttribute("aria-label")).toContain("SAT-7");

    key(lb, "ArrowRight"); // -> bus
    key(listbox(el)!, "ArrowRight"); // -> gpu
    const id = listbox(el)!.getAttribute("aria-activedescendant")!;
    const opt = el.shadowRoot!.getElementById(id)!;
    expect(opt.getAttribute("role")).toBe("option");
    expect(opt.getAttribute("aria-selected")).toBe("true");
    expect(opt.getAttribute("aria-label")).toBe("GPU payload: 91, critical");

    key(listbox(el)!, "ArrowRight"); // -> solarL
    const id2 = listbox(el)!.getAttribute("aria-activedescendant")!;
    expect(el.shadowRoot!.getElementById(id2)!.getAttribute("aria-label")).toBe("left solar wing: no data");
  });
});

describe("<talos-spacecraft> property API", () => {
  test("parts set before upgrade are applied on connect", () => {
    const el = new TalosSpacecraft();
    const v = { radL: { band: 1 } };
    Object.defineProperty(el, "parts", { value: v, writable: true, configurable: true, enumerable: true });
    document.body.appendChild(el);
    expect(Object.prototype.hasOwnProperty.call(el, "parts")).toBe(false);
    expect(el.parts).toBe(v);
    expect(part(el, "radL").style.getPropertyValue("--_band")).toBe("var(--_warning)");
  });
});

describe("<talos-spacecraft> lifecycle", () => {
  test("attribute change re-renders; disconnect leaks no frames or listeners", () => {
    const frames = installFrames();
    try {
      const el = new TalosSpacecraft();
      const added = new Set<string>();
      const add = el.addEventListener.bind(el);
      const remove = el.removeEventListener.bind(el);
      el.addEventListener = ((t: string, f: EventListener, o?: unknown) => (added.add(t), add(t, f, o as boolean))) as typeof el.addEventListener;
      el.removeEventListener = ((t: string, f: EventListener, o?: unknown) => (added.delete(t), remove(t, f, o as boolean))) as typeof el.removeEventListener;
      document.body.appendChild(el);
      el.setAttribute("selected", "radR");
      expect(el.shadowRoot!.querySelector(".sel-outline")).not.toBeNull();
      el.remove();
      expect(frames.pending).toBe(0);
      expect([...added]).toEqual([]);
    } finally {
      frames.restore();
    }
  });
});

describe("<talos-spacecraft> no data", () => {
  test("no parts is unknown; the schematic and its parts say no data", () => {
    const el = new TalosSpacecraft();
    document.body.appendChild(el);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(listbox(el)!.getAttribute("aria-label")).toContain("no data");
    expect(part(el, "bus").getAttribute("aria-label")).toBe("bus: no data");
    el.parts = { bus: { band: 1 } };
    expect(el.getAttribute("data-state")).toBe("live");
    expect(listbox(el)!.getAttribute("aria-label")).not.toContain("no data");
  });
});

describe("<talos-spacecraft> a part with no band", () => {
  test("reads idle and announces no data, never nominal", () => {
    const el = new TalosSpacecraft();
    el.parts = { bus: { band: 0 }, gpu: { value: 40 } };
    document.body.appendChild(el);
    const idle = "var(--talos-muted-foreground, hsl(0 0% 60%))";
    expect(part(el, "bus").style.getPropertyValue("--_band")).toBe("var(--_nominal)");
    expect(part(el, "gpu").style.getPropertyValue("--_band")).toBe(idle);
    expect(part(el, "gpu").getAttribute("aria-label")).toBe("GPU payload: 40, no data");
    expect(part(el, "radL").style.getPropertyValue("--_band")).toBe(idle);
    expect(part(el, "radL").getAttribute("aria-label")).toBe("left radiator: no data");
  });
});

describe("<talos-spacecraft> Home / End", () => {
  test("jump to the first and last part", () => {
    const el = new TalosSpacecraft();
    el.parts = { bus: { band: 0 } };
    document.body.appendChild(el);
    key(listbox(el)!, "End");
    expect(el.getAttribute("selected")).toBe("antenna");
    key(listbox(el)!, "Home");
    expect(el.getAttribute("selected")).toBe("bus");
  });
});
