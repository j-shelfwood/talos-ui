import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

// happy-dom ships no ElementInternals and no Popover API: recording stubs, as
// in form.test.ts and talos-menu-button.test.ts.
type Fake = { formValue: unknown; flags: ValidityStateFlags; message: string; anchor?: HTMLElement };
const internals = new WeakMap<HTMLElement, Fake>();
const openSet = new WeakSet<Element>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const saved = { internals: proto.attachInternals, show: proto.showPopover, hide: proto.hidePopover, matches: Element.prototype.matches };
beforeAll(() => {
  proto.attachInternals = function (this: HTMLElement) {
    const fake = {
      formValue: undefined as unknown,
      flags: {} as ValidityStateFlags,
      message: "",
      anchor: undefined as HTMLElement | undefined,
      setFormValue(v: unknown) { fake.formValue = v; },
      setValidity(flags: ValidityStateFlags, message = "", anchor?: HTMLElement) { Object.assign(fake, { flags, message, anchor }); },
    };
    internals.set(this, fake);
    return fake;
  };
  proto.showPopover = function (this: HTMLElement) { openSet.add(this); };
  proto.hidePopover = function (this: HTMLElement) { openSet.delete(this); };
  Element.prototype.matches = function (this: Element, sel: string) {
    return sel === ":popover-open" ? openSet.has(this) : saved.matches.call(this, sel);
  };
});
afterAll(() => {
  const restore = (k: string, v: unknown) => (v === undefined ? delete proto[k] : (proto[k] = v));
  restore("attachInternals", saved.internals);
  restore("showPopover", saved.show);
  restore("hidePopover", saved.hide);
  Element.prototype.matches = saved.matches;
});

