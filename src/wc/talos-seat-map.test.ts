import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";

const internals = stubInternals();

describe("<talos-seat-map>", async () => {
  const { define } = await import("./register");
  const { TalosSeatMap } = await import("./talos-seat-map");
  define("talos-seat-map", TalosSeatMap);
  type SM = InstanceType<typeof TalosSeatMap>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = "") => {
    document.body.innerHTML = `<talos-seat-map name="seats" rows="3" cols="6" aisles="2 4" taken="A3 B5" label="Briefing" front="Screen" ${attrs}></talos-seat-map>`;
    const el = document.querySelector("talos-seat-map") as SM;
    const root = el.shadowRoot!;
    const seat = (id: string) => root.querySelector<HTMLElement>(`[data-seat="${id}"]`)!;
    const grid = root.querySelector<HTMLElement>('[part="grid"]')!;
    const key = (k: string, ctrlKey = false) => grid.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey, bubbles: true, cancelable: true }));
    const changes: { value: string[]; seat: string; selected: boolean }[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail));
    const live = () => root.querySelector(".live")!.textContent;
    return { el, root, seat, grid, key, changes, live };
  };

  test("an APG grid: rows with row headers, seats as gridcells named by row and number, taken seats disabled", () => {
    const { root, seat, grid } = mount();
    expect(grid.getAttribute("role")).toBe("grid");
    expect(grid.getAttribute("aria-multiselectable")).toBe("true");
    expect(root.querySelectorAll('[role="row"]').length).toBe(4);
    expect(root.querySelectorAll('[role="gridcell"]').length).toBe(18);
    expect(seat("B5").getAttribute("aria-label")).toBe("B5, taken");
    expect(seat("B5").getAttribute("aria-disabled")).toBe("true");
    expect(seat("A1").getAttribute("aria-selected")).toBe("false");
    // Aisles after columns 2 and 4: two narrow tracks between the seats.
    expect(grid.style.gridTemplateColumns.match(/\* 0\.5/g)?.length).toBe(2);
    expect(root.querySelectorAll(".row:nth-child(2) .aisle").length).toBe(2);
    expect(root.querySelector('[part="front"]')!.textContent).toBe("Screen");
    expect(root.querySelector('[part="summary"]')!.textContent).toBe("0 selected · 16 free · 18 seats");
  });

  test("a press selects and releases; the value reflects, submits one entry per seat, and talos:change names the seat", () => {
    const { el, seat, changes } = mount();
    seat("C2").click();
    seat("A1").click();
    expect(el.value).toEqual(["A1", "C2"]);
    expect(el.getAttribute("value")).toBe("C2 A1");
    const fd = internals(el).formValue as FormData;
    expect(fd.getAll("seats")).toEqual(["A1", "C2"]);
    seat("C2").click();
    expect(el.value).toEqual(["A1"]);
    expect(changes.map((c) => `${c.seat}:${c.selected}`)).toEqual(["C2:true", "A1:true", "C2:false"]);
  });

  test("taken seats cannot be chosen and are never part of the value", () => {
    const { el, seat, live } = mount(`value="A3 A2"`);
    expect(el.value).toEqual(["A2"]);
    seat("A3").click();
    expect(el.value).toEqual(["A2"]);
    expect(live()).toBe("A3 is taken");
  });

  test("keys: arrows move the one tab stop across aisles, Ctrl+End the last seat, Space selects", () => {
    const { el, root, seat, key } = mount();
    const focused = () => (root.activeElement as HTMLElement | null)?.dataset.seat;
    expect(seat("A1").tabIndex).toBe(0);
    key("ArrowRight");
    key("ArrowRight");
    expect(focused()).toBe("A3");
    key("ArrowDown");
    key("End");
    expect(focused()).toBe("B6");
    key(" ");
    expect(el.value).toEqual(["B6"]);
    key("End", true);
    expect(focused()).toBe("C6");
    key("Home", true);
    expect(focused()).toBe("A1");
    expect([...root.querySelectorAll<HTMLElement>(".seat")].filter((s) => s.tabIndex === 0).map((s) => s.dataset.seat)).toEqual(["A1"]);
  });

  test("pairs: a press takes the partner in its block too; max caps the selection and says so", () => {
    const { el, seat, live } = mount(`pairs max="3"`);
    seat("A1").click();
    expect(el.value).toEqual(["A1", "A2"]);
    // A6's block is 5-6 (aisle after 4): partner A5.
    seat("A6").click();
    expect(el.value).toEqual(["A1", "A2", "A6"]);
    expect(live()).toBe("A6 selected, 3 selected");
    seat("C1").click();
    expect(el.value).toEqual(["A1", "A2", "A6"]);
    expect(live()).toBe("Limit of 3 seats reached");
    seat("A2").click();
    expect(el.value).toEqual(["A6"]);
  });

  test("a partner that is taken leaves the seat alone; required flags an empty choice; disabled ignores presses", () => {
    const { el, seat } = mount(`pairs required`);
    expect(internals(el).flags.valueMissing).toBe(true);
    seat("A4").click();
    expect(el.value).toEqual(["A4"]);
    expect(internals(el).flags.valueMissing).toBeFalsy();
    el.disabled = true;
    seat("C1").click();
    expect(el.value).toEqual(["A4"]);
  });

  test("a re-render (taken update) keeps keyboard focus on the focused seat", () => {
    const { el, root, seat, key } = mount();
    seat("A1").focus();
    key("ArrowRight");
    el.setAttribute("taken", "A3 B5 C1");
    expect((root.activeElement as HTMLElement | null)?.dataset.seat).toBe("A2");
  });
});
