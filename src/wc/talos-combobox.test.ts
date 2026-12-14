import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosCombobox } from "./talos-combobox";

// happy-dom ships neither ElementInternals nor the Popover API: both are
// stubbed with recorders, the way a browser would drive them.
type Fake = {
  formValue: unknown;
  state: unknown;
  validity: { flags: ValidityStateFlags; message?: string } | null;
  setFormValue(v: unknown, state?: unknown): void;
  setValidity(flags: ValidityStateFlags, message?: string): void;
};
const internals = new WeakMap<HTMLElement, Fake>();
const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
const elProto = Element.prototype as unknown as Record<string, unknown>;
const saved = { attachInternals: proto.attachInternals, showPopover: proto.showPopover, hidePopover: proto.hidePopover, matches: elProto.matches };
const popoverOpen = new WeakSet<Element>();
beforeAll(() => {
  proto.attachInternals = function (this: HTMLElement) {
    const fake: Fake = {
      formValue: undefined,
      state: undefined,
      validity: null,
      setFormValue(v, state) { this.formValue = v; this.state = state; },
      setValidity(flags, message) { this.validity = { flags, message }; },
    };
    internals.set(this, fake);
    return fake;
  };
  proto.showPopover = function (this: HTMLElement) { popoverOpen.add(this); };
  proto.hidePopover = function (this: HTMLElement) { popoverOpen.delete(this); };
  const matches = saved.matches as (this: Element, s: string) => boolean;
  elProto.matches = function (this: Element, s: string) {
    return s === ":popover-open" ? popoverOpen.has(this) : matches.call(this, s);
  };
});
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    const target = k === "matches" ? elProto : proto;
    if (v === undefined) delete target[k];
    else target[k] = v;
  }
});
afterEach(() => {
  document.body.innerHTML = "";
});

define("talos-combobox", TalosCombobox);
const tick = () => new Promise((r) => setTimeout(r, 0));

const OPTIONS = `
  <option value="mercury">Mercury</option>
  <option value="venus">Venus</option>
  <option value="earth" disabled>Earth</option>
  <option value="mars">Mars</option>
  <option value="jupiter">Jupiter</option>`;

/** Mount and wait one task: the light-DOM options arrive after connect, as from a streaming parser. */
const mount = async (attrs = "", options = OPTIONS) => {
  document.body.innerHTML = `<form><talos-combobox name="planet" label="Planet" ${attrs}>${options}</talos-combobox></form><p id="out">out</p>`;
  await tick();
  const el = document.querySelector("talos-combobox")!;
  const root = el.shadowRoot!;
  const control = () => root.querySelector<HTMLElement>(".control")!;
  const listbox = root.querySelector<HTMLElement>(".listbox")!;
  const key = (k: string, mods: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true, ...mods });
    control().dispatchEvent(e);
    return e;
  };
  const active = () => {
    const id = control().getAttribute("aria-activedescendant");
    return id ? root.getElementById(id)?.textContent : null;
  };
  const visible = () => [...root.querySelectorAll<HTMLElement>(".option")].filter((o) => !o.hidden).map((o) => o.textContent);
  const events: string[] = [];
  for (const t of ["input", "change", "talos:change"]) document.body.addEventListener(t, (e) => events.push(`${t}:${JSON.stringify((e.target as TalosCombobox).value)}`));
  return { el, root, control, listbox, key, active, visible, events, fake: () => internals.get(el)! };
};

