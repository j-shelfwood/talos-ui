import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import "./index";
import { ageText, dataState, parseTime, STATE_CSS, stateTimerRunning } from "./state";
import { installFrames, settle } from "../../test/dom/frames";

/** A fake wall clock and interval queue: `advance(ms)` moves Date.now and fires
 *  every interval whose period elapsed. */
function installClock(start = 1_700_000_000_000) {
  let now = start;
  const intervals = new Map<number, { fn: () => void; ms: number; next: number }>();
  let id = 1;
  const nowSpy = spyOn(Date, "now").mockImplementation(() => now);
  const saved = { si: globalThis.setInterval, ci: globalThis.clearInterval };
  globalThis.setInterval = ((fn: () => void, ms: number) => {
    intervals.set(id, { fn, ms, next: now + ms });
    return id++;
  }) as unknown as typeof setInterval;
  globalThis.clearInterval = ((h: number) => {
    intervals.delete(h);
  }) as unknown as typeof clearInterval;
  return {
    get now() {
      return now;
    },
    get intervals() {
      return intervals.size;
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...intervals.values()].filter((t) => t.next <= end).sort((a, b) => a.next - b.next)[0];
        if (!due) break;
        now = due.next;
        due.next += due.ms;
        due.fn();
      }
      now = end;
    },
    restore() {
      nowSpy.mockRestore();
      globalThis.setInterval = saved.si;
      globalThis.clearInterval = saved.ci;
    },
  };
}

let clock: ReturnType<typeof installClock>;
let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  document.body.innerHTML = "";
  clock = installClock();
  frames = installFrames();
});
afterEach(() => {
  document.body.innerHTML = "";
  clock.advance(1000); // let the timer notice the disconnects
  clock.restore();
  frames.restore();
});

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}
const age = (el: Element) => el.shadowRoot!.querySelector('[part~="age"]') as HTMLElement | null;

describe("parsing", () => {
  test("updated-at takes epoch ms or ISO 8601", () => {
    expect(parseTime("1700000000000")).toBe(1_700_000_000_000);
    expect(parseTime("2026-12-03T10:00:00Z")).toBe(Date.UTC(2026, 11, 3, 10));
    expect(parseTime("yesterday")).toBeNull();
    expect(parseTime(null)).toBeNull();
  });

  test("age caption units", () => {
    expect(ageText(12_400)).toBe("12s");
    expect(ageText(4 * 60_000 + 5_000)).toBe("4m");
    expect(ageText(2 * 3_600_000)).toBe("2h");
    expect(ageText(3 * 86_400_000)).toBe("3d");
  });

  test("effective state order: explicit, no data, stale, live", () => {
    const el = document.createElement("span");
    expect(dataState(el)).toBe("live");
    expect(dataState(el, false)).toBe("unknown");
    el.setAttribute("updated-at", String(clock.now - 20_000));
    el.setAttribute("stale-after", "10");
    expect(dataState(el)).toBe("stale");
    el.setAttribute("state", "offline");
    expect(dataState(el, false)).toBe("offline");
    el.setAttribute("state", "live");
    expect(dataState(el)).toBe("stale");
    el.setAttribute("state", "bogus");
    expect(dataState(el)).toBe("stale");
  });
});

