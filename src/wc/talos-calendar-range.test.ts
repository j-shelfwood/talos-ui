import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { daysBetween, parseIsoRange, rangeValidity } from "./date";

const internals = stubInternals();

describe("range helpers", () => {
  test("parseIsoRange orders the ends and rejects anything else", () => {
    expect(parseIsoRange("2026-12-18/2026-12-14")).toEqual(["2026-12-14", "2026-12-18"]);
    expect(parseIsoRange("2026-12-14")).toBeNull();
    expect(parseIsoRange("2026-12-14/2026-02-30")).toBeNull();
    expect(daysBetween("2026-12-28", "2027-01-03")).toBe(6);
  });
  test("rangeValidity checks both ends", () => {
    const rules = { min: "2026-12-10", max: "2026-12-31", weekdaysOnly: false, required: true, locale: "en-GB" };
    expect(rangeValidity(null, rules).flags).toEqual({ valueMissing: true });
    expect(rangeValidity("2026-12-12/2027-01-02", rules).flags).toEqual({ rangeOverflow: true });
    expect(rangeValidity("x", rules).flags).toEqual({ badInput: true });
    expect(rangeValidity("2026-12-12/2026-12-20", rules).flags).toEqual({});
  });
});

describe("<talos-calendar range>", async () => {
  const { define } = await import("./register");
  const { TalosCalendar } = await import("./talos-calendar");
  define("talos-calendar", TalosCalendar);
  type Cal = InstanceType<typeof TalosCalendar>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `value="2026-12-14/2026-12-18"`) => {
    document.body.innerHTML = `<talos-calendar range name="stay" locale="en-GB" ${attrs}></talos-calendar>`;
    const el = document.querySelector("talos-calendar") as Cal;
    const root = el.shadowRoot!;
    const cell = (iso: string) => root.querySelector<HTMLElement>(`td[data-date="${iso}"]`)!;
    const marks = () =>
      [...root.querySelectorAll<HTMLElement>("td[data-range]")].map((c) => `${c.dataset.date!.slice(8)}:${c.dataset.range}`);
    const span = () => root.querySelector('[part="span"]')!.textContent;
    const pointer = (type: string, iso: string) =>
      cell(iso).dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 1 }));
    const key = (k: string) => {
      const t = (root.activeElement as HTMLElement) ?? cell(el.activeDate);
      t.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
    };
    const changes: unknown[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail));
    return { el, root, cell, marks, span, pointer, key, changes };
  };

  test("the committed range: ends filled, days between marked, nights caption", () => {
    const { el, marks, span, cell, root } = mount();
    expect(marks()).toEqual(["14:start", "15:middle", "16:middle", "17:middle", "18:end"]);
    expect(cell("2026-12-16").getAttribute("aria-selected")).toBe("true");
    expect(cell("2026-12-19").getAttribute("aria-selected")).toBe("false");
    expect(root.querySelector("table")!.getAttribute("aria-multiselectable")).toBe("true");
    expect(span()).toBe("14 Dec – 18 Dec · 4 nights");
    expect([el.start, el.end]).toEqual(["2026-12-14", "2026-12-18"]);
    expect(internals(el).formValue).toBe("2026-12-14/2026-12-18");
  });

  test("span-unit days counts inclusively", () => {
    const { span } = mount(`value="2026-12-14/2026-12-14" span-unit="days"`);
    expect(span()).toBe("14 Dec – 14 Dec · 1 day");
  });

  test("two clicks pick start and end in either order; only the second commits", () => {
    const { el, cell, marks, span, pointer, changes } = mount(`value=""`);
    cell("2026-12-20").click();
    expect(el.value).toBe("");
    expect(span()).toBe("From 20 Dec");
    pointer("pointermove", "2026-12-17");
    expect(marks()).toEqual(["17:start", "18:middle", "19:middle", "20:end"]);
    cell("2026-12-17").click();
    expect(el.value).toBe("2026-12-17/2026-12-20");
    expect(changes).toEqual([{ value: "2026-12-17/2026-12-20", start: "2026-12-17", end: "2026-12-20" }]);
  });

  test("dragging a committed end moves it; the click after the drag is not a pick", () => {
    const { el, cell, pointer, changes } = mount();
    pointer("pointerdown", "2026-12-18");
    pointer("pointermove", "2026-12-21");
    pointer("pointermove", "2026-12-22");
    expect(el.value).toBe("2026-12-14/2026-12-18");
    pointer("pointerup", "2026-12-22");
    cell("2026-12-22").click();
    expect(el.value).toBe("2026-12-14/2026-12-22");
    pointer("pointerdown", "2026-12-14");
    pointer("pointermove", "2026-12-24");
    pointer("pointerup", "2026-12-24");
    expect(el.value).toBe("2026-12-22/2026-12-24");
    expect(changes).toHaveLength(2);
  });

  test("a drag with no click after it does not swallow the next tap", () => {
    const { el, pointer, cell } = mount(`value=""`);
    pointer("pointerdown", "2026-12-03");
    pointer("pointermove", "2026-12-06");
    pointer("pointerup", "2026-12-06");
    pointer("pointerdown", "2026-12-10");
    pointer("pointerup", "2026-12-10");
    cell("2026-12-10").click();
    expect(el.value).toBe("2026-12-03/2026-12-06");
    expect(el.shadowRoot!.querySelector('[part="span"]')!.textContent).toBe("From 10 Dec");
  });

  test("a press-and-drag on another day selects a range in one stroke", () => {
    const { el, pointer, cell } = mount(`value=""`);
    pointer("pointerdown", "2026-12-03");
    pointer("pointermove", "2026-12-06");
    pointer("pointerup", "2026-12-06");
    cell("2026-12-06").click();
    expect(el.value).toBe("2026-12-03/2026-12-06");
  });

  test("keyboard: Enter anchors, arrows preview, Enter commits; Escape drops the anchor", () => {
    const { el, cell, key, marks } = mount();
    cell("2026-12-14").focus();
    key("Enter");
    key("ArrowRight");
    key("ArrowRight");
    expect(marks()).toEqual(["14:start", "15:middle", "16:end"]);
    key("Enter");
    expect(el.value).toBe("2026-12-14/2026-12-16");
    key("Enter");
    key("Escape");
    expect(marks()).toEqual(["14:start", "15:middle", "16:end"]);
  });

  test("disabled days cannot be an end; required and bounds set validity", () => {
    const { el, cell } = mount(`value="" min="2026-12-10" required`);
    expect(internals(el).flags.valueMissing).toBe(true);
    cell("2026-12-05").click();
    cell("2026-12-12").click();
    expect(el.value).toBe("");
    el.value = "2026-12-01/2026-12-12";
    expect(internals(el).flags.rangeUnderflow).toBe(true);
  });
});
