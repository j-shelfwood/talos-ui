import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { hexToHsv, hsvToHex, normalizeHex } from "./talos-color-picker";

const internals = stubInternals();

describe("colour model", () => {
  test("normalizeHex accepts #rgb and bare hex, rejects the rest", () => {
    expect(normalizeHex("#F0a")).toBe("#ff00aa");
    expect(normalizeHex("3fa7d6")).toBe("#3fa7d6");
    expect(normalizeHex("red")).toBeNull();
  });
  test("HSV round-trips and a grey keeps the given hue", () => {
    for (const hex of ["#3fa7d6", "#ff0000", "#00ff80", "#123456"]) expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    expect(hexToHsv("#808080", 200).h).toBe(200);
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
  });
});

describe("<talos-color-picker>", async () => {
  const { define } = await import("./register");
  const { TalosColorPicker } = await import("./talos-color-picker");
  define("talos-color-picker", TalosColorPicker);
  type C = InstanceType<typeof TalosColorPicker>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const rect = (w: number, h: number) => () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h, x: 0, y: 0, toJSON() {} });
  const mount = (attrs = `value="#ff0000"`) => {
    document.body.innerHTML = `<talos-color-picker name="c" label="Accent" ${attrs}></talos-color-picker>`;
    const el = document.querySelector("talos-color-picker") as C;
    const root = el.shadowRoot!;
    const area = root.querySelector<HTMLElement>('[part="area"]')!;
    const hue = root.querySelector<HTMLElement>('[part="hue"]')!;
    const hex = root.querySelector<HTMLInputElement>('[part="hex"]')!;
    area.getBoundingClientRect = rect(200, 100);
    hue.getBoundingClientRect = rect(360, 10);
    const key = (t: HTMLElement, k: string, shiftKey = false) => t.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }));
    const pointer = (t: HTMLElement, type: string, x: number, y = 5) =>
      t.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1 }));
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, area, hue, hex, key, pointer, changes };
  };

  test("two labelled sliders and a hex field showing the value", () => {
    const { area, hue, hex, root } = mount(`value="#3FA7D6"`);
    expect(area.getAttribute("role")).toBe("slider");
    expect(hue.getAttribute("aria-label")).toBe("Hue");
    expect(hue.getAttribute("aria-valuenow")).toBe("199");
    expect(area.getAttribute("aria-valuetext")).toBe("Saturation 71%, brightness 84%");
    expect(hex.value).toBe("#3fa7d6");
    expect(root.querySelector('[part="panel"]')!.getAttribute("aria-label")).toBe("Accent");
  });

  test("hue keys turn the colour; area keys set saturation and brightness", () => {
    const { el, area, hue, key, changes } = mount();
    key(hue, "ArrowRight", true);
    expect(el.value).toBe("#ff2a00");
    key(hue, "Home");
    key(area, "ArrowDown");
    key(area, "ArrowDown");
    expect(el.value).toBe("#fa0000");
    key(area, "Home");
    expect(el.value).toBe("#fafafa");
    expect(changes).toEqual(["#ff2a00", "#ff0000", "#fc0000", "#fa0000", "#fafafa"]);
  });

  test("a grey keeps its hue: back out of white returns to the same hue", () => {
    const { el, area, hue, key } = mount(`value="#00ff00"`);
    key(area, "Home");
    expect(el.value).toBe("#ffffff");
    key(area, "End");
    expect(el.value).toBe("#00ff00");
    expect(hue.getAttribute("aria-valuenow")).toBe("120");
  });

  test("pointer on the area and the strip", () => {
    const { el, area, hue, pointer } = mount();
    pointer(area, "pointerdown", 100, 0); // half saturation, full brightness
    expect(el.value).toBe("#ff8080");
    pointer(area, "pointermove", 200, 50);
    expect(el.value).toBe("#800000");
    pointer(area, "pointerup", 200, 50);
    pointer(hue, "pointerdown", 240);
    expect(el.value).toBe("#000080");
  });

  test("the hex field commits on Enter; junk restores the value", () => {
    const { el, hex } = mount();
    hex.value = "0f0";
    hex.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(el.value).toBe("#00ff00");
    hex.value = "nope";
    hex.dispatchEvent(new Event("blur"));
    expect(el.value).toBe("#00ff00");
    expect(hex.value).toBe("#00ff00");
    expect(internals(el).formValue).toBe("#00ff00");
  });

  test("no value submits nothing and required flags it; disabled ignores input", () => {
    const { el, hue, key } = mount(`required`);
    expect(internals(el).formValue).toBeNull();
    expect(internals(el).flags.valueMissing).toBe(true);
    el.disabled = true;
    key(hue, "ArrowRight");
    expect(el.value).toBe("");
    expect(hue.tabIndex).toBe(-1);
  });
});
