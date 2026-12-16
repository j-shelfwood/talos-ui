import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-expanding-picker>", async () => {
  const { define } = await import("./register");
  const { TalosExpandingPicker } = await import("./talos-expanding-picker");
  define("talos-expanding-picker", TalosExpandingPicker);
  type X = InstanceType<typeof TalosExpandingPicker>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  // Children parse after connect (as in a browser): the observer builds the rows.
  const mount = async (attrs = `value="pro"`) => {
    document.body.innerHTML = `<talos-expanding-picker name="plan" label="Plan" ${attrs}>
      <div value="basic" label="Basic">1 seat</div>
      <div value="pro" label="Pro">10 seats</div>
      <div value="team">Unlimited</div>
    </talos-expanding-picker>`;
    const el = document.querySelector("talos-expanding-picker") as X;
    await new Promise((r) => setTimeout(r, 0));
    const root = el.shadowRoot!;
    const headers = () => [...root.querySelectorAll<HTMLButtonElement>('[part="header"]')];
    const panels = () => [...root.querySelectorAll<HTMLElement>('[part="panel"]')];
    const chooseBtn = (i: number) => root.querySelectorAll<HTMLButtonElement>('[part="choose"]')[i];
    const key = (k: string) => {
      const t = (root.activeElement as HTMLElement) ?? headers()[0];
      t.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    };
    const changes: string[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail.value));
    return { el, root, headers, panels, chooseBtn, key, changes };
  };

  test("one header per child option, all closed; the chosen one is marked and named", async () => {
    const { el, headers, panels, root } = await mount();
    expect(headers().map((h) => h.querySelector(".title")!.textContent)).toEqual(["Basic", "Pro", "team"]);
    expect(headers().map((h) => h.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
    expect(headers()[1].textContent).toContain("◆");
    expect(headers()[1].textContent).toContain(", chosen");
    expect(panels()[0].getAttribute("role")).toBe("region");
    expect(panels()[0].getAttribute("aria-labelledby")).toBe(headers()[0].id);
    expect([...el.children].map((c) => c.getAttribute("slot"))).toEqual(["option-0", "option-1", "option-2"]);
    expect(root.querySelector('[part="group"]')!.getAttribute("aria-label")).toBe("Plan");
  });

  test("opening previews without choosing; one panel open at a time", async () => {
    const { el, headers, panels } = await mount();
    const opened: string[] = [];
    el.addEventListener("talos:open", (e) => opened.push((e as CustomEvent).detail.value));
    headers()[0].click();
    expect(el.open).toBe("basic");
    expect(panels()[0].hasAttribute("data-open")).toBe(true);
    expect(panels()[1].inert).toBe(true);
    headers()[2].click();
    expect(panels().map((p) => p.hasAttribute("data-open"))).toEqual([false, false, true]);
    expect(el.value).toBe("pro");
    expect(opened).toEqual(["basic", "team"]);
    headers()[2].click();
    expect(el.open).toBe("");
  });

  test("the choose button sets the value and announces it", async () => {
    const { el, headers, chooseBtn, changes } = await mount();
    headers()[0].click();
    expect(chooseBtn(0).getAttribute("aria-label")).toBe("Choose Basic");
    chooseBtn(0).click();
    expect(el.value).toBe("basic");
    expect(chooseBtn(0).getAttribute("aria-pressed")).toBe("true");
    expect(chooseBtn(1).getAttribute("aria-pressed")).toBe("false");
    expect(changes).toEqual(["basic"]);
    expect(internals(el).formValue).toBe("basic");
  });

  test("accordion keys move between headers; Enter opens", async () => {
    const { el, headers, key, root } = await mount();
    headers()[0].focus();
    key("ArrowDown");
    expect(root.activeElement).toBe(headers()[1]);
    key("End");
    expect(root.activeElement).toBe(headers()[2]);
    key("ArrowDown");
    expect(root.activeElement).toBe(headers()[0]);
    key("Enter");
    expect(el.open).toBe("basic");
  });

  test("a new child option appears; required and disabled", async () => {
    const { el, headers, chooseBtn } = await mount(`required`);
    expect(internals(el).flags.valueMissing).toBe(true);
    const extra = document.createElement("div");
    extra.setAttribute("value", "ent");
    el.append(extra);
    await new Promise((r) => setTimeout(r, 0));
    expect(headers()).toHaveLength(4);
    el.disabled = true;
    chooseBtn(3).click();
    expect(el.value).toBe("");
  });
});
