import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

// happy-dom has no 2D context: a recording one, and a fixed PNG export.
const calls: string[] = [];
const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
const saved = { getContext: proto.getContext, toDataURL: proto.toDataURL };
beforeAll(() => {
  proto.getContext = () =>
    new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : (...a: unknown[]) => calls.push(`${String(k)}(${a.map((n) => (typeof n === "number" ? Math.round(n) : n)).join(",")})`)),
      set: (t, k, v) => ((t[k as string] = v), true),
    });
  proto.toDataURL = () => "data:image/png;base64,SIG";
});
afterAll(() => Object.assign(proto, saved));

describe("<talos-signature-pad>", async () => {
  const { define } = await import("./register");
  const { TalosSignaturePad } = await import("./talos-signature-pad");
  define("talos-signature-pad", TalosSignaturePad);
  type S = InstanceType<typeof TalosSignaturePad>;

  afterEach(() => {
    document.body.innerHTML = "";
    calls.length = 0;
  });

  const mount = (attrs = ``) => {
    document.body.innerHTML = `<talos-signature-pad name="sig" ${attrs}></talos-signature-pad>`;
    const el = document.querySelector("talos-signature-pad") as S;
    const root = el.shadowRoot!;
    const canvas = root.querySelector("canvas")!;
    canvas.getBoundingClientRect = () => ({ left: 10, top: 10, width: 300, height: 120, right: 310, bottom: 130, x: 10, y: 10, toJSON() {} });
    const clear = root.querySelector<HTMLButtonElement>('[part="clear"]')!;
    const pointer = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1 }));
    const stroke = (pts: [number, number][]) => {
      pointer("pointerdown", ...pts[0]);
      for (const p of pts.slice(1)) pointer("pointermove", ...p);
      pointer("pointerup", ...pts[pts.length - 1]);
    };
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, canvas, clear, pointer, stroke, changes };
  };

  test("empty: an image named not signed, clear disabled, nothing submitted, required flags it", () => {
    const { el, canvas, clear } = mount(`required label="Sign here"`);
    expect(canvas.getAttribute("role")).toBe("img");
    expect(canvas.getAttribute("aria-label")).toBe("Sign here: not signed");
    expect(clear.disabled).toBe(true);
    expect(el.empty).toBe(true);
    expect(internals(el).formValue).toBeNull();
    expect(internals(el).flags.valueMissing).toBe(true);
  });

  test("a stroke draws in canvas coordinates and sets the PNG value on pointer up", () => {
    const { el, canvas, stroke, changes } = mount(`required`);
    stroke([[20, 20], [60, 40], [100, 30], [140, 50]]);
    expect(calls).toContain("moveTo(10,10)");
    expect(calls.some((c) => c.startsWith("quadraticCurveTo(50,30"))).toBe(true);
    expect(el.value).toBe("data:image/png;base64,SIG");
    expect(changes).toEqual(["data:image/png;base64,SIG"]);
    expect(internals(el).formValue).toBe("data:image/png;base64,SIG");
    expect(internals(el).flags).toEqual({});
    expect(canvas.getAttribute("aria-label")).toBe("Signature: signed");
  });

  test("a tap is a dot", () => {
    const { stroke } = mount();
    stroke([[50, 50]]);
    expect(calls.some((c) => c.startsWith("arc(40,40"))).toBe(true);
  });

  test("clear wipes the pad and announces the empty value", () => {
    const { el, clear, stroke, changes } = mount();
    stroke([[20, 20], [30, 30]]);
    expect(clear.disabled).toBe(false);
    clear.click();
    expect(el.value).toBe("");
    expect(el.empty).toBe(true);
    expect(changes).toEqual(["data:image/png;base64,SIG", ""]);
    expect(internals(el).formValue).toBeNull();
  });

  test("disabled ignores drawing; reset clears", () => {
    const { el, stroke } = mount();
    stroke([[20, 20], [30, 30]]);
    el.formResetCallback();
    expect(el.empty).toBe(true);
    el.disabled = true;
    stroke([[20, 20], [30, 30]]);
    expect(el.empty).toBe(true);
  });
});