describe("<talos-combobox> select-only keyboard (APG)", () => {
  const table: { keys: [string, KeyboardEventInit?][]; open: boolean; active: string | null; value?: string }[] = [
    { keys: [["ArrowDown"]], open: true, active: "Mercury" },
    { keys: [["ArrowDown"], ["ArrowDown"]], open: true, active: "Venus" },
    { keys: [["ArrowDown"], ["ArrowDown"], ["ArrowDown"]], open: true, active: "Mars" }, // skips disabled Earth
    { keys: [["ArrowDown"], ["ArrowUp"]], open: true, active: "Mercury" }, // clamps at the top
    { keys: [["End"]], open: true, active: "Jupiter" },
    { keys: [["End"], ["Home"]], open: true, active: "Mercury" },
    { keys: [["ArrowDown", { altKey: true }]], open: true, active: "Mercury" },
    { keys: [["Enter"]], open: true, active: "Mercury" },
    { keys: [[" "]], open: true, active: "Mercury" },
    { keys: [["ArrowDown"], ["ArrowDown"], ["Enter"]], open: false, active: null, value: "venus" },
    { keys: [["ArrowDown"], ["ArrowDown"], [" "]], open: false, active: null, value: "venus" },
    { keys: [["ArrowDown"], ["End"], ["ArrowUp", { altKey: true }]], open: false, active: null, value: "jupiter" },
    { keys: [["ArrowDown"], ["Escape"]], open: false, active: null, value: "" },
    { keys: [["ArrowDown"], ["Tab"]], open: false, active: null, value: "" },
    { keys: [["j"]], open: true, active: "Jupiter" },
    { keys: [["m"], ["m"]], open: true, active: "Mars" }, // a repeated letter cycles
    { keys: [["m"], ["a"]], open: true, active: "Mars" }, // "ma" prefix
  ];
  for (const row of table) {
    test(`${row.keys.map(([k, m]) => (m?.altKey ? "Alt+" : "") + (k === " " ? "Space" : k)).join(" ")} → ${row.open ? `open, active ${row.active}` : `closed, value "${row.value}"`}`, async () => {
      const { el, key, active } = await mount();
      for (const [k, m] of row.keys) expect(key(k, m).defaultPrevented).toBe(k !== "Tab");
      expect(el.open).toBe(row.open);
      expect(active()).toBe(row.active);
      if (row.value !== undefined) expect(el.value).toBe(row.value);
    });
  }

  test("opening highlights the selected option, and aria tracks open and selection", async () => {
    const { el, control, listbox, key, active, root } = await mount(`value="mars"`);
    expect(control().getAttribute("role")).toBe("combobox");
    expect(control().getAttribute("aria-controls")).toBe(listbox.id);
    expect(control().getAttribute("aria-expanded")).toBe("false");
    expect(control().textContent).toBe("Mars");
    key("ArrowDown");
    expect(control().getAttribute("aria-expanded")).toBe("true");
    expect(active()).toBe("Mars");
    expect(root.getElementById("o-3")!.getAttribute("aria-selected")).toBe("true");
    expect(root.getElementById("o-0")!.getAttribute("aria-selected")).toBe("false");
    expect(root.getElementById("o-2")!.getAttribute("aria-disabled")).toBe("true");
    expect(popoverOpen.has(listbox)).toBe(true);
    key("Escape");
    expect(popoverOpen.has(listbox)).toBe(false);
    expect(control().hasAttribute("aria-activedescendant")).toBe(false);
    expect(el.value).toBe("mars");
  });

  test("a keyboard selection fires bubbling input and change, then talos:change", async () => {
    const { key, events } = await mount();
    let detail: unknown;
    document.body.addEventListener("talos:change", (e) => (detail = (e as CustomEvent).detail));
    key("ArrowDown");
    key("ArrowDown");
    key("Enter");
    expect(events).toEqual(['input:"venus"', 'change:"venus"', 'talos:change:"venus"']);
    expect(detail).toEqual({ value: "venus" });
  });

  test("re-selecting the current option fires nothing", async () => {
    const { key, events } = await mount(`value="mercury"`);
    key("ArrowDown");
    key("Enter");
    expect(events).toEqual([]);
  });

  test("clicking an option selects it; clicking the field toggles", async () => {
    const { el, root, events } = await mount();
    const field = root.querySelector<HTMLElement>(".field")!;
    field.click();
    expect(el.open).toBe(true);
    root.getElementById("o-4")!.click();
    expect(el.value).toBe("jupiter");
    expect(el.open).toBe(false);
    expect(events).toContain('change:"jupiter"');
    field.click();
    field.click();
    expect(el.open).toBe(false);
    root.getElementById("o-2")!.click(); // disabled
    expect(el.value).toBe("jupiter");
  });

  test("a press outside closes it", async () => {
    const { el, key } = await mount();
    key("ArrowDown");
    document.getElementById("out")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(el.open).toBe(false);
  });

  test("disabled: no open, no tab stop, nothing submitted", async () => {
    const { el, key, control, fake } = await mount(`disabled value="venus"`);
    key("ArrowDown");
    expect(el.open).toBe(false);
    expect(control().tabIndex).toBe(-1);
    expect(control().getAttribute("aria-disabled")).toBe("true");
    expect(fake().formValue).toBeNull();
    el.disabled = false;
    expect(fake().formValue).toBe("venus");
  });

  test("optgroups render as labelled groups", async () => {
    const { root } = await mount("", `<option value="a">A</option><optgroup label="Outer"><option value="b">B</option><option value="c">C</option></optgroup>`);
    const group = root.querySelector<HTMLElement>("[role=group]")!;
    expect(root.getElementById(group.getAttribute("aria-labelledby")!)!.textContent).toBe("Outer");
    expect([...group.querySelectorAll("[role=option]")].map((o) => o.textContent)).toEqual(["B", "C"]);
  });

  test("a light-DOM option change rebuilds the listbox", async () => {
    const { el, visible } = await mount();
    el.insertAdjacentHTML("beforeend", `<option value="saturn">Saturn</option>`);
    el.querySelector('option[value="mercury"]')!.remove();
    await tick();
    expect(visible()).toEqual(["Venus", "Earth", "Mars", "Jupiter", "Saturn"]);
  });
});

