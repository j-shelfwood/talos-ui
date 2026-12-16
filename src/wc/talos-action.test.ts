import { afterEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosAction, ActionDetail } from "./talos-action";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

function mount(html: string): TalosAction {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosAction;
}
const live = (el: HTMLElement) => el.querySelector("[data-talos-live]")!.textContent!.trim();
const label = (el: HTMLElement) => el.querySelector("button")!.textContent!.replace(/\s+/g, " ").trim();

afterEach(() => {
  document.body.innerHTML = "";
});

describe("<talos-action>", () => {
  test("idle → busy → done, label and announcement follow, then it resets to idle", async () => {
    const el = mount(`<talos-action busy-label="Saving" done-label="Saved" reset="20"><button class="talos-button">Save</button></talos-action>`);
    let settle!: () => void;
    const events: string[] = [];
    el.addEventListener("talos:action", (e) => (e as CustomEvent<ActionDetail>).detail.waitUntil(new Promise<void>((r) => (settle = r))));
    el.addEventListener("talos:done", () => events.push("done"));
    expect(el.querySelector("[data-talos-live]")?.getAttribute("role")).toBe("status");

    el.querySelector("button")!.click();
    expect(el.state).toBe("busy");
    expect(label(el)).toBe("Saving");
    expect(live(el)).toBe("Saving");
    expect(el.querySelector("button")!.dataset.state).toBe("busy");

    settle();
    await tick();
    expect(el.state).toBe("done");
    expect(label(el)).toBe("Saved");
    expect(live(el)).toBe("Saved");
    expect(events).toEqual(["done"]);

    await tick(30);
    expect(el.state).toBe("idle");
    expect(el.hasAttribute("state")).toBe(false);
    expect(label(el)).toBe("Save");
  });

  test("a rejected promise ends in failed with the failed label", async () => {
    const el = mount(`<talos-action failed-label="Save failed" reset="0"><button>Save</button></talos-action>`);
    const errors: unknown[] = [];
    el.addEventListener("talos:action", (e) => (e as CustomEvent<ActionDetail>).detail.waitUntil(Promise.reject(new Error("503"))));
    el.addEventListener("talos:failed", (e) => errors.push((e as CustomEvent).detail.error));
    el.querySelector("button")!.click();
    await tick();
    expect(el.state).toBe("failed");
    expect(label(el)).toBe("Save failed");
    expect(live(el)).toBe("Save failed");
    expect((errors[0] as Error).message).toBe("503");
    await tick(10);
    expect(el.state).toBe("failed"); // reset=0 keeps it
  });

  test("a press while busy starts no second run", async () => {
    const el = mount(`<talos-action><button>Go</button></talos-action>`);
    let runs = 0;
    el.addEventListener("talos:action", (e) => {
      runs++;
      (e as CustomEvent<ActionDetail>).detail.waitUntil(new Promise(() => {}));
    });
    el.querySelector("button")!.click();
    el.querySelector("button")!.click();
    expect(runs).toBe(1);
  });

  test("progress fills the host variable and the {progress} placeholder", async () => {
    const el = mount(`<talos-action busy-label="Uploading {progress}" locale="en"><button>Upload</button></talos-action>`);
    let detail!: ActionDetail;
    let settle!: () => void;
    el.addEventListener("talos:action", (e) => {
      detail = (e as CustomEvent<ActionDetail>).detail;
      detail.waitUntil(new Promise<void>((r) => (settle = r)));
    });
    el.querySelector("button")!.click();
    detail.progress(0.42);
    expect(el.style.getPropertyValue("--talos-progress")).toBe("0.42");
    expect(label(el)).toBe("Uploading 42%");
    detail.progress(7);
    expect(el.style.getPropertyValue("--talos-progress")).toBe("1");
    settle();
    await tick();
    expect(el.style.getPropertyValue("--talos-progress")).toBe("");
  });

  test("without waitUntil the state is the server's: setting the attribute drives label and announcement", () => {
    const el = mount(`<talos-action done-label="Updated"><button><span class="talos-action__icon" aria-hidden="true">↻</span><span class="talos-button__label">Refresh</span></button></talos-action>`);
    el.querySelector("button")!.click();
    expect(el.state).toBe("idle");
    el.setAttribute("state", "done");
    expect(el.querySelector(".talos-button__label")!.textContent).toBe("Updated");
    expect(el.querySelector(".talos-action__icon")!.textContent).toBe("↻");
    expect(live(el)).toBe("Updated");
  });

  test("the icon of a bare button survives the label swap", () => {
    const el = mount(`<talos-action done-label="Updated"><button><svg></svg> Refresh</button></talos-action>`);
    el.state = "done";
    expect(el.querySelector("svg")).not.toBeNull();
    expect(label(el)).toBe("Updated");
  });

  test("a cancelled talos:action does nothing; a disabled button does not run", () => {
    const el = mount(`<talos-action><button>Go</button></talos-action>`);
    let fired = 0;
    el.addEventListener("talos:action", (e) => {
      fired++;
      e.preventDefault();
    });
    el.querySelector("button")!.click();
    expect(el.state).toBe("idle");
    el.querySelector("button")!.disabled = true;
    el.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(fired).toBe(1);
  });
});
