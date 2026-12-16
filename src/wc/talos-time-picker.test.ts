import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { parseClock, clockText, usesTwelveHours } from "./talos-time-picker";

const internals = stubInternals();

describe("time model", () => {
  test("parseClock reads HH:MM only; clockText wraps into the day", () => {
    expect(parseClock("09:30")).toBe(570);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("9.30")).toBeNull();
    expect(clockText(1440 + 61)).toBe("01:01");
    expect(clockText(-15)).toBe("23:45");
  });
  test("the hour cycle follows the locale", () => {
    expect(usesTwelveHours("en-US")).toBe(true);
    expect(usesTwelveHours("nl-NL")).toBe(false);
  });
});

describe("<talos-time-picker>", async () => {
  const { define } = await import("./register");
  const { TalosTimePicker } = await import("./talos-time-picker");
  define("talos-time-picker", TalosTimePicker);
  type T = InstanceType<typeof TalosTimePicker>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="09:30" locale="nl-NL"`) => {
    document.body.innerHTML = `<talos-time-picker name="t" label="Start" ${attrs}></talos-time-picker>`;
    const el = document.querySelector("talos-time-picker") as T;
    const root = el.shadowRoot!;
    const seg = (s: string) => root.querySelector<HTMLElement>(`[data-seg="${s}"]`)!;
    const key = (s: string, k: string) => seg(s).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, seg, key, changes };
  };

  test("24-hour locale: hour and minute spinbuttons, no AM/PM", () => {
    const { seg, root } = mount();
    expect(seg("hour").getAttribute("role")).toBe("spinbutton");
    expect([seg("hour").textContent, seg("minute").textContent]).toEqual(["09", "30"]);
    expect(seg("hour").getAttribute("aria-valuemax")).toBe("23");
    expect(seg("period").hidden).toBe(true);
    expect(root.querySelector('[part="field"]')!.getAttribute("aria-label")).toBe("Start");
  });

  test("12-hour locale shows 1–12 and the day period; the value stays 24-hour", () => {
    const { el, seg, key } = mount(`value="21:05" locale="en-US"`);
    expect([seg("hour").textContent, seg("minute").textContent, seg("period").textContent]).toEqual(["09", "05", "PM"]);
    expect(seg("period").hidden).toBe(false);
    key("period", "a");
    expect(el.value).toBe("09:05");
    key("hour", "ArrowUp");
    key("hour", "ArrowUp");
    key("hour", "ArrowUp");
    expect(el.value).toBe("12:05");
    expect(seg("period").textContent).toBe("PM");
  });

  test("hour-cycle overrides the locale", () => {
    const { seg } = mount(`value="21:05" locale="en-US" hour-cycle="h23"`);
    expect(seg("hour").textContent).toBe("21");
  });

  test("arrows step the minute by step and wrap; an off-step minute snaps", () => {
    const { el, key, changes } = mount(`value="09:50" step="15" locale="nl-NL"`);
    key("minute", "ArrowDown");
    expect(el.value).toBe("09:45");
    key("minute", "ArrowUp");
    expect(el.value).toBe("09:00");
    key("hour", "ArrowDown");
    expect(el.value).toBe("08:00");
    expect(changes).toEqual(["09:45", "09:00", "08:00"]);
  });

  test("typed digits fill a segment and move focus on", async () => {
    const { el, key, seg, root } = mount();
    seg("hour").focus();
    key("hour", "1");
    expect(el.value).toBe("01:30");
    key("hour", "4");
    expect(el.value).toBe("14:30");
    await Promise.resolve();
    expect(root.activeElement).toBe(seg("minute"));
    key("minute", "7");
    expect(el.value).toBe("14:07");
  });

  test("empty: the first step shows min; Backspace clears; required flags empty", () => {
    const { el, key, seg } = mount(`min="08:00" required locale="nl-NL"`);
    expect(seg("hour").textContent).toBe("--");
    expect(internals(el).flags.valueMissing).toBe(true);
    key("hour", "ArrowUp");
    expect(el.value).toBe("08:00");
    expect(internals(el).formValue).toBe("08:00");
    key("minute", "Backspace");
    expect(el.value).toBe("");
    expect(internals(el).formValue).toBeNull();
  });

  test("a step that does not divide 60 cycles through valid minutes only", async () => {
    const { el, key } = await Promise.resolve(mount(`value="09:45" step="45" locale="nl-NL"`));
    key("minute", "ArrowUp");
    expect(el.value).toBe("09:00");
    expect(internals(el).flags).toEqual({});
    key("minute", "ArrowDown");
    expect(el.value).toBe("09:45");
    key("minute", "End");
    expect(el.value).toBe("09:45");
  });

  test("min, max and step set validity", () => {
    const { el } = mount(`value="07:00" min="08:00" max="18:00" step="15" locale="nl-NL"`);
    expect(internals(el).flags.rangeUnderflow).toBe(true);
    el.value = "19:00";
    expect(internals(el).flags.rangeOverflow).toBe(true);
    el.value = "10:10";
    expect(internals(el).flags.stepMismatch).toBe(true);
    el.value = "10:15";
    expect(internals(el).flags).toEqual({});
    el.value = "noon";
    expect(internals(el).flags.badInput).toBe(true);
  });

  test("disabled ignores keys and leaves the tab order", () => {
    const { el, key, seg } = mount();
    el.disabled = true;
    key("hour", "ArrowUp");
    expect(el.value).toBe("09:30");
    expect(seg("hour").tabIndex).toBe(-1);
  });
});
