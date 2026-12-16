import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { MAX_RINGS, TalosRings } from "./talos-rings";
import { sectorPath } from "./chart";

beforeAll(() => define("talos-rings", TalosRings));
afterEach(() => {
  document.body.innerHTML = "";
});

function make(attrs: Record<string, string> = {}, items?: unknown[]): TalosRings {
  const el = new TalosRings();
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  if (items) el.items = items;
  return el;
}
const arcs = (el: TalosRings) => [...el.shadowRoot!.querySelectorAll<SVGPathElement>("path.arc")];
const key = (el: TalosRings) => [...el.shadowRoot!.querySelectorAll("[part~='key'] li")].map((li) => li.textContent);

describe("<talos-rings> radial chart", () => {
  test("each ring's arc is value / max of a turn, outermost first", () => {
    const el = make({ locale: "en" }, [{ label: "cpu", value: 25 }, { label: "mem", value: 50 }]);
    const [cpu, mem] = arcs(el);
    expect(cpu.getAttribute("d")).toBe(sectorPath(50, 50, 38, 48, 0, 0.25));
    expect(mem.getAttribute("d")).toBe(sectorPath(50, 50, 26.5, 36.5, 0, 0.5));
    expect(key(el)).toEqual(["cpu25 (25%)", "mem50 (50%)"]);
  });

  test("rings are told apart by fill pattern as well as position", () => {
    const el = make({}, [{ label: "a", value: 1 }, { label: "b", value: 2 }, { label: "c", value: 3 }]);
    expect(new Set(arcs(el).map((a) => a.getAttribute("fill"))).size).toBe(3);
  });

  test("rings are clamped to MAX_RINGS", () => {
    const el = make({}, Array.from({ length: 40 }, (_, i) => ({ label: `r${i}`, value: i })));
    expect(arcs(el).length).toBe(MAX_RINGS);
  });
});

describe("<talos-rings> goal rings", () => {
  test("a goal sets the full turn per ring; past the goal the ring closes and the key states the true percent", () => {
    const el = make({ locale: "en" }, [
      { label: "move", value: 300, goal: 600 },
      { label: "steps", value: 12000, goal: 10000 },
    ]);
    const [move, steps] = arcs(el);
    expect(move.getAttribute("d")).toBe(sectorPath(50, 50, 38, 48, 0, 0.5));
    expect(steps.getAttribute("d")).toBe(sectorPath(50, 50, 26.5, 36.5, 0, 1));
    expect(steps.hasAttribute("data-over")).toBe(true);
    expect(key(el)).toEqual(["move300 of 600 (50%)", "steps12,000 of 10,000 (120%)"]);
    expect(el.getAttribute("aria-label")).toBe("2 rings: move 300 of 600 (50%), steps 12,000 of 10,000 (120%)");
  });

  test("a missing value draws an empty arc and reads —, not 0%", () => {
    const el = make({}, [{ label: "sleep", goal: 8 }]);
    expect(arcs(el)[0].getAttribute("d")).toBe("");
    expect(key(el)).toEqual(["sleep—"]);
    expect(el.getAttribute("data-state")).toBe("unknown");
  });
});

describe("<talos-rings> bands", () => {
  test("a banded ring takes the band colour and its key row leads with the glyph", () => {
    const el = make({ warn: "40", crit: "90", locale: "en" }, [{ label: "a", value: 95 }, { label: "b", value: 50 }, { label: "c", value: 10 }]);
    expect(arcs(el).map((a) => a.getAttribute("data-band"))).toEqual(["critical", "warning", "nominal"]);
    expect(arcs(el)[0].getAttribute("fill")).toBe("var(--_critical)");
    expect(key(el)[0]).toBe("■ a95 (95%)");
    expect(key(el)[1]).toBe("▲ b50 (50%)");
  });

  test("arcs are reused across renders so they can tween", () => {
    const el = make({}, [{ label: "a", value: 10 }]);
    const first = arcs(el)[0];
    el.items = [{ label: "a", value: 60 }];
    expect(arcs(el)[0]).toBe(first);
  });
});
