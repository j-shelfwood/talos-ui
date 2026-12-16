import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { arcFraction, arcSpan } from "./arc";

const internals = stubInternals();

describe("arc geometry", () => {
  test("the 240° arc opens downward: left end, top middle, right end", () => {
    const { start, sweep, end } = arcSpan(240);
    expect([start, end]).toEqual([150, 390]);
    expect(arcFraction(0, -1, start, sweep)).toBeCloseTo(0.5);
    expect(arcFraction(-Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), start, sweep)).toBeCloseTo(0);
    expect(arcFraction(1, 0, start, sweep)).toBeCloseTo(0.875);
  });
  test("a point in the opening snaps to the nearer end; sweep clamps to 180..300", () => {
    const { start, sweep } = arcSpan(240);
    expect(arcFraction(-0.1, 1, start, sweep)).toBe(0);
    expect(arcFraction(0.1, 1, start, sweep)).toBe(1);
    expect(arcSpan(400).sweep).toBe(300);
    expect(arcSpan(10).sweep).toBe(180);
  });
});

describe("<talos-arc-picker>", async () => {
  const { define } = await import("./register");
  const { TalosArcPicker } = await import("./talos-arc-picker");
  define("talos-arc-picker", TalosArcPicker);
  type AP = InstanceType<typeof TalosArcPicker>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="40" warn="70" crit="90"`) => {
    document.body.innerHTML = `<talos-arc-picker name="lvl" label="Throttle" ${attrs}></talos-arc-picker>`;
    const el = document.querySelector("talos-arc-picker") as AP;
    const root = el.shadowRoot!;
    const dial = root.querySelector<HTMLElement>('[part="dial"]')!;
    root.querySelector("svg")!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 160, height: 160, right: 160, bottom: 160, x: 0, y: 0, toJSON() {} });
    const key = (k: string) => dial.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const pointer = (type: string, x: number, y: number) =>
      dial.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1 }));
    const changes: number[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, dial, key, pointer, changes };
  };

  test("a slider labelled by its caption, the value in the readout", () => {
    const { dial, root } = mount();
    expect(dial.getAttribute("role")).toBe("slider");
    expect(dial.getAttribute("aria-valuenow")).toBe("40");
    expect(dial.getAttribute("aria-label")).toBe("Throttle");
    expect(root.querySelector('[part="readout"]')!.textContent).toBe("40");
    expect(root.querySelector('[part="caption"]')!.textContent).toBe("Throttle");
  });

  test("keys step the value and the band follows it", () => {
    const { el, dial, key, changes } = mount(`value="65" step="5" warn="70" crit="90"`);
    const bands: string[] = [];
    el.addEventListener("talos:band", (e) => bands.push((e as CustomEvent).detail.to));
    key("ArrowUp");
    expect(el.value).toBe(70);
    expect(el.getAttribute("data-band")).toBe("warning");
    expect(dial.getAttribute("aria-valuetext")).toBe("70, warning");
    key("End");
    expect(el.getAttribute("data-band")).toBe("critical");
    key("PageDown");
    expect(el.value).toBe(50);
    expect(changes).toEqual([70, 100, 50]);
    expect(bands).toEqual(["warning", "critical", "nominal"]);
  });

  test("a press on the dial sets the value at that angle, a drag follows it", () => {
    const { el, pointer } = mount();
    pointer("pointerdown", 80, 0); // top of the dial: halfway
    expect(el.value).toBe(50);
    pointer("pointermove", 160, 80); // right: 210° of 240°
    expect(el.value).toBe(88);
    pointer("pointerup", 160, 80);
    pointer("pointermove", 0, 80);
    expect(el.value).toBe(88);
  });

  test("no value: readout —, no band, submits nothing, required flags it", () => {
    const { el, root, dial } = mount(`required`);
    expect(root.querySelector('[part="readout"]')!.textContent).toBe("—");
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(dial.getAttribute("aria-valuetext")).toBe("not set");
    expect(internals(el).formValue).toBeNull();
    expect(internals(el).flags.valueMissing).toBe(true);
  });

  test("disabled ignores keys and pointer", () => {
    const { el, key, pointer, dial } = mount();
    el.disabled = true;
    key("ArrowUp");
    pointer("pointerdown", 80, 0);
    expect(el.value).toBe(40);
    expect(dial.tabIndex).toBe(-1);
  });
});
