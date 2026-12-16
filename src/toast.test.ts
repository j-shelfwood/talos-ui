import { afterEach, describe, expect, test } from "bun:test";
import { dismissAllToasts, toast } from "./toast";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const region = () => document.querySelector(".talos-toast-region") as HTMLElement;
const titles = () => [...region().querySelectorAll(".talos-toast:not([data-leaving]) .talos-toast__title")].map((e) => e.textContent);

afterEach(() => {
  dismissAllToasts();
  document.body.innerHTML = "";
});

describe("toast()", () => {
  test("shows a toast in a polite, labelled region (created when the page has none), from text only", () => {
    const t = toast({ title: "<b>Saved</b>", body: "Run 42 archived.", tone: "nominal" });
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().getAttribute("aria-label")).toBe("Notifications");
    expect(t.element.parentElement).toBe(region());
    expect(t.element.querySelector(".talos-toast__title")!.textContent).toBe("<b>Saved</b>");
    expect(t.element.querySelector("b")).toBeNull();
    expect(t.element.classList.contains("talos-toast--nominal")).toBe(true);
    expect(t.element.querySelector(".talos-toast__icon")!.textContent).toBe("✓");
    expect(t.element.hasAttribute("role")).toBe(false);
    expect(t.element.querySelector(".talos-toast__close")!.getAttribute("aria-label")).toBe("Dismiss");
  });

  test("uses the page's own region; a critical toast is an alert", () => {
    document.body.innerHTML = `<div class="talos-toast-region" id="mine"></div>`;
    const t = toast({ title: "Deploy failed", tone: "critical" });
    expect(t.element.parentElement!.id).toBe("mine");
    expect(t.element.getAttribute("role")).toBe("alert");
    expect(t.element.querySelector(".talos-toast__icon")!.textContent).toBe("■");
  });

  test("dismisses itself after duration; hover holds the timer, leaving resumes it", async () => {
    const a = toast({ title: "a", duration: 30 });
    const b = toast({ title: "b", duration: 30 });
    b.element.dispatchEvent(new PointerEvent("pointerenter"));
    expect(await a.closed).toBe("timeout");
    await tick(50);
    expect(a.element.isConnected).toBe(false);
    expect(b.element.isConnected).toBe(true);
    b.element.dispatchEvent(new PointerEvent("pointerleave"));
    expect(await b.closed).toBe("timeout");
  });

  test("focus in a toast holds its timer; focus leaving resumes it", async () => {
    const t = toast({ title: "a", duration: 30, action: { label: "Undo", onClick: () => {} } });
    const action = t.element.querySelector<HTMLButtonElement>(".talos-toast__action")!;
    action.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick(60);
    expect(t.element.isConnected).toBe(true);
    action.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(await t.closed).toBe("timeout");
  });

  test("close button, Esc and the action dismiss with their reason; talos:open and talos:close fire", async () => {
    const events: string[] = [];
    document.addEventListener("talos:open", () => events.push("open"), { once: true });
    const a = toast({ title: "a", duration: 0 });
    a.element.addEventListener("talos:close", (e) => events.push(`close:${(e as CustomEvent).detail.reason}`));
    a.element.querySelector<HTMLButtonElement>(".talos-toast__close")!.click();
    expect(await a.closed).toBe("dismiss");
    expect(events).toEqual(["open", "close:dismiss"]);

    const b = toast({ title: "b", duration: 0 });
    b.element.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(await b.closed).toBe("dismiss");

    let undone = 0;
    const c = toast({ title: "c", duration: 0, action: { label: "Undo", onClick: () => undone++ } });
    c.element.querySelector<HTMLButtonElement>(".talos-toast__action")!.click();
    expect(await c.closed).toBe("action");
    expect(undone).toBe(1);
  });

  test("keeps at most max on screen; the next waits and enters when one leaves", async () => {
    const shown = ["1", "2", "3", "4"].map((title) => toast({ title, duration: 0, max: 3 }));
    expect(titles()).toEqual(["1", "2", "3"]);
    expect(shown[3].element.isConnected).toBe(false);
    shown[0].dismiss();
    await tick(5);
    expect(titles()).toEqual(["2", "3", "4"]);
    shown[3].dismiss();
    expect(await shown[3].closed).toBe("api");
  });

  test("a waiting toast dismissed in the queue never shows", async () => {
    const shown = ["1", "2"].map((title) => toast({ title, duration: 0, max: 1 }));
    shown[1].dismiss();
    shown[0].dismiss();
    await tick(5);
    expect(shown[1].element.isConnected).toBe(false);
    expect(await shown[1].closed).toBe("api");
  });
});
