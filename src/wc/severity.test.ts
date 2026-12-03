import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import "./index";
import { severityOf } from "./bands";

let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
  document.body.innerHTML = "";
  warn = spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  document.body.innerHTML = "";
  warn.mockRestore();
});

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

describe("severityOf", () => {
  test.each([
    ["nominal", "nominal"], ["ok", "nominal"], ["OK ", "nominal"],
    ["warning", "warning"], ["warn", "warning"],
    ["critical", "critical"], ["crit", "critical"],
    ["idle", "idle"], ["bogus", "idle"], ["", "idle"], [null, "idle"],
    [0, "nominal"], [1, "warning"], [2, "critical"], [7, "critical"], [-1, "nominal"], [NaN, "idle"],
    ["0", "nominal"], ["1", "warning"], ["2", "critical"],
  ] as const)("%p → %p", (raw, want) => {
    expect(severityOf(raw)).toBe(want);
  });
});

describe("every state-word input uses it", () => {
  test("led: short, long and unknown words", () => {
    expect(mount(`<talos-led state="crit"></talos-led>`).style.getPropertyValue("--_c")).toBe("var(--_critical)");
    expect(mount(`<talos-led state="warning"></talos-led>`).style.getPropertyValue("--_c")).toBe("var(--_warning)");
    expect(mount(`<talos-led state="bogus"></talos-led>`).style.getPropertyValue("--_c")).toBe("var(--_idle)");
  });

  test("led: a data-state word drives data-state, reads idle and does not warn", () => {
    const el = mount(`<talos-led state="offline"></talos-led>`);
    expect(el.getAttribute("data-state")).toBe("offline");
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_idle)");
    expect(warn).not.toHaveBeenCalled();
  });

  test("status channels take both forms; unknown is idle (no data)", () => {
    const word = (el: Element) => el.shadowRoot!.querySelector(".word")!.textContent;
    expect(word(mount(`<talos-status channels="ok,warning"></talos-status>`))).toBe("DEGRADED");
    expect(word(mount(`<talos-status channels="nominal,crit"></talos-status>`))).not.toBe("NOMINAL");
    expect(word(mount(`<talos-status channels="bogus"></talos-status>`))).toBe("NO DATA");
  });

  test("ticker: an unknown level reads idle, not nominal", () => {
    const el = mount(`<talos-ticker></talos-ticker>`) as HTMLElement & { push(e: object): void };
    el.push({ msg: "a", level: "bogus" });
    el.push({ msg: "b", level: "crit" });
    el.push({ msg: "c" });
    const rows = [...el.shadowRoot!.querySelectorAll(".row")] as HTMLElement[];
    expect(rows.map((r) => r.style.getPropertyValue("--_c"))).toEqual([
      "var(--_nominal)",
      "var(--_critical)",
      "var(--talos-muted-foreground, hsl(0 0% 60%))",
    ]);
    expect(rows[1].querySelector(".msg")!.textContent).toBe("CRITICAL: b");
    expect(rows[2].querySelector(".msg")!.textContent).toBe("a");
  });

  test("plane: numeric band 0-2 and the words", () => {
    const el = mount(`<talos-plane slots="4"></talos-plane>`) as HTMLElement & { sats: object[] };
    el.sats = [{ band: 2 }, { band: "warn" }, { band: "critical" }, { band: "bogus" }];
    const labels = [...el.shadowRoot!.querySelectorAll("[role=option]")].map((o) => o.getAttribute("aria-label"));
    expect(labels).toEqual([
      "Satellite 1 of 4: critical",
      "Satellite 2 of 4: warning",
      "Satellite 3 of 4: critical",
      "Satellite 4 of 4: idle",
    ]);
  });

  test("spacecraft: part band words", () => {
    const el = mount(`<talos-spacecraft></talos-spacecraft>`) as HTMLElement & { parts: object };
    el.parts = { gpu: { band: "crit", value: 91 }, bus: { band: 1 } };
    const gpu = el.shadowRoot!.querySelector("#part-gpu")!;
    expect(gpu.getAttribute("aria-label")).toContain("critical");
    expect((gpu as HTMLElement).style.getPropertyValue("--_band")).toBe("var(--_critical)");
    expect(el.shadowRoot!.querySelector("#part-bus")!.getAttribute("aria-label")).toContain("warning");
  });
});
