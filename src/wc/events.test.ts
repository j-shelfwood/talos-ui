import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import { TalosStat } from "./talos-stat";
import { installFrames, settle } from "../../test/dom/frames";

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}
type Valued = HTMLElement & { value: number | string | null };

const SCALARS = [
  "talos-stat", "talos-gauge", "talos-meter", "talos-range", "talos-odometer",
  "talos-delta", "talos-dots", "talos-trend", "talos-led", "talos-readout",
];

describe("value property", () => {
  test.each(SCALARS)("%s mirrors the attribute", async (tag) => {
    const el = mount(`<${tag} value="3"></${tag}>`) as Valued;
    expect(Number(el.value)).toBe(3);
    el.value = 7;
    expect(el.getAttribute("value")).toBe("7");
    el.value = null;
    expect(el.hasAttribute("value")).toBe(false);
    expect(el.value).toBeNull();
    await settle();
  });

  test("NaN clears the value (no data), it is never written as text", () => {
    const el = mount(`<talos-gauge value="3"></talos-gauge>`) as Valued;
    el.value = NaN;
    expect(el.hasAttribute("value")).toBe(false);
  });

  test("a value set before the element is defined is upgraded", () => {
    const el = document.createElement("talos-stat-upgrade") as Valued;
    el.value = 42;
    document.body.append(el);
    customElements.define("talos-stat-upgrade", class extends TalosStat {});
    expect(el.getAttribute("value")).toBe("42");
    expect(el.shadowRoot!.querySelector(".num")!.textContent).toBe("42");
  });

  test("set() and update() stay as aliases", () => {
    const stat = mount(`<talos-stat></talos-stat>`) as Valued & { set(v: number): void };
    stat.set(5);
    expect(stat.value).toBe(5);
    const delta = mount(`<talos-delta value="1"></talos-delta>`) as Valued & { update(v: number): void };
    delta.update(4);
    expect(delta.value).toBe(4);
    const odo = mount(`<talos-odometer></talos-odometer>`) as Valued & { set(v: number): void };
    odo.set(9);
    expect(odo.value).toBe(9);
  });
});

describe("talos:band", () => {
  // [tag, initial attributes (nominal), how to move it into warning]
  const cases: Array<[string, string, (el: HTMLElement) => void]> = [
    ["talos-stat", `value="10" warn="50"`, (el) => el.setAttribute("value", "60")],
    ["talos-gauge", `value="10" warn="50"`, (el) => el.setAttribute("value", "60")],
    ["talos-meter", `value="10" warn="50"`, (el) => el.setAttribute("value", "60")],
    ["talos-readout", `value="10" warn="50"`, (el) => el.setAttribute("value", "60")],
    ["talos-range", `value="50" low="40" high="60"`, (el) => el.setAttribute("value", "70")],
    ["talos-compass", `heading="10" target="10" warn="5"`, (el) => el.setAttribute("heading", "20")],
    ["talos-led", `value="10" warn="50"`, (el) => el.setAttribute("value", "60")],
    ["talos-dots", `value="1" warn="3" total="8"`, (el) => el.setAttribute("value", "4")],
    ["talos-flow", `rate="10" warn="50"`, (el) => el.setAttribute("rate", "60")],
    ["talos-percentile", `p99="10" warn="50"`, (el) => el.setAttribute("p99", "60")],
    ["talos-trend", `data="1 2 10" warn="50"`, (el) => (el as unknown as { push(v: number): void }).push(60)],
    ["talos-spark", `data="1 2 10" warn="50"`, (el) => (el as unknown as { push(v: number): void }).push(60)],
  ];

  test.each(cases)("%s fires once on a band change, not on first render", async (tag, attrs, change) => {
    const seen: CustomEvent[] = [];
    const listener = (e: Event) => seen.push(e as CustomEvent);
    document.addEventListener("talos:band", listener);
    try {
      const el = mount(`<${tag} ${attrs}></${tag}>`);
      frames.flush(1);
      await settle();
      expect(seen).toHaveLength(0);
      change(el);
      await settle();
      frames.flush(1);
      expect(seen).toHaveLength(1);
      expect(seen[0].detail.from).toBe("nominal");
      expect(seen[0].detail.to).toBe("warning");
      expect(Number.isFinite(seen[0].detail.value)).toBe(true);
      expect(seen[0].bubbles).toBe(true);
      expect(seen[0].composed).toBe(true);
      expect(seen[0].target).toBe(el);
    } finally {
      document.removeEventListener("talos:band", listener);
    }
  });

  test("orbital fires on a core band change", () => {
    const seen: CustomEvent[] = [];
    const el = mount(`<talos-orbital></talos-orbital>`) as HTMLElement & { nodes: object[] };
    el.addEventListener("talos:band", (e) => seen.push(e as CustomEvent));
    el.nodes = [{ id: "a", value: 10 }];
    el.nodes = [{ id: "a", value: 95 }];
    expect(seen).toHaveLength(1);
    expect(seen[0].detail).toEqual({ from: "nominal", to: "critical", value: 95 });
  });

  test("no event when the band holds, and none for a no-data gap", async () => {
    const seen: Event[] = [];
    const el = mount(`<talos-gauge value="60" warn="50"></talos-gauge>`);
    el.addEventListener("talos:band", (e) => seen.push(e));
    el.setAttribute("value", "70");
    await settle();
    el.removeAttribute("value");
    await settle();
    el.setAttribute("value", "80");
    await settle();
    expect(seen).toHaveLength(0);
    el.setAttribute("value", "10");
    await settle();
    expect(seen).toHaveLength(1);
  });
});
