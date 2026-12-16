import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-filter-toolbar>", async () => {
  const { define } = await import("./register");
  const { TalosFilterToolbar } = await import("./talos-filter-toolbar");
  define("talos-filter-toolbar", TalosFilterToolbar);
  type F = InstanceType<typeof TalosFilterToolbar>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const chip = (f: string, title: string, count: number, pressed = false) =>
    `<button class="talos-chip" data-filter="${f}"${pressed ? ' aria-pressed="true"' : ""}><span class="talos-chip__title">${title}</span><span class="talos-chip__meta">${count}</span></button>`;

  const tick = () => new Promise((r) => setTimeout(r, 0));
  const mount = async (attrs = `name="status"`, pressed: string[] = []) => {
    document.body.innerHTML = `<form><talos-filter-toolbar ${attrs}><div class="talos-toolbar">
      ${chip("failed", "Failed", 3, pressed.includes("failed"))}${chip("running", "Running", 12, pressed.includes("running"))}${chip("queued", "Queued", 0, pressed.includes("queued"))}
      <span data-summary></span><button data-clear>Clear all</button></div></talos-filter-toolbar></form>`;
    const el = document.querySelector("talos-filter-toolbar") as F;
    await tick();
    const chips = [...el.querySelectorAll<HTMLButtonElement>("[data-filter]")];
    const clear = el.querySelector<HTMLButtonElement>("[data-clear]")!;
    const summary = el.querySelector<HTMLElement>("[data-summary]")!;
    const live = () => el.querySelector("[data-talos-live]")!.textContent!.trim();
    const details: unknown[] = [];
    const events: string[] = [];
    for (const t of ["input", "change", "talos:change"])
      el.addEventListener(t, (e) => {
        events.push(t);
        if (t === "talos:change") details.push((e as CustomEvent).detail);
      });
    const entries = () => {
      const v = internals(el).formValue;
      return v instanceof FormData ? [...v.entries()].map(([k, x]) => `${k}=${x}`) : v;
    };
    return { el, chips, clear, summary, live, details, events, entries };
  };

  test("chips become toggle buttons; with none on the summary says so and clear is disabled", async () => {
    const { el, chips, clear, summary, entries } = await mount();
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "false", "false"]);
    expect(chips.every((c) => c.type === "button")).toBe(true);
    expect(clear.disabled).toBe(true);
    expect(summary.textContent).toBe("No filters");
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-label")).toBe("Filters");
    expect(entries()).toBe(null);
  });

  test("a press turns a filter on: aria-pressed, value, summary, announcement, form entries, talos:change", async () => {
    const { el, chips, clear, summary, live, details, events, entries } = await mount();
    chips[1].click();
    chips[0].click();
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "true", "false"]);
    expect(el.value).toBe("failed,running");
    expect(el.values).toEqual(["failed", "running"]);
    expect(summary.textContent).toBe("2 active: Failed, Running");
    expect(live()).toBe("2 active: Failed, Running");
    expect(clear.disabled).toBe(false);
    expect(entries()).toEqual(["status=failed", "status=running"]);
    expect(events).toEqual(["input", "change", "talos:change", "input", "change", "talos:change"]);
    expect(details.at(-1)).toEqual({ value: "failed,running", values: ["failed", "running"] });
    chips[0].click();
    expect(el.values).toEqual(["running"]);
  });

  test("clear all releases every filter, announces it and moves focus to the first filter", async () => {
    const { el, chips, clear, summary, live, details } = await mount(`name="status"`, ["running", "queued"]);
    expect(el.values).toEqual(["running", "queued"]);
    clear.focus();
    clear.click();
    expect(el.values).toEqual([]);
    expect(chips.every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(summary.textContent).toBe("No filters");
    expect(live()).toBe("No filters");
    expect(document.activeElement).toBe(chips[0]);
    expect(clear.disabled).toBe(true);
    expect(details).toEqual([{ value: "", values: [] }]);
  });

  test("the value attribute drives the chips; a form reset returns to the first state", async () => {
    const { el, chips } = await mount(`name="s" value="queued"`);
    expect(chips[2].getAttribute("aria-pressed")).toBe("true");
    chips[0].click();
    expect(el.values).toEqual(["failed", "queued"]);
    el.formResetCallback();
    expect(el.values).toEqual(["queued"]);
    expect(chips[0].getAttribute("aria-pressed")).toBe("false");
  });

  test("summary and empty-label templates, and the group label", async () => {
    const { el, chips, summary } = await mount(`summary="{filters} ({count})" empty-label="Alle" label="Filter runs"`);
    expect(summary.textContent).toBe("Alle");
    chips[2].click();
    expect(summary.textContent).toBe("Queued (1)");
    expect(el.getAttribute("aria-label")).toBe("Filter runs");
  });

  test("disabled: presses change nothing", async () => {
    const { el, chips, clear, events } = await mount(`disabled`, ["failed"]);
    chips[1].click();
    clear.click();
    expect(el.values).toEqual(["failed"]);
    expect(chips[1].getAttribute("aria-disabled")).toBe("true");
    expect(clear.disabled).toBe(true);
    expect(events).toEqual([]);
  });

  test("a chip added after connect is wired", async () => {
    const { el } = await mount();
    el.querySelector(".talos-toolbar")!.insertAdjacentHTML("afterbegin", chip("mine", "Mine", 4));
    await tick();
    const mine = el.querySelector<HTMLButtonElement>('[data-filter="mine"]')!;
    expect(mine.getAttribute("aria-pressed")).toBe("false");
    mine.click();
    expect(el.values).toEqual(["mine"]);
  });
});
