import { afterEach, describe, expect, test } from "bun:test";

describe("<talos-bulk-actions>", async () => {
  const { define } = await import("./register");
  const { TalosBulkActions } = await import("./talos-bulk-actions");
  define("talos-bulk-actions", TalosBulkActions);
  type B = InstanceType<typeof TalosBulkActions>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const tick = () => new Promise((r) => setTimeout(r, 0));
  const row = (v: string) => `<tr><td><input type="checkbox" class="talos-checkbox" value="${v}" aria-label="Select ${v}"></td><td>${v}</td></tr>`;

  const mount = async (attrs = `for="runs"`) => {
    document.body.innerHTML = `
      <table id="runs" class="talos-table"><thead><tr><th><input type="checkbox" data-select-all aria-label="Select all"></th><th>Run</th></tr></thead>
        <tbody>${["a", "b", "c"].map(row).join("")}</tbody></table>
      <talos-bulk-actions ${attrs}><button id="archive">Archive</button><button data-clear>Clear selection</button></talos-bulk-actions>`;
    await tick();
    const el = document.querySelector("talos-bulk-actions") as B;
    const boxes = [...document.querySelectorAll<HTMLInputElement>("tbody input")];
    const all = document.querySelector<HTMLInputElement>("[data-select-all]")!;
    const clear = el.querySelector<HTMLButtonElement>("[data-clear]")!;
    const count = () => el.querySelector("[data-count]")!.textContent;
    const live = () => el.querySelector("[data-talos-live]")!.textContent!.trim();
    const details: unknown[] = [];
    el.addEventListener("talos:select", (e) => details.push((e as CustomEvent).detail));
    /** A user click on a checkbox: it toggles and fires change, as in a browser. */
    const tickBox = (box: HTMLInputElement) => {
      box.checked = !box.checked;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    };
    return { el, boxes, all, clear, count, live, details, tickBox };
  };

  test("hidden with nothing selected; a checked row shows it with the count, announced", async () => {
    const { el, boxes, count, live, details, tickBox } = await mount();
    expect(el.classList.contains("talos-bulk-actions")).toBe(true);
    expect(el.getAttribute("role")).toBe("group");
    expect(el.getAttribute("aria-label")).toBe("Bulk actions");
    expect(el.hasAttribute("data-empty")).toBe(true);
    tickBox(boxes[0]);
    tickBox(boxes[2]);
    expect(el.hasAttribute("data-empty")).toBe(false);
    expect(count()).toBe("2 selected");
    expect(live()).toBe("2 selected");
    expect(el.values).toEqual(["a", "c"]);
    expect(details.at(-1)).toEqual({ count: 2, values: ["a", "c"] });
  });

  test("select-all checks every row and shows mixed for a partial selection", async () => {
    const { el, boxes, all, tickBox } = await mount();
    tickBox(boxes[1]);
    expect(all.indeterminate).toBe(true);
    expect(all.checked).toBe(false);
    tickBox(all);
    expect(boxes.every((b) => b.checked)).toBe(true);
    expect(all.checked).toBe(true);
    expect(all.indeterminate).toBe(false);
    expect(el.count).toBe(3);
    tickBox(all);
    expect(el.count).toBe(0);
    expect(el.hasAttribute("data-empty")).toBe(true);
  });

  test("clear unchecks every row, announces it and moves focus to select-all", async () => {
    const { el, boxes, all, clear, live, details, tickBox } = await mount();
    tickBox(boxes[0]);
    tickBox(boxes[1]);
    clear.focus();
    clear.click();
    expect(boxes.some((b) => b.checked)).toBe(false);
    expect(el.hasAttribute("data-empty")).toBe(true);
    expect(live()).toBe("Selection cleared");
    expect(document.activeElement).toBe(all);
    expect(details.at(-1)).toEqual({ count: 0, values: [] });
  });

  test("rows removed by an action are recounted and focus stays in the table", async () => {
    const { el, boxes, all, count, tickBox } = await mount();
    tickBox(boxes[0]);
    el.querySelector<HTMLButtonElement>("#archive")!.focus();
    boxes[0].closest("tr")!.remove();
    await tick();
    expect(el.count).toBe(0);
    expect(el.hasAttribute("data-empty")).toBe(true);
    expect(count()).toBe("0 selected");
    expect(document.activeElement).toBe(all);
  });

  test("refresh() recounts a selection set from code; count-label and label templates", async () => {
    const { el, boxes, count } = await mount(`for="runs" count-label="{count} geselecteerd" label="Acties"`);
    boxes[0].checked = true;
    el.refresh();
    expect(count()).toBe("1 geselecteerd");
    expect(el.getAttribute("aria-label")).toBe("Acties");
  });

  test("a change outside the target is ignored", async () => {
    const { el, details } = await mount();
    document.body.insertAdjacentHTML("beforeend", `<input type="checkbox" id="other">`);
    const other = document.getElementById("other") as HTMLInputElement;
    other.checked = true;
    other.dispatchEvent(new Event("change", { bubbles: true }));
    expect(el.count).toBe(0);
    expect(details).toEqual([]);
  });

  test("without for, the parent holds the rows (a list)", async () => {
    document.body.innerHTML = `<div><ul class="talos-list"><li class="talos-list-row"><input type="checkbox" class="talos-list-row__select" value="x"></li></ul>
      <talos-bulk-actions><button>Delete</button></talos-bulk-actions></div>`;
    await tick();
    const el = document.querySelector("talos-bulk-actions") as B;
    const box = document.querySelector<HTMLInputElement>(".talos-list-row__select")!;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(el.values).toEqual(["x"]);
  });
});
