import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { todayIso } from "./date";

// happy-dom ships no ElementInternals: a recording stub, as in form.test.ts.
type Fake = { formValue: unknown; flags: ValidityStateFlags; message: string };
const internals = new WeakMap<HTMLElement, Fake>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = proto.attachInternals;
beforeAll(() => {
  proto.attachInternals = function (this: HTMLElement) {
    const fake = {
      formValue: undefined as unknown,
      flags: {} as ValidityStateFlags,
      message: "",
      setFormValue(v: unknown) { fake.formValue = v; },
      setValidity(flags: ValidityStateFlags, message = "") { fake.flags = flags; fake.message = message; },
    };
    internals.set(this, fake);
    return fake;
  };
});
afterAll(() => {
  if (saved === undefined) delete proto.attachInternals;
  else proto.attachInternals = saved;
});

describe("<talos-calendar>", async () => {
  const { define } = await import("./register");
  const { TalosCalendar } = await import("./talos-calendar");
  define("talos-calendar", TalosCalendar);
  type Cal = InstanceType<typeof TalosCalendar>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="2026-12-14" locale="en-GB"`) => {
    document.body.innerHTML = `<form><talos-calendar name="d" ${attrs}></talos-calendar></form>`;
    const el = document.querySelector("talos-calendar") as Cal;
    const root = el.shadowRoot!;
    const cell = (iso: string) => root.querySelector<HTMLElement>(`td[data-date="${iso}"]`);
    const focused = () => (root.activeElement as HTMLElement | null)?.dataset.date;
    const key = (k: string, shiftKey = false) => {
      const target = (root.activeElement as HTMLElement) ?? cell(el.activeDate)!;
      target.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, composed: true, cancelable: true }));
    };
    const caption = () => root.querySelector('[part="caption"]')!.textContent;
    const fake = () => internals.get(el)!;
    return { el, root, cell, focused, key, caption, fake };
  };

  test("builds the month of the value, the value selected and in the tab order", () => {
    const { root, cell, caption } = mount();
    expect(caption()).toBe("December 2026");
    expect(root.querySelectorAll("td[data-date]").length).toBe(31);
    expect(cell("2026-12-14")!.getAttribute("aria-selected")).toBe("true");
    expect(cell("2026-12-15")!.getAttribute("aria-selected")).toBe("false");
    expect([...root.querySelectorAll<HTMLElement>("td[data-date]")].filter((c) => c.tabIndex === 0).map((c) => c.dataset.date)).toEqual(["2026-12-14"]);
    expect(root.querySelector('[part="caption"]')!.getAttribute("aria-live")).toBe("polite");
    expect(root.querySelector("table")!.getAttribute("role")).toBe("grid");
    expect(cell("2026-12-14")!.getAttribute("role")).toBe("gridcell");
  });

  test("marks today with aria-current=date", () => {
    const { cell } = mount(`locale="en-GB"`);
    const today = todayIso();
    expect(cell(today)!.getAttribute("aria-current")).toBe("date");
    expect(document.querySelector("talos-calendar")!.shadowRoot!.querySelectorAll("[aria-current]").length).toBe(1);
  });

  // [start, key, shift, expected active]
  const KEYS: [string, string, boolean, string][] = [
    ["2026-12-14", "ArrowRight", false, "2026-12-15"],
    ["2026-12-14", "ArrowLeft", false, "2026-12-13"],
    ["2026-12-14", "ArrowDown", false, "2026-12-21"],
    ["2026-12-14", "ArrowUp", false, "2026-12-07"],
    ["2026-12-14", "PageDown", false, "2027-01-14"],
    ["2026-12-14", "PageUp", false, "2026-11-14"],
    ["2026-12-14", "PageDown", true, "2027-12-14"],
    ["2026-12-14", "PageUp", true, "2025-12-14"],
    // en-GB weeks start on Monday: 14 Dec 2026 is a Monday, 17th a Thursday.
    ["2026-12-17", "Home", false, "2026-12-14"],
    ["2026-12-17", "End", false, "2026-12-20"],
    ["2026-12-14", "Home", false, "2026-12-14"],
    ["2026-12-20", "End", false, "2026-12-20"],
    // month and year boundaries
    ["2026-12-31", "ArrowRight", false, "2027-01-01"],
    ["2027-01-01", "ArrowLeft", false, "2026-12-31"],
    ["2026-12-28", "ArrowDown", false, "2027-01-04"],
    ["2026-01-03", "ArrowUp", false, "2025-12-27"],
    // a day the target month lacks lands on its last day; leap years
    ["2026-01-31", "PageDown", false, "2026-02-28"],
    ["2024-01-31", "PageDown", false, "2024-02-29"],
    ["2026-03-31", "PageUp", false, "2026-02-28"],
    ["2024-02-29", "PageDown", true, "2025-02-28"],
    ["2024-02-29", "PageUp", true, "2023-02-28"],
    ["2024-02-28", "ArrowRight", false, "2024-02-29"],
    ["2023-02-28", "ArrowRight", false, "2023-03-01"],
  ];
  test.each(KEYS)("from %s, %s (shift %p) → %s", (start, k, shift, want) => {
    const { el, key, focused, caption } = mount(`value="${start}" locale="en-GB"`);
    el.focus();
    expect(focused()).toBe(start);
    key(k, shift);
    expect(el.activeDate).toBe(want);
    expect(focused()).toBe(want);
    const [y, m] = want.split("-").map(Number);
    expect(caption()).toBe(new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(y, m - 1, 1)));
    // moving focus does not select
    expect(el.value).toBe(start);
  });

  test("Enter and Space select the focused day and fire input, change, talos:change", () => {
    const { el, key, fake, cell } = mount();
    const seen: string[] = [];
    for (const t of ["input", "change", "talos:change"]) document.addEventListener(t, (e) => seen.push(`${t}:${(e as CustomEvent).detail?.value ?? (e.target as Cal).value}`));
    el.focus();
    key("ArrowRight");
    key("Enter");
    expect(el.value).toBe("2026-12-15");
    expect(el.getAttribute("value")).toBe("2026-12-15");
    expect(cell("2026-12-15")!.getAttribute("aria-selected")).toBe("true");
    expect(fake().formValue).toBe("2026-12-15");
    expect(seen).toEqual(["input:2026-12-15", "change:2026-12-15", "talos:change:2026-12-15"]);
    key("ArrowRight");
    key(" ");
    expect(el.value).toBe("2026-12-16");
    expect(seen.length).toBe(6);
  });

  test("selecting the current value again fires no change, only talos:select", () => {
    const { el, key } = mount();
    let n = 0;
    const picks: string[] = [];
    el.addEventListener("change", () => n++);
    el.addEventListener("talos:select", (e) => picks.push((e as CustomEvent).detail.value));
    el.focus();
    key("Enter");
    key("ArrowRight");
    key(" ");
    expect(n).toBe(1);
    expect(picks).toEqual(["2026-12-14", "2026-12-15"]);
  });

  test("a click selects a day; a programmatic value set fires nothing", () => {
    const { el, cell } = mount();
    let n = 0;
    el.addEventListener("change", () => n++);
    el.value = "2026-12-03";
    expect(n).toBe(0);
    expect(el.activeDate).toBe("2026-12-03");
    cell("2026-12-09")!.click();
    expect(el.value).toBe("2026-12-09");
    expect(n).toBe(1);
  });

  test("min and max clamp focus movement and disable the days outside", () => {
    const { el, key, cell, root } = mount(`value="2026-12-14" min="2026-12-10" max="2026-12-24" locale="en-GB"`);
    expect(cell("2026-12-09")!.getAttribute("aria-disabled")).toBe("true");
    expect(cell("2026-12-25")!.getAttribute("aria-disabled")).toBe("true");
    expect(cell("2026-12-10")!.hasAttribute("aria-disabled")).toBe(false);
    el.focus();
    key("ArrowUp");
    expect(el.activeDate).toBe("2026-12-10");
    key("PageUp");
    expect(el.activeDate).toBe("2026-12-10");
    key("PageDown", true);
    expect(el.activeDate).toBe("2026-12-24");
    key("ArrowRight");
    expect(el.activeDate).toBe("2026-12-24");
    cell("2026-12-28")!.click();
    expect(el.value).toBe("2026-12-14");
    const prev = root.querySelector<HTMLButtonElement>('[part="prev"]')!;
    const next = root.querySelector<HTMLButtonElement>('[part="next"]')!;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(true);
  });

  test("the active day starts clamped into range when the value is outside it", () => {
    const { el } = mount(`min="2030-01-15" locale="en-GB"`);
    expect(el.activeDate).toBe("2030-01-15");
  });

  test("weekdays-only disables Saturday and Sunday: focusable, not selectable", () => {
    const { el, key, cell } = mount(`value="2026-12-18" weekdays-only locale="en-GB"`);
    expect(cell("2026-12-19")!.getAttribute("aria-disabled")).toBe("true");
    expect(cell("2026-12-20")!.getAttribute("aria-disabled")).toBe("true");
    expect(cell("2026-12-21")!.hasAttribute("aria-disabled")).toBe(false);
    el.focus();
    key("ArrowRight");
    expect(el.activeDate).toBe("2026-12-19");
    key("Enter");
    expect(el.value).toBe("2026-12-18");
    cell("2026-12-20")!.click();
    expect(el.value).toBe("2026-12-18");
  });

  test("prev and next change the month and keep focus on the button", () => {
    const { el, root, caption } = mount();
    const next = root.querySelector<HTMLButtonElement>('[part="next"]')!;
    next.focus();
    next.click();
    expect(caption()).toBe("January 2027");
    expect(el.activeDate).toBe("2027-01-14");
    expect(root.activeElement).toBe(next);
    root.querySelector<HTMLButtonElement>('[part="prev"]')!.click();
    root.querySelector<HTMLButtonElement>('[part="prev"]')!.click();
    expect(caption()).toBe("November 2026");
    expect(next.getAttribute("aria-label")).toBe("Next month");
  });

  test("locale sets the first day of the week and the names", () => {
    const heads = (el: Cal) => [...el.shadowRoot!.querySelectorAll("th")].map((th) => th.abbr);
    const us = mount(`value="2026-12-14" locale="en-US"`);
    expect(heads(us.el)[0]).toBe("Sunday");
    expect(us.el.shadowRoot!.querySelectorAll("tbody td")[2].getAttribute("data-date")).toBe("2026-12-01");
    const nl = mount(`value="2026-12-14" locale="nl-NL"`);
    expect(heads(nl.el)).toEqual(["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"]);
    expect(nl.caption()).toBe("december 2026");
    expect(nl.el.shadowRoot!.querySelectorAll("tbody td")[1].getAttribute("data-date")).toBe("2026-12-01");
    // Home goes to the locale's first day: Sunday 13 Dec in en-US.
    const us2 = mount(`value="2026-12-16" locale="en-US"`);
    us2.el.focus();
    us2.key("Home");
    expect(us2.el.activeDate).toBe("2026-12-13");
    us2.key("End");
    expect(us2.el.activeDate).toBe("2026-12-19");
  });

  test("lang on an ancestor is the locale when the attribute is absent", () => {
    document.body.innerHTML = `<div lang="nl"><talos-calendar value="2026-12-14"></talos-calendar></div>`;
    const el = document.querySelector("talos-calendar")!;
    expect(el.shadowRoot!.querySelector('[part="caption"]')!.textContent).toBe("december 2026");
  });

  test("disabled: no tab stop, no selection, nav disabled", () => {
    const { el, root, cell } = mount(`value="2026-12-14" disabled locale="en-GB"`);
    expect(root.querySelectorAll('td[tabindex="0"]').length).toBe(0);
    expect(root.querySelector("table")!.getAttribute("aria-disabled")).toBe("true");
    cell("2026-12-15")!.click();
    expect(el.value).toBe("2026-12-14");
    expect(root.querySelector<HTMLButtonElement>('[part="next"]')!.disabled).toBe(true);
    el.formDisabledCallback(false);
    el.removeAttribute("disabled");
    el.formDisabledCallback(true);
    expect(root.querySelectorAll('td[tabindex="0"]').length).toBe(0);
  });

  test("form value, validity, reset and restore", () => {
    const { el, fake } = mount(`value="2026-12-14" required min="2026-12-10" weekdays-only locale="en-GB"`);
    expect(fake().formValue).toBe("2026-12-14");
    expect(fake().flags).toEqual({});
    el.value = "";
    expect(fake().formValue).toBeNull();
    expect(fake().flags).toEqual({ valueMissing: true });
    el.value = "2026-12-01";
    expect(fake().flags).toEqual({ rangeUnderflow: true });
    el.value = "2026-12-19";
    expect(fake().flags).toEqual({ patternMismatch: true });
    el.value = "14-12-2026";
    expect(fake().flags).toEqual({ badInput: true });
    expect(fake().formValue).toBeNull();
    el.formResetCallback();
    expect(el.value).toBe("2026-12-14");
    expect(fake().formValue).toBe("2026-12-14");
    el.formStateRestoreCallback("2026-12-22");
    expect(el.value).toBe("2026-12-22");
    expect(el.activeDate).toBe("2026-12-22");
  });

  test("label names the group; without it the caption does", () => {
    const { el, root } = mount(`value="2026-12-14" label="Start date"`);
    const panel = root.querySelector('[part="panel"]')!;
    expect(panel.getAttribute("role")).toBe("group");
    expect(panel.getAttribute("aria-label")).toBe("Start date");
    el.removeAttribute("label");
    expect(panel.getAttribute("aria-labelledby")).toBe(root.querySelector('[part="caption"]')!.id);
  });

  test("a property set before upgrade reaches the setter", async () => {
    const el = document.createElement("talos-calendar-late") as Cal;
    (el as unknown as { value: string }).value = "2026-02-03";
    define("talos-calendar-late", class extends TalosCalendar {});
    document.body.append(el);
    expect(el.getAttribute("value")).toBe("2026-02-03");
  });
});
