import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-wheel-picker>", async () => {
  const { define } = await import("./register");
  const { TalosWheelPicker } = await import("./talos-wheel-picker");
  define("talos-wheel-picker", TalosWheelPicker);
  type W = InstanceType<typeof TalosWheelPicker>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `options="s:Seconds,m:Minutes,h:Hours,d:Days" value="m"`) => {
    document.body.innerHTML = `<talos-wheel-picker name="u" label="Unit" ${attrs}></talos-wheel-picker>`;
    const el = document.querySelector("talos-wheel-picker") as W;
    const root = el.shadowRoot!;
    const wheel = root.querySelector<HTMLElement>('[part="wheel"]')!;
    const items = () => [...root.querySelectorAll<HTMLElement>('[part="item"]')];
    const key = (k: string) => wheel.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, wheel, items, key, changes };
  };

  test("a labelled listbox; the value's option is selected and active", () => {
    const { wheel, items } = mount();
    expect(wheel.getAttribute("role")).toBe("listbox");
    expect(wheel.getAttribute("aria-label")).toBe("Unit");
    expect(items().map((i) => i.textContent)).toEqual(["Seconds", "Minutes", "Hours", "Days"]);
    expect(items().map((i) => i.getAttribute("aria-selected"))).toEqual(["false", "true", "false", "false"]);
    expect(wheel.getAttribute("aria-activedescendant")).toBe(items()[1].id);
  });

  test("keys roll the selection; typeahead jumps by first letter", () => {
    const { el, key, changes } = mount();
    key("ArrowDown");
    expect(el.value).toBe("h");
    key("End");
    key("ArrowDown");
    expect(el.value).toBe("d");
    key("s");
    expect(el.value).toBe("s");
    key("ArrowUp");
    expect(changes).toEqual(["h", "d", "s"]);
    expect(internals(el).formValue).toBe("s");
  });

  test("a click on a row selects it", () => {
    const { el, items } = mount();
    items()[3].click();
    expect(el.value).toBe("d");
  });

  test("scrolling settles on the centred row", async () => {
    const { el, wheel, changes } = mount();
    wheel.scrollTop = 32 * 2;
    wheel.dispatchEvent(new Event("scroll"));
    await new Promise((r) => setTimeout(r, 160));
    expect(el.value).toBe("h");
    expect(changes).toEqual(["h"]);
  });

  test("numeric rows from min/max/step, formatted, with an off-grid value snapped", () => {
    const { el, items } = mount(`min="0" max="50" step="10" value="23" unit="kg"`);
    expect(items().map((i) => i.textContent)).toEqual(["0 kg", "10 kg", "20 kg", "30 kg", "40 kg", "50 kg"]);
    expect(el.value).toBe("20");
  });

  test("numeric rows are capped", () => {
    const { items } = mount(`min="0" max="1000000"`);
    expect(items()).toHaveLength(1000);
  });

  test("no value selects the first row; disabled ignores keys", () => {
    const { el, key, wheel } = mount(`options="a,b,c"`);
    expect(el.value).toBe("a");
    el.disabled = true;
    key("ArrowDown");
    expect(el.value).toBe("a");
    expect(wheel.tabIndex).toBe(-1);
  });
});
