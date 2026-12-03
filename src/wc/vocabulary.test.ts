import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import "./index";
import { installFrames, settle } from "../../test/dom/frames";
import { resetRenamedWarnings } from "./attrs";

let frames: ReturnType<typeof installFrames>;
let warn: ReturnType<typeof spyOn>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
  warn = spyOn(console, "warn").mockImplementation(() => {});
  resetRenamedWarnings();
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
  warn.mockRestore();
});

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}
const part = (el: Element, name: string) => el.shadowRoot!.querySelector(`[part~="${name}"]`) as HTMLElement | null;
const warnings = (needle: string) => warn.mock.calls.filter((c: unknown[]) => String(c[0]).includes(needle)).length;

describe("label renders into part=caption", () => {
  test.each([
    "talos-gauge", "talos-meter", "talos-range", "talos-readout", "talos-odometer", "talos-compass",
    "talos-trend", "talos-percentile", "talos-ticker", "talos-stat", "talos-status",
  ])("%s shows it", (tag) => {
    const el = mount(`<${tag} label="Load" value="1" heading="1"></${tag}>`);
    expect(part(el, "caption")!.textContent).toBe("Load");
  });

  test("stat and status keep part=label on the same node during 0.13", () => {
    for (const tag of ["talos-stat", "talos-status"]) {
      const el = mount(`<${tag} label="Disk"></${tag}>`);
      expect(part(el, "caption")).toBe(part(el, "label"));
    }
  });

  test.each(["talos-led", "talos-delta", "talos-dots", "talos-spark", "talos-flow", "talos-histogram", "talos-spacecraft"])(
    "%s carries it hidden (announced via aria-label)",
    async (tag) => {
      const el = mount(`<${tag} label="Link" value="1"></${tag}>`);
      frames.flush(1);
      await settle();
      const cap = part(el, "caption")!;
      expect(cap.textContent).toBe("Link");
      expect(cap.hidden).toBe(true);
      expect(el.getAttribute("aria-label") ?? el.shadowRoot!.querySelector("[aria-label]")!.getAttribute("aria-label")).toContain("Link");
    },
  );
});

describe("renamed attributes: the old name works and warns once per class", () => {
  test("orbital core-label → label", () => {
    const a = mount(`<talos-orbital core-label="HUB"></talos-orbital>`);
    expect(part(a, "caption")!.textContent).toBe("HUB");
    mount(`<talos-orbital core-label="HUB2"></talos-orbital>`);
    expect(warnings("`core-label` is deprecated")).toBe(1);
    const b = mount(`<talos-orbital label="CORE-A" core-label="X"></talos-orbital>`);
    expect(part(b, "caption")!.textContent).toBe("CORE-A");
  });

  test("plane plane-label → label", () => {
    const el = mount(`<talos-plane plane-label="P1"></talos-plane>`);
    expect(part(el, "caption")!.textContent).toContain("P1");
    mount(`<talos-plane plane-label="P2"></talos-plane>`);
    expect(warnings("`plane-label` is deprecated")).toBe(1);
    expect(part(mount(`<talos-plane label="P3"></talos-plane>`), "caption")!.textContent).toContain("P3");
  });

  test("spark points → data", () => {
    const el = mount(`<talos-spark points="1 2 3"></talos-spark>`);
    frames.flush(1);
    expect(el.getAttribute("aria-label")).toContain("3 points");
    el.setAttribute("points", "1 2 3 4");
    frames.flush(1);
    expect(el.getAttribute("aria-label")).toContain("4 points");
    expect(warnings("`points` is deprecated; use `data`")).toBe(1);
  });

  test("panel animation-duration → duration", async () => {
    mount(`<talos-panel animate animation-duration="1000"></talos-panel>`);
    await settle();
    frames.flush(3);
    expect(frames.pending).toBe(1); // still drawing at ~48 ms of 1000
    expect(warnings("`animation-duration` is deprecated")).toBe(1);
    const short = mount(`<talos-panel animate duration="20"></talos-panel>`);
    await settle();
    frames.flush(4);
    expect(frames.pending).toBe(0);
    expect(short.isConnected).toBe(true);
  });
});

describe("invert", () => {
  test("range: the window becomes a keep-out zone", () => {
    const el = mount(`<talos-range value="50" low="40" high="60" invert></talos-range>`);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_warning)");
    expect(el.getAttribute("aria-label")).toContain("in band");
    const out = mount(`<talos-range value="20" low="40" high="60" invert></talos-range>`);
    expect(out.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
  });

  test("orbital: low values trip the band", () => {
    const el = mount(`<talos-orbital warn="30" crit="10" invert></talos-orbital>`) as HTMLElement & {
      nodes: unknown[];
    };
    el.nodes = [{ id: "a", value: 5 }, { id: "b", value: 50 }];
    expect(el.shadowRoot!.querySelector('[part~="core"]')!.getAttribute("data-band")).toBe("critical");
  });

  test("compass: the band trips as the off-target error falls", () => {
    const el = mount(`<talos-compass heading="10" target="12" warn="5" invert></talos-compass>`);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_warning)");
  });
});

describe("static: per-element motion off", () => {
  test("gauge snaps with no frame", async () => {
    const el = mount(`<talos-gauge value="0" static></talos-gauge>`);
    el.setAttribute("value", "80");
    await settle();
    expect(frames.pending).toBe(0);
  });

  test("stat snaps, readout skips the scramble", async () => {
    const stat = mount(`<talos-stat value="1" static></talos-stat>`);
    stat.setAttribute("value", "90");
    expect(frames.pending).toBe(0);
    expect(part(stat, "num")!.textContent).toBe("90");
    const ro = mount(`<talos-readout value="A" static></talos-readout>`);
    await new Promise((r) => setTimeout(r, 500));
    ro.setAttribute("value", "BBBB");
    await settle();
    expect(frames.pending).toBe(0);
    expect(part(ro, "readout")!.textContent).toBe("BBBB");
  });

  test("orbital holds still", () => {
    const el = mount(`<talos-orbital static></talos-orbital>`) as HTMLElement & { nodes: unknown[] };
    el.nodes = [{ id: "a", value: 5, rate: 50 }];
    frames.flush(2);
    expect(frames.pending).toBe(0);
  });

  test("toggling static on stops a running tween", async () => {
    const el = mount(`<talos-meter value="0"></talos-meter>`);
    el.setAttribute("value", "90");
    await settle();
    expect(frames.pending).toBe(1);
    el.setAttribute("static", "");
    el.setAttribute("value", "91");
    await settle();
    frames.flush(1);
    expect(frames.pending).toBe(0);
  });
});

describe("duration", () => {
  test("gauge duration=0 settles in one frame; a long duration does not", async () => {
    const fast = mount(`<talos-gauge value="0" duration="0"></talos-gauge>`);
    fast.setAttribute("value", "80");
    await settle();
    frames.flush(1);
    expect(frames.pending).toBe(0);
    const slow = mount(`<talos-gauge value="0" duration="2000"></talos-gauge>`);
    slow.setAttribute("value", "80");
    await settle();
    frames.flush(10);
    expect(frames.pending).toBe(1);
  });

  test("percentile and ticker take it as their transition length", () => {
    const p = mount(`<talos-percentile p50="10" duration="90"></talos-percentile>`);
    expect(p.style.getPropertyValue("--_dur")).toBe("90ms");
    const t = mount(`<talos-ticker duration="0"></talos-ticker>`);
    expect(t.style.getPropertyValue("--_dur")).toBe("0ms");
  });
});