describe("<talos-combobox searchable>", () => {
  const type = (input: HTMLInputElement, text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };

  test("typing filters the options and activates the first match; the filter's input event stays inside", async () => {
    const { el, control, key, active, visible, events } = await mount("searchable");
    const input = control() as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    type(input, "ar");
    expect(el.open).toBe(true);
    expect(visible()).toEqual(["Earth", "Mars"]);
    expect(active()).toBe("Mars"); // Earth is disabled
    expect(events).toEqual([]);
    key("Enter");
    expect(el.value).toBe("mars");
    expect(input.value).toBe("Mars");
    expect(events).toEqual(['input:"mars"', 'change:"mars"', 'talos:change:"mars"']);
  });

  test("Esc closes; a second Esc clears the filter", async () => {
    const { el, control, key, visible } = await mount(`searchable value="venus"`);
    const input = control() as HTMLInputElement;
    type(input, "ju");
    expect(visible()).toEqual(["Jupiter"]);
    key("Escape");
    expect(el.open).toBe(false);
    expect(input.value).toBe("ju");
    expect(key("Escape").defaultPrevented).toBe(true);
    expect(input.value).toBe("Venus");
    expect(el.value).toBe("venus");
    key("ArrowDown");
    expect(visible()).toHaveLength(5);
  });

  test("Home and End stay with the text field", async () => {
    const { el, key } = await mount("searchable");
    expect(key("Home").defaultPrevented).toBe(false);
    expect(key("End").defaultPrevented).toBe(false);
    expect(el.open).toBe(false);
  });

  test("no match shows the empty label", async () => {
    const { root, control } = await mount(`searchable empty-label="Geen resultaten"`);
    type(control() as HTMLInputElement, "zz");
    const empty = root.querySelector<HTMLElement>(".empty")!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("Geen resultaten");
  });
});

describe("<talos-combobox multiple>", () => {
  test("Enter toggles options and keeps the listbox open; value is an array; chips render", async () => {
    const { el, root, key, listbox, events } = await mount("multiple");
    expect(el.value).toEqual([]);
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");
    key("ArrowDown");
    key("Enter");
    key("ArrowDown");
    key("Enter");
    expect(el.open).toBe(true);
    expect(el.value).toEqual(["mercury", "venus"]);
    expect(el.getAttribute("value")).toBe("mercury,venus");
    expect([...root.querySelectorAll(".chip")].map((c) => c.firstChild!.textContent)).toEqual(["Mercury", "Venus"]);
    key("ArrowUp");
    key("Enter");
    expect(el.value).toEqual(["venus"]);
    expect(events.at(-1)).toBe('talos:change:["venus"]');
  });

  test("Backspace removes the last chip; a chip's remove button removes it", async () => {
    const { el, root, key } = await mount(`multiple value="mercury,mars,jupiter"`);
    key("Backspace");
    expect(el.value).toEqual(["mercury", "mars"]);
    root.querySelector<HTMLElement>('.chip[data-value="mercury"] .chip-remove')!.click();
    expect(el.value).toEqual(["mars"]);
  });

  test("remove-label and required-message replace the English defaults", async () => {
    const plain = await mount(`multiple required`);
    expect(plain.fake().validity!.message).toBe("Select an option.");
    document.body.innerHTML = "";
    const { root, fake, el } = await mount(`multiple required required-message="Kies een optie." remove-label="{label} verwijderen"`);
    expect(fake().validity!.message).toBe("Kies een optie.");
    el.value = ["mars"];
    await tick();
    expect(root.querySelector('.chip[data-value="mars"] .chip-remove')!.getAttribute("aria-label")).toBe("Mars verwijderen");
  });

  test("searchable: Backspace edits the filter while it has text", async () => {
    const { el, control, key } = await mount(`multiple searchable value="mars"`);
    (control() as HTMLInputElement).value = "j";
    expect(key("Backspace").defaultPrevented).toBe(false);
    expect(el.value).toEqual(["mars"]);
    (control() as HTMLInputElement).value = "";
    key("Backspace");
    expect(el.value).toEqual([]);
  });

  test("submits one entry per value; an array or a comma list sets it", async () => {
    const { el, fake } = await mount(`multiple value="venus,mars"`);
    const fd = fake().formValue as FormData;
    expect(fd.getAll("planet")).toEqual(["venus", "mars"]);
    expect(fake().state).toBe("venus,mars");
    el.value = ["jupiter"];
    expect((fake().formValue as FormData).getAll("planet")).toEqual(["jupiter"]);
    el.value = "mercury, venus";
    expect(el.value as unknown).toEqual(["mercury", "venus"]);
  });

  test("a nameless multiple submits nothing; a later name submits each value", async () => {
    const { el, fake } = await mount(`multiple value="venus,mars"`);
    el.removeAttribute("name");
    expect(fake().formValue).toBeNull();
    el.setAttribute("name", "tags");
    expect((fake().formValue as FormData).getAll("tags")).toEqual(["venus", "mars"]);
  });

  test("<option selected> children are the default selection", async () => {
    const { el } = await mount("multiple", `<option value="a" selected>A</option><option value="b">B</option><option value="c" selected>C</option>`);
    expect(el.value).toEqual(["a", "c"]);
  });
});

