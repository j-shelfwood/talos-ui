import { describe, expect, spyOn, test } from "bun:test";
import { define } from "./register";
import { TalosTrend } from "./talos-trend";

define("talos-trend", TalosTrend);

function mount(html: string): TalosTrend {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosTrend;
}
const samples = (el: TalosTrend) =>
  el.shadowRoot!.querySelector(".line")!.getAttribute("points")!.trim().split(/\s+/).length;

describe("talos-trend window size", () => {
  test("`cap` limits the window", () => {
    const el = mount(`<talos-trend cap="3" data="1 2 3 4 5"></talos-trend>`);
    expect(samples(el)).toBe(3);
    el.push(6);
    expect(samples(el)).toBe(3);
  });

  test("`points` still works as a deprecated alias and warns once", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const el = mount(`<talos-trend points="4" data="1 2 3 4 5 6"></talos-trend>`);
    expect(samples(el)).toBe(4);
    mount(`<talos-trend points="4" data="1 2 3 4 5 6"></talos-trend>`);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  test("`cap` wins over `points`", () => {
    const el = mount(`<talos-trend cap="2" points="5" data="1 2 3 4 5 6"></talos-trend>`);
    expect(samples(el)).toBe(2);
  });
});

describe("talos-trend data hygiene", () => {
  test("push(NaN) and non-finite values leave the buffer unchanged", () => {
    const el = mount(`<talos-trend data="1 2 3"></talos-trend>`);
    const before = el.shadowRoot!.querySelector(".line")!.getAttribute("points");
    el.push(NaN);
    el.push(Infinity);
    expect(el.shadowRoot!.querySelector(".line")!.getAttribute("points")).toBe(before);
    expect(el.shadowRoot!.querySelector(".readout")!.textContent).toBe("3");
  });

  test("the end dot is hidden when data is empty and shown again on a sample", async () => {
    const el = mount(`<talos-trend data="1 2 3"></talos-trend>`);
    const dot = el.shadowRoot!.querySelector<SVGCircleElement>(".dot")!;
    expect(dot.style.display).toBe("");
    el.removeAttribute("data");
    await new Promise((r) => setTimeout(r, 0));
    expect(el.shadowRoot!.querySelector(".line")!.getAttribute("points")).toBe("");
    expect(dot.style.display).toBe("none");
    el.push(4);
    expect(dot.style.display).toBe("");
  });

  test("a trend mounted without data shows no dot", () => {
    const el = mount(`<talos-trend></talos-trend>`);
    expect(el.shadowRoot!.querySelector<SVGCircleElement>(".dot")!.style.display).toBe("none");
  });
});

describe("talos-trend cap clamp", () => {
  test("cap is clamped to MAX_CAP (4096)", () => {
    const data = Array.from({ length: 5000 }, (_, i) => i % 50).join(" ");
    const el = mount(`<talos-trend cap="100000" data="${data}"></talos-trend>`);
    expect(samples(el)).toBe(4096);
  });
});

describe("talos-trend aria-label", () => {
  test("names the band of the current value, like the other instruments", () => {
    const el = mount(`<talos-trend warn="50" crit="90" data="10 60" label="Load"></talos-trend>`);
    expect(el.getAttribute("aria-label")).toBe("Load: 60, warning, trend rising");
    el.push(95);
    expect(el.getAttribute("aria-label")).toBe("Load: 95, critical, trend rising");
  });
});

describe("talos-trend empty cap", () => {
  test("an empty cap reads the default window of 48", () => {
    const data = Array.from({ length: 60 }, (_, i) => i).join(" ");
    expect(samples(mount(`<talos-trend cap="" data="${data}"></talos-trend>`))).toBe(48);
  });
});
