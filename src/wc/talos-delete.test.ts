import { afterEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosDelete } from "./talos-delete";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const live = (el: HTMLElement) => el.querySelector("[data-talos-live]")!.textContent!.trim();

function mount(attrs = 'window="80"'): { el: TalosDelete; btn: HTMLButtonElement; events: string[] } {
  document.body.innerHTML = `<talos-delete ${attrs} locale="en"><button class="talos-button">Delete run</button></talos-delete>`;
  const el = document.querySelector("talos-delete") as TalosDelete;
  const events: string[] = [];
  for (const t of ["talos:delete", "talos:undo", "talos:commit"]) el.addEventListener(t, () => events.push(t));
  return { el, btn: el.querySelector("button")!, events };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("<talos-delete>", () => {
  test("a press opens the undo window; it runs out into talos:commit", async () => {
    const { el, btn, events } = mount('window="2000"');
    btn.click();
    expect(el.state).toBe("pending");
    expect(btn.dataset.state).toBe("pending");
    expect(btn.textContent).toBe("Undo 2s");
    expect(live(el)).toBe("Deleted. Press undo to restore.");
    expect(Number(el.style.getPropertyValue("--talos-progress"))).toBeGreaterThan(0.9);
    expect(events).toEqual(["talos:delete"]);
    el.commit();
    expect(el.state).toBe("done");
    expect(btn.textContent).toBe("Deleted");
    expect(events).toEqual(["talos:delete", "talos:commit"]);
    btn.click();
    expect(events.length).toBe(2);
  });

  test("the window elapses on its own", async () => {
    const { el, events } = mount('window="40"');
    el.querySelector("button")!.click();
    await tick(80);
    expect(el.state).toBe("done");
    expect(events).toEqual(["talos:delete", "talos:commit"]);
  });

  test("a second press inside the window undoes: idle label back, no commit ever", async () => {
    const { el, btn, events } = mount('window="40"');
    btn.click();
    btn.click();
    expect(el.state).toBe("idle");
    expect(btn.textContent).toBe("Delete run");
    expect(live(el)).toBe("Restored");
    expect(el.style.getPropertyValue("--talos-progress")).toBe("");
    await tick(80);
    expect(events).toEqual(["talos:delete", "talos:undo"]);
  });

  test("keyboard focus on the button holds the countdown; leaving resumes it", async () => {
    const { el, btn, events } = mount('window="40"');
    btn.click();
    btn.focus();
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick(80);
    expect(el.state).toBe("pending");
    btn.blur();
    btn.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await tick(80);
    expect(el.state).toBe("done");
    expect(events.at(-1)).toBe("talos:commit");
  });

  test("focus a mouse press leaves behind (not :focus-visible) does not hold the window", async () => {
    const { el, btn } = mount('window="40"');
    btn.click();
    btn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick(80);
    expect(el.state).toBe("done");
  });

  test("a pointer coming back over the button holds the countdown; leaving resumes it", async () => {
    const { el, btn } = mount('window="40"');
    btn.click();
    el.dispatchEvent(new PointerEvent("pointerenter"));
    await tick(80);
    expect(el.state).toBe("pending");
    el.dispatchEvent(new PointerEvent("pointerleave"));
    await tick(80);
    expect(el.state).toBe("done");
  });

  test("a cancelled talos:delete refuses the press; removal while pending never commits", async () => {
    const { el, btn, events } = mount('window="30"');
    const refuse = (e: Event) => e.preventDefault();
    el.addEventListener("talos:delete", refuse);
    btn.click();
    expect(el.state).toBe("idle");
    el.removeEventListener("talos:delete", refuse);
    btn.click();
    el.remove();
    await tick(60);
    expect(events).toEqual(["talos:delete", "talos:delete"]);
  });
});