describe("<talos-combobox> form contract", () => {
  test("submits the single value through ElementInternals", async () => {
    const { el, fake } = await mount(`value="venus"`);
    expect(fake().formValue).toBe("venus");
    el.value = "";
    expect(fake().formValue).toBeNull();
  });

  test("reset restores the initial value attribute; without one, the <option selected> default", async () => {
    const { el, key } = await mount(`value="venus"`);
    key("End");
    key("Enter");
    expect(el.value).toBe("jupiter");
    el.formResetCallback();
    expect(el.value).toBe("venus");

    const bare = await mount("", `<option value="a">A</option><option value="b" selected>B</option>`);
    bare.el.value = "a";
    bare.el.formResetCallback();
    expect(bare.el.hasAttribute("value")).toBe(false);
    expect(bare.el.value).toBe("b");
  });

  test("restore sets the saved state, in both modes", async () => {
    const single = await mount();
    single.el.formStateRestoreCallback("mars");
    expect(single.el.value).toBe("mars");
    const multi = await mount("multiple");
    multi.el.formStateRestoreCallback("venus,mars");
    expect(multi.el.value).toEqual(["venus", "mars"]);
  });

  test("required: valueMissing while empty; the danger edge only after the user touched it", async () => {
    const { el, key, fake, control } = await mount("required");
    expect(fake().validity!.flags).toEqual({ valueMissing: true });
    expect(control().getAttribute("aria-required")).toBe("true");
    expect(el.hasAttribute("data-user-invalid")).toBe(false);
    el.dispatchEvent(new Event("invalid"));
    expect(el.hasAttribute("data-user-invalid")).toBe(true);
    expect(control().getAttribute("aria-invalid")).toBe("true");
    key("ArrowDown");
    key("Enter");
    expect(fake().validity!.flags).toEqual({});
    expect(el.hasAttribute("data-user-invalid")).toBe(false);
    el.formResetCallback();
    expect(fake().validity!.flags).toEqual({ valueMissing: true });
    expect(el.hasAttribute("data-user-invalid")).toBe(false);
  });

  test("a disabled form ancestor disables it", async () => {
    const { el, key, fake } = await mount(`value="venus"`);
    el.formDisabledCallback(true);
    key("ArrowDown");
    expect(el.open).toBe(false);
    expect(fake().formValue).toBeNull();
  });

  test("a value property set before upgrade is applied", async () => {
    document.body.innerHTML = "";
    const el = document.createElement("talos-combobox") as TalosCombobox & { value: unknown };
    Object.defineProperty(el, "value", { value: "b", writable: true, configurable: true, enumerable: true });
    el.innerHTML = `<option value="a">A</option><option value="b">B</option>`;
    document.body.append(el);
    expect(el.getAttribute("value")).toBe("b");
  });
});