describe("<talos-date-picker>", async () => {
  const { define } = await import("./register");
  const { TalosCalendar } = await import("./talos-calendar");
  const { TalosDatePicker } = await import("./talos-date-picker");
  define("talos-calendar", TalosCalendar);
  define("talos-date-picker", TalosDatePicker);
  type DP = InstanceType<typeof TalosDatePicker>;
  type Cal = InstanceType<typeof TalosCalendar>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="2026-12-14" locale="nl-NL"`, inner = `<input class="talos-input" id="txt">`) => {
    const parsed = document.createElement("div");
    parsed.innerHTML = `<form><talos-date-picker name="due" ${attrs}>${inner}</talos-date-picker></form><button id="after">after</button>`;
    document.body.replaceChildren(...parsed.childNodes);
    const el = document.querySelector("talos-date-picker") as DP;
    const root = el.shadowRoot!;
    const input = el.input!;
    const button = root.querySelector<HTMLButtonElement>('[part="button"]')!;
    const pop = root.querySelector<HTMLElement>('[part="popover"]')!;
    const cal = root.querySelector("talos-calendar") as Cal;
    const calRoot = cal.shadowRoot!;
    const focusedDay = () => (calRoot.activeElement as HTMLElement | null)?.dataset.date;
    const dayKey = (key: string, shiftKey = false) =>
      (calRoot.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, composed: true, cancelable: true }));
    const type = (text: string) => {
      input.focus();
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const events: string[] = [];
    for (const t of ["input", "change", "talos:change", "talos:open", "talos:close"])
      document.addEventListener(t, (e) => events.push(`${t}@${(e.target as Element).localName}:${(e.target as DP).value ?? ""}`));
    return { el, root, input, button, pop, cal, calRoot, focusedDay, dayKey, type, events, fake: () => internals.get(el)! };
  };

  test("shows the value in the light-DOM input and submits it as the form value", () => {
    const { el, input, fake, button, pop } = mount();
    expect(input.value).toBe("2026-12-14");
    expect(input.placeholder).toBe("YYYY-MM-DD");
    expect(fake().formValue).toBe("2026-12-14");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-label")).toBe("Choose date");
    expect(pop.getAttribute("role")).toBe("dialog");
    expect(pop.getAttribute("popover")).toBe("auto");
    expect(el.open).toBe(false);
  });

  test("creates the input when the markup has none", () => {
    const { el } = mount(`value="2026-12-14"`, "");
    expect(el.input?.className).toBe("talos-input");
    expect(el.input?.value).toBe("2026-12-14");
    expect(el.input?.hasAttribute("name")).toBe(false);
  });

  test("an input appended after connect replaces the created one: one field, the consumer's", async () => {
    document.body.innerHTML = `<form></form>`;
    const el = document.createElement("talos-date-picker") as DP;
    el.setAttribute("value", "2026-12-14");
    document.querySelector("form")!.append(el);
    const own = document.createElement("input");
    own.className = "talos-input";
    el.append(own);
    await Promise.resolve();
    expect(el.querySelectorAll("input").length).toBe(1);
    expect(el.input).toBe(own);
    expect(own.value).toBe("2026-12-14");
  });

  test("the button opens the calendar on the value, focused, in the popover", () => {
    const { el, button, pop, cal, focusedDay, events } = mount(`value="2026-12-14" min="2026-12-01" weekdays-only locale="nl-NL"`);
    button.click();
    expect(el.open).toBe(true);
    expect(openSet.has(pop)).toBe(true);
    expect(pop.getAttribute("data-open")).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(cal.value).toBe("2026-12-14");
    expect(cal.getAttribute("min")).toBe("2026-12-01");
    expect(cal.hasAttribute("weekdays-only")).toBe(true);
    expect(cal.getAttribute("locale")).toBe("nl-NL");
    expect(focusedDay()).toBe("2026-12-14");
    expect(events).toContain("talos:open@talos-date-picker:2026-12-14");
  });

  test("picking a day with the keyboard sets the value, closes and focuses the button", () => {
    const { el, root, button, pop, input, dayKey, events, fake } = mount();
    button.click();
    events.length = 0;
    dayKey("ArrowDown");
    dayKey("Enter");
    expect(el.value).toBe("2026-12-21");
    expect(input.value).toBe("2026-12-21");
    expect(fake().formValue).toBe("2026-12-21");
    expect(el.open).toBe(false);
    expect(openSet.has(pop)).toBe(false);
    expect(root.activeElement).toBe(button);
    // the picker announces once; the calendar's own events stop inside it
    expect(events).toEqual([
      "input@talos-date-picker:2026-12-21",
      "change@talos-date-picker:2026-12-21",
      "talos:change@talos-date-picker:2026-12-21",
      "talos:close@talos-date-picker:2026-12-21",
    ]);
  });

  test("Enter or a click on the already selected day closes without an event", () => {
    const { el, root, button, cell, dayKey, events } = { ...mount(), cell: (iso: string) => (document.querySelector("talos-date-picker") as DP).shadowRoot!.querySelector("talos-calendar")!.shadowRoot!.querySelector<HTMLElement>(`td[data-date="${iso}"]`)! };
    button.click();
    events.length = 0;
    dayKey("Enter");
    expect(el.open).toBe(false);
    expect(root.activeElement).toBe(button);
    button.click();
    cell("2026-12-14").click();
    expect(el.open).toBe(false);
    expect(el.value).toBe("2026-12-14");
    expect(events.filter((e) => !e.startsWith("talos:open") && !e.startsWith("talos:close"))).toEqual([]);
  });

  test("Esc closes and returns focus to the button without changing the value", () => {
    const { el, root, button, pop, calRoot, dayKey } = mount();
    button.click();
    dayKey("ArrowRight");
    (calRoot.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true }));
    expect(el.open).toBe(false);
    expect(openSet.has(pop)).toBe(false);
    expect(root.activeElement).toBe(button);
    expect(el.value).toBe("2026-12-14");
  });

  test("reopening focuses the selected day again, not the day focus was left on", () => {
    const { button, calRoot, dayKey, focusedDay } = mount();
    button.click();
    dayKey("PageDown");
    (calRoot.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true }));
    button.click();
    expect(focusedDay()).toBe("2026-12-14");
  });

  test("a native light dismiss closes it without moving focus", () => {
    const { el, button, pop } = mount();
    button.click();
    openSet.delete(pop);
    const toggle = new Event("toggle") as Event & { newState: string };
    toggle.newState = "closed";
    pop.dispatchEvent(toggle);
    expect(el.open).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  test("a press outside closes it", () => {
    const { el, button } = mount();
    button.click();
    document.getElementById("after")!.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    expect(el.open).toBe(false);
  });

  test("Alt+ArrowDown in the input opens it; the open attribute opens and closes it", () => {
    const { el, input, pop } = mount();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
    expect(el.open).toBe(true);
    el.open = false;
    expect(openSet.has(pop)).toBe(false);
    el.setAttribute("open", "");
    expect(openSet.has(pop)).toBe(true);
  });

  test.each([
    ["2026-12-20", "2026-12-20"],
    ["20-12-2026", "2026-12-20"],
    ["20.12.2026", "2026-12-20"],
  ])("typed %s (nl) commits %s and is rewritten as Y-m-d", (text, iso) => {
    const { el, input, type, events, fake } = mount();
    events.length = 0;
    type(text);
    expect(el.value).toBe(iso);
    expect(input.value).toBe(iso);
    expect(fake().formValue).toBe(iso);
    expect(fake().flags).toEqual({});
    // the raw input's own events stop at the picker
    expect(events).toEqual([`input@talos-date-picker:${iso}`, `change@talos-date-picker:${iso}`, `talos:change@talos-date-picker:${iso}`]);
  });

  test("the locale's short form follows the locale: en-US is month first", () => {
    const { el, type } = mount(`locale="en-US"`);
    type("12/20/2026");
    expect(el.value).toBe("2026-12-20");
  });

  test("invalid text empties the value and sets badInput on the input until fixed", () => {
    const { el, input, type, fake } = mount();
    type("31-02-2026");
    expect(el.value).toBe("");
    expect(input.value).toBe("31-02-2026");
    expect(fake().formValue).toBeNull();
    expect(fake().flags).toEqual({ badInput: true });
    expect(fake().anchor).toBe(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    type("28-02-2026");
    expect(el.value).toBe("2026-02-28");
    expect(fake().flags).toEqual({});
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });

  test("an empty text clears the value; required makes that valueMissing", () => {
    const { el, type, fake } = mount(`value="2026-12-14" required`);
    type("");
    expect(el.value).toBe("");
    expect(fake().flags).toEqual({ valueMissing: true });
  });

  test("typed dates outside min/max or on a weekend are range and pattern errors", () => {
    const { type, fake } = mount(`value="2026-12-14" min="2026-12-10" max="2026-12-24" weekdays-only locale="nl-NL"`);
    type("2026-12-01");
    expect(fake().flags).toEqual({ rangeUnderflow: true });
    type("2026-12-30");
    expect(fake().flags).toEqual({ rangeOverflow: true });
    type("2026-12-19");
    expect(fake().flags).toEqual({ patternMismatch: true });
  });

  test("form reset and restore", () => {
    const { el, input, type, fake } = mount();
    type("2026-12-20");
    input.blur();
    el.formResetCallback();
    expect(el.value).toBe("2026-12-14");
    expect(input.value).toBe("2026-12-14");
    expect(fake().formValue).toBe("2026-12-14");
    type("rubbish");
    input.blur();
    el.formResetCallback();
    expect(fake().flags).toEqual({});
    expect(input.value).toBe("2026-12-14");
    el.formStateRestoreCallback("2027-01-04");
    expect(el.value).toBe("2027-01-04");
    expect(input.value).toBe("2027-01-04");
  });

  test("reset with no initial value clears typed text that was no date", () => {
    const { input, type, fake, el } = mount(`locale="nl-NL"`);
    type("rubbish");
    input.blur();
    expect(fake().flags).toEqual({ badInput: true });
    el.formResetCallback();
    expect(fake().flags).toEqual({});
    expect(input.value).toBe("");
  });

  test("disabled (own or fieldset) disables input and button and refuses to open", () => {
    const { el, input, button } = mount(`value="2026-12-14" disabled`);
    expect(input.disabled).toBe(true);
    expect(button.disabled).toBe(true);
    el.open = true;
    expect(el.open).toBe(false);
    el.removeAttribute("disabled");
    expect(input.disabled).toBe(false);
    el.formDisabledCallback(true);
    expect(input.disabled).toBe(true);
  });

  test("label names the input and the dialog; button-label names the button", () => {
    const { input, pop, button } = mount(`value="2026-12-14" label="Due date" button-label="Kies datum"`);
    expect(input.getAttribute("aria-label")).toBe("Due date");
    expect(pop.getAttribute("aria-label")).toBe("Due date");
    expect(button.getAttribute("aria-label")).toBe("Kies datum");
  });

  describe("range", () => {
    const rangeMount = (value = "2026-12-14/2026-12-18") => mount(`range value="${value}" span-unit="days" locale="nl-NL"`);

    test("passes range to the calendar; the field shows and the form submits the interval", () => {
      const { el, input, button, cal, fake } = rangeMount();
      expect(input.value).toBe("2026-12-14/2026-12-18");
      expect(input.placeholder).toBe("YYYY-MM-DD/YYYY-MM-DD");
      expect(button.getAttribute("aria-label")).toBe("Choose dates");
      expect(fake().formValue).toBe("2026-12-14/2026-12-18");
      expect(fake().flags).toEqual({});
      button.click();
      expect(cal.hasAttribute("range")).toBe(true);
      expect(cal.getAttribute("span-unit")).toBe("days");
      expect(cal.value).toBe("2026-12-14/2026-12-18");
      expect(cal.start).toBe("2026-12-14");
      expect(el.open).toBe(true);
    });

    test("the first pick keeps the calendar open; the second commits start/end and closes", async () => {
      const { el, root, button, input, dayKey, events, fake } = rangeMount();
      button.click();
      events.length = 0;
      dayKey("ArrowRight");
      dayKey("Enter");
      await Promise.resolve();
      expect(el.open).toBe(true);
      expect(el.value).toBe("2026-12-14/2026-12-18");
      dayKey("ArrowDown");
      dayKey("Enter");
      await Promise.resolve();
      expect(el.value).toBe("2026-12-15/2026-12-22");
      expect(input.value).toBe("2026-12-15/2026-12-22");
      expect(fake().formValue).toBe("2026-12-15/2026-12-22");
      expect(el.open).toBe(false);
      expect(root.activeElement).toBe(button);
      expect(events).toEqual([
        "input@talos-date-picker:2026-12-15/2026-12-22",
        "change@talos-date-picker:2026-12-15/2026-12-22",
        "talos:change@talos-date-picker:2026-12-15/2026-12-22",
        "talos:close@talos-date-picker:2026-12-15/2026-12-22",
      ]);
    });

    test("talos:change carries start and end", () => {
      const { el, type } = rangeMount("");
      let detail: unknown;
      el.addEventListener("talos:change", (e) => (detail = (e as CustomEvent).detail));
      type("2026-12-20/2026-12-10");
      expect(detail).toEqual({ value: "2026-12-10/2026-12-20", start: "2026-12-10", end: "2026-12-20" });
    });

    test("re-picking the same range closes without an event", async () => {
      const { el, button, dayKey, events } = rangeMount();
      button.click();
      events.length = 0;
      dayKey("Enter");
      dayKey("ArrowDown");
      dayKey("ArrowLeft");
      dayKey("ArrowLeft");
      dayKey("ArrowLeft");
      dayKey("Enter");
      await Promise.resolve();
      expect(el.open).toBe(false);
      expect(el.value).toBe("2026-12-14/2026-12-18");
      expect(events).toEqual(["talos:close@talos-date-picker:2026-12-14/2026-12-18"]);
    });

    test("Escape drops a pending start first, then closes", () => {
      const { el, dayKey, button } = rangeMount();
      button.click();
      dayKey("Enter");
      dayKey("Escape");
      expect(el.open).toBe(true);
      dayKey("Escape");
      expect(el.open).toBe(false);
    });

    test("typed locale dates joined by a dash become the interval; other text is badInput", () => {
      const { el, input, type, fake } = rangeMount("");
      type("14-12-2026 – 18-12-2026");
      expect(el.value).toBe("2026-12-14/2026-12-18");
      expect(input.value).toBe("2026-12-14/2026-12-18");
      type("2026-12-14");
      expect(el.value).toBe("");
      expect(fake().flags).toEqual({ badInput: true });
      expect(input.getAttribute("aria-invalid")).toBe("true");
    });

    test("a start picked before the picker closed is gone when it reopens", async () => {
      const { el, button, dayKey } = rangeMount();
      button.click();
      dayKey("ArrowRight");
      dayKey("Enter");
      el.open = false;
      button.click();
      dayKey("ArrowRight");
      dayKey("ArrowRight");
      dayKey("Enter");
      await Promise.resolve();
      expect(el.open).toBe(true);
      expect(el.value).toBe("2026-12-14/2026-12-18");
    });

    test("ends outside min/max are a range error; required and empty is valueMissing", () => {
      const { el, fake } = mount(`range required min="2026-12-10" value="2026-12-01/2026-12-18"`);
      expect(fake().flags).toEqual({ rangeUnderflow: true });
      el.value = "";
      expect(fake().flags).toEqual({ valueMissing: true });
      expect(fake().formValue).toBe(null);
    });
  });

  test("a property set before upgrade reaches the setter", () => {
    const el = document.createElement("talos-date-picker-late") as DP;
    (el as unknown as { value: string }).value = "2026-02-03";
    define("talos-date-picker-late", class extends TalosDatePicker {});
    document.body.append(el);
    expect(el.getAttribute("value")).toBe("2026-02-03");
    expect(el.input!.value).toBe("2026-02-03");
  });
});
