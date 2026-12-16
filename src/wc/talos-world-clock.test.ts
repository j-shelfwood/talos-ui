import { afterEach, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosWorldClock, cityOf, offsetLabel, zoneOffset } from "./talos-world-clock";

define("talos-world-clock", TalosWorldClock);

const NOON = Date.UTC(2026, 11, 16, 12, 0);

describe("zone helpers", () => {
  test("offsets from Intl time zones, DST included; unknown zones are null", () => {
    expect(zoneOffset("Europe/Amsterdam", NOON)).toBe(60);
    expect(zoneOffset("Europe/Amsterdam", Date.UTC(2026, 6, 1, 12))).toBe(120);
    expect(zoneOffset("America/New_York", NOON)).toBe(-300);
    expect(zoneOffset("Asia/Kolkata", NOON)).toBe(330);
    expect(zoneOffset("Mars/Olympus", NOON)).toBeNull();
    expect(cityOf("America/New_York")).toBe("New York");
    expect([offsetLabel(330), offsetLabel(-300), offsetLabel(0)]).toEqual(["UTC+5:30", "UTC−5", "UTC+0"]);
  });
});

describe("<talos-world-clock>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="${NOON}"`) => {
    document.body.innerHTML = `<talos-world-clock zones="Europe/Amsterdam America/New_York Asia/Kolkata" locale="en-GB" label="Ops desks" ${attrs}></talos-world-clock>`;
    const el = document.querySelector("talos-world-clock") as TalosWorldClock;
    const root = el.shadowRoot!;
    const scale = root.querySelector<HTMLElement>('[part="scale"]')!;
    const times = () => [...root.querySelectorAll('[part="time"]')].map((n) => n.textContent);
    const key = (k: string) => scale.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const changes: (number | null)[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, scale, times, key, changes };
  };

  test("one row per zone reads the cursor instant in its local time, with offset and city", () => {
    const { root, times, scale } = mount();
    expect([...root.querySelectorAll('[part="city"]')].map((n) => n.textContent)).toEqual(["Amsterdam", "New York", "Kolkata"]);
    expect(times()).toEqual(["13:00", "7:00", "17:30"]);
    expect([...root.querySelectorAll('[part="offset"]')].map((n) => n.textContent)).toEqual(["UTC+1", "UTC−5", "UTC+5:30"]);
    expect(scale.getAttribute("role")).toBe("slider");
    expect(scale.getAttribute("aria-label")).toBe("Ops desks");
    expect(scale.getAttribute("aria-valuetext")).toBe("Amsterdam 13:00, New York 7:00, Kolkata 17:30");
  });

  test("each strip draws its own local hours: night hatched, local midnight a major tick with the date", () => {
    const { root } = mount();
    const strips = [...root.querySelectorAll<HTMLElement>('[part="strip"]')];
    // 24 h window: 24 hour ticks per whole-hour zone, the Kolkata row too (half-hour offset).
    expect(strips.map((s) => s.querySelectorAll(".tick").length)).toEqual([24, 24, 24]);
    // 12 night hours, plus the hour before the window, which shades a partial hour at the left edge.
    expect(strips.map((s) => s.querySelectorAll(".night").length)).toEqual([13, 13, 13]);
    expect(strips[2].querySelector<HTMLElement>(".night")!.style.left).toBe("-2.083%");
    const ams = strips[0].querySelector<HTMLElement>(".hour[data-major]")!;
    // Amsterdam midnight is 11 h after the window start (13:00 local - 12 h = 01:00): 23/24.
    expect(ams.style.left).toBe("95.833%");
    expect(ams.textContent).toBe("Thu 17");
  });

  test("arrows move 15 minutes, PageUp and the +1h button an hour, Home returns to now", () => {
    const { el, key, times, root, changes } = mount();
    key("ArrowRight");
    expect(times()[0]).toBe("13:15");
    key("PageUp");
    root.querySelector<HTMLButtonElement>('[part="later"]')!.click();
    expect(times()[0]).toBe("15:15");
    root.querySelector<HTMLButtonElement>('[part="earlier"]')!.click();
    expect(el.value).toBe(NOON + 75 * 60_000);
    key("Home");
    expect(el.value).toBeNull();
    expect(el.hasAttribute("data-now")).toBe(true);
    expect(changes).toEqual([NOON + 15 * 60_000, NOON + 75 * 60_000, NOON + 135 * 60_000, NOON + 75 * 60_000, null]);
  });

  test("dragging the scale brings later hours under the cursor, snapped to 15 minutes", () => {
    const { el, root, scale } = mount();
    for (const s of root.querySelectorAll<HTMLElement>('[part="strip"]')) {
      s.getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 36, right: 480, bottom: 36, x: 0, y: 0, toJSON() {} });
    }
    const p = (type: string, x: number) => scale.dispatchEvent(new PointerEvent(type, { clientX: x, bubbles: true, cancelable: true, pointerId: 1 }));
    p("pointerdown", 300);
    p("pointermove", 260); // 40 px of 480 px across 24 h = 2 h later
    expect(el.value).toBe(NOON + 2 * 3_600_000);
    p("pointerup", 260);
  });

  test("without zones there is no data; an unknown zone reads — in its row", () => {
    document.body.innerHTML = `<talos-world-clock></talos-world-clock><talos-world-clock zones="Mars/Olympus" value="${NOON}"></talos-world-clock>`;
    const [empty, bad] = [...document.querySelectorAll("talos-world-clock")];
    expect(empty.getAttribute("data-state")).toBe("unknown");
    expect(empty.shadowRoot!.querySelector(".empty")!.textContent).toBe("—");
    expect(bad.shadowRoot!.querySelector('[part="time"]')!.textContent).toBe("—");
  });

  test("following now, it sets one wake at the next minute boundary and none with a fixed value", () => {
    const saved = globalThis.setTimeout;
    const waits: number[] = [];
    globalThis.setTimeout = ((_fn: () => void, ms: number) => (waits.push(ms), 1)) as unknown as typeof setTimeout;
    try {
      mount(``);
      expect(waits.length).toBeGreaterThan(0);
      expect(waits.at(-1)!).toBeLessThanOrEqual(60_050);
      waits.length = 0;
      mount();
      expect(waits.length).toBe(0);
    } finally {
      globalThis.setTimeout = saved;
    }
  });

  test("hour labels and offsets use the locale's digits", () => {
    const { el, root } = mount();
    el.setAttribute("locale", "ar-EG");
    const offsets = [...root.querySelectorAll('[part="offset"]')].map((n) => n.textContent);
    expect(offsets[2]).toBe("UTC+٥:٣٠");
    expect(root.querySelector(".hour:not([data-major])")!.textContent).toMatch(/^[٠-٩]+$/);
  });
});