describe("state reflection", () => {
  test("live instruments reflect data-state=live and adopt no state CSS", () => {
    const el = mount(`<talos-gauge value="10"></talos-gauge>`);
    expect(el.getAttribute("data-state")).toBe("live");
    expect(el.shadowRoot!.adoptedStyleSheets.length).toBe(0);
  });

  test("loading sets aria-busy and clears it again", async () => {
    const el = mount(`<talos-stat value="5" state="loading" label="Disk"></talos-stat>`);
    expect(el.getAttribute("data-state")).toBe("loading");
    expect(el.getAttribute("aria-busy")).toBe("true");
    expect(el.getAttribute("aria-label")).toBe("Disk: 5, loading");
    el.setAttribute("state", "live");
    await settle();
    expect(el.hasAttribute("aria-busy")).toBe(false);
    expect(el.getAttribute("aria-label")).toBe("Disk: 5");
  });

  test("offline adopts the shared sheet that suppresses band colour", async () => {
    const el = mount(`<talos-meter value="95" crit="90" state="offline" label="Heap"></talos-meter>`);
    expect(el.getAttribute("data-state")).toBe("offline");
    expect(el.getAttribute("aria-label")).toContain(", offline");
    const css = [...el.shadowRoot!.adoptedStyleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join("\n");
    expect(css).toContain("--_critical");
    expect(STATE_CSS).toContain(':host([data-state="offline"])');
  });

  test("a missing value is unknown", () => {
    expect(mount(`<talos-range></talos-range>`).getAttribute("data-state")).toBe("unknown");
    expect(mount(`<talos-compass></talos-compass>`).getAttribute("data-state")).toBe("unknown");
    expect(mount(`<talos-dots total="4"></talos-dots>`).getAttribute("data-state")).toBe("unknown");
  });

  test("flow without a rate is unknown: no band, no travel, aria says no data", () => {
    const el = mount(`<talos-flow label="Uplink" warn="50"></talos-flow>`);
    expect(el.getAttribute("data-state")).toBe("unknown");
    expect(el.getAttribute("aria-label")).toBe("Uplink: no data");
    const idle = mount(`<talos-flow rate="0"></talos-flow>`);
    expect(idle.getAttribute("data-state")).toBe("live");
    expect(idle.getAttribute("aria-label")).toContain("idle");
  });
});

describe("stale transition (fake clock)", () => {
  test("a reading turns stale after stale-after and shows its age", () => {
    const el = mount(
      `<talos-stat value="42" label="Load" updated-at="${clock.now - 5_000}" stale-after="10"></talos-stat>`,
    );
    expect(el.getAttribute("data-state")).toBe("live");
    expect(age(el)).toBeNull();

    clock.advance(4_000);
    expect(el.getAttribute("data-state")).toBe("live");

    clock.advance(2_000); // 11 s old
    expect(el.getAttribute("data-state")).toBe("stale");
    expect(age(el)!.hidden).toBe(false);
    expect(age(el)!.textContent).toBe("11s");
    expect(el.getAttribute("aria-label")).toBe("Load: 42, stale");
    expect(el.shadowRoot!.querySelector(".num")!.textContent).toBe("42"); // last value kept

    clock.advance(60_000);
    expect(age(el)!.textContent).toBe("1m");
  });

  test("a fresh updated-at returns it to live and hides the age", async () => {
    const el = mount(`<talos-readout value="7" updated-at="${clock.now - 60_000}" stale-after="30"></talos-readout>`);
    expect(el.getAttribute("data-state")).toBe("stale");
    el.setAttribute("updated-at", String(clock.now));
    await settle();
    expect(el.getAttribute("data-state")).toBe("live");
    expect(age(el)!.hidden).toBe(true);
  });
});

describe("shared timer lifecycle", () => {
  test("no timer without stale-after", () => {
    mount(`<talos-gauge value="1" updated-at="${clock.now}"></talos-gauge>`);
    expect(stateTimerRunning()).toBe(false);
    expect(clock.intervals).toBe(0);
  });

  test("one timer for many elements, stopped when the last one leaves", () => {
    document.body.innerHTML = `
      <talos-stat value="1" updated-at="${clock.now}" stale-after="5"></talos-stat>
      <talos-meter value="1" updated-at="${clock.now}" stale-after="5"></talos-meter>
      <talos-led state="ok" updated-at="${clock.now}" stale-after="5"></talos-led>`;
    expect(stateTimerRunning()).toBe(true);
    expect(clock.intervals).toBe(1);

    const [a, b, c] = [...document.body.children] as HTMLElement[];
    a.remove();
    b.remove();
    expect(stateTimerRunning()).toBe(true);
    c.removeAttribute("stale-after");
    expect(stateTimerRunning()).toBe(false);
    expect(clock.intervals).toBe(0);
  });

  test("removing stale-after from the last element stops it", async () => {
    const el = mount(`<talos-gauge value="1" updated-at="${clock.now}" stale-after="5"></talos-gauge>`);
    expect(stateTimerRunning()).toBe(true);
    el.removeAttribute("stale-after");
    await settle();
    expect(stateTimerRunning()).toBe(false);
  });
});

test("readout without a value says no data", () => {
  document.body.innerHTML = `<talos-readout label="X"></talos-readout>`;
  expect(document.body.firstElementChild!.getAttribute("aria-label")).toBe("X: no data");
});
