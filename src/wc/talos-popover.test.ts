import { afterEach, describe, expect, test } from "bun:test";
import { computePlacement, parsePlacement, sideOf } from "./place";

const VP = { width: 1000, height: 800 };
const base = { width: 200, height: 100, viewport: VP, gap: 8, margin: 8 };
const anchor = (left: number, top: number, w = 80, h = 24) => ({ left, top, right: left + w, bottom: top + h });

describe("computePlacement", () => {
  test("bottom-start sits under the anchor, start edges aligned", () => {
    expect(computePlacement({ ...base, anchor: anchor(100, 100), placement: "bottom-start" })).toEqual({ left: 100, top: 132, side: "bottom" });
  });

  test("bottom-end aligns the end edges", () => {
    expect(computePlacement({ ...base, anchor: anchor(400, 100), placement: "bottom-end" })).toEqual({ left: 280, top: 132, side: "bottom" });
  });

  test("flips to the top when the bottom has no room", () => {
    const r = computePlacement({ ...base, anchor: anchor(100, 740), placement: "bottom-start" });
    expect(r).toEqual({ left: 100, top: 632, side: "top" });
  });

  test("flips to the bottom when the top has no room", () => {
    expect(computePlacement({ ...base, anchor: anchor(100, 20), placement: "top-start" }).side).toBe("bottom");
  });

  test("tries the other alignment, then clamps, at the inline edge", () => {
    expect(computePlacement({ ...base, anchor: anchor(900, 100), placement: "bottom-start" }).left).toBe(780);
    const wide = computePlacement({ ...base, width: 990, anchor: anchor(900, 100), placement: "bottom-start" });
    expect(wide.left).toBe(8);
  });

  test("start and end sit beside the anchor and flip across it", () => {
    expect(computePlacement({ ...base, anchor: anchor(400, 100), placement: "end" })).toEqual({ left: 488, top: 100, side: "right" });
    expect(computePlacement({ ...base, anchor: anchor(400, 100), placement: "start" })).toEqual({ left: 192, top: 100, side: "left" });
    expect(computePlacement({ ...base, anchor: anchor(50, 100), placement: "start" }).side).toBe("right");
  });

  test("rtl mirrors start and end", () => {
    expect(computePlacement({ ...base, anchor: anchor(400, 100), placement: "start", rtl: true }).side).toBe("right");
    expect(computePlacement({ ...base, anchor: anchor(400, 100), placement: "bottom-start", rtl: true }).left).toBe(280);
  });

  test("unknown placement reads bottom-start; sideOf reads a laid-out box", () => {
    expect(parsePlacement("diagonal")).toBe("bottom-start");
    expect(parsePlacement("top-end")).toBe("top-end");
    expect(sideOf({ left: 0, top: 130, right: 100, bottom: 200 }, anchor(0, 100))).toBe("bottom");
    expect(sideOf({ left: 0, top: 0, right: 100, bottom: 92 }, anchor(0, 100))).toBe("top");
  });
});

describe("<talos-popover> element", async () => {
  const { define } = await import("./register");
  const { TalosPopover } = await import("./talos-popover");
  define("talos-popover", TalosPopover);
  type Pop = InstanceType<typeof TalosPopover>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (html = "") => {
    document.body.innerHTML = `
      <button id="t1">one</button>
      <talos-popover id="p1"><h3>Run 42</h3><p>detail</p><button id="inner">act</button></talos-popover>
      <button id="t2">two</button>
      <talos-popover id="p2" label="Second"><p>no heading</p></talos-popover>
      <p id="outside">elsewhere</p>${html}`;
    const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
    return { $, p1: $<Pop>("p1"), p2: $<Pop>("p2"), t1: $("t1"), t2: $("t2") };
  };
  const press = (el: Element) => el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
  const click = (el: Element) => {
    press(el);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
  };
  const esc = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const log = (el: Element) => {
    const events: string[] = [];
    el.addEventListener("talos:open", () => events.push("open"));
    el.addEventListener("talos:close", () => events.push("close"));
    return events;
  };

  test("binds the previous sibling as trigger with dialog aria", () => {
    const { p1, t1 } = mount();
    expect(p1.trigger).toBe(t1);
    expect(p1.getAttribute("role")).toBe("dialog");
    expect(t1.getAttribute("aria-haspopup")).toBe("dialog");
    expect(t1.getAttribute("aria-controls")).toBe("p1");
    expect(t1.getAttribute("aria-expanded")).toBe("false");
  });

  test("a trigger click opens, a second click closes, and both fire events", () => {
    const { p1, t1 } = mount();
    const events = log(p1);
    click(t1);
    expect(p1.open).toBe(true);
    expect(p1.hasAttribute("open")).toBe(true);
    expect(t1.getAttribute("aria-expanded")).toBe("true");
    click(t1);
    expect(p1.open).toBe(false);
    expect(t1.getAttribute("aria-expanded")).toBe("false");
    expect(events).toEqual(["open", "close"]);
  });

  test("a modified click does not toggle (open in a new tab stays possible)", () => {
    const { p1, t1 } = mount();
    t1.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
    expect(p1.open).toBe(false);
  });

  test("Esc closes and returns focus to the trigger", () => {
    const { p1, t1, $ } = mount();
    click(t1);
    $("inner").focus();
    expect(document.activeElement).toBe($("inner"));
    esc();
    expect(p1.open).toBe(false);
    expect(document.activeElement).toBe(t1);
  });

  test("a press outside closes; a press inside does not", () => {
    const { p1, t1, $ } = mount();
    click(t1);
    press($("inner"));
    expect(p1.open).toBe(true);
    press($("outside"));
    expect(p1.open).toBe(false);
  });

  test("only one is open at a time", () => {
    const { p1, p2, t1, t2 } = mount();
    const events = log(p1);
    click(t1);
    click(t2);
    expect(p1.open).toBe(false);
    expect(p2.open).toBe(true);
    expect(t1.getAttribute("aria-expanded")).toBe("false");
    expect(events).toEqual(["open", "close"]);
  });

  test("a popover nested in an open one keeps its parent open; Esc closes the inner first", () => {
    const { p1, $ } = mount();
    p1.insertAdjacentHTML("beforeend", `<talos-popover id="nested"><p>inner</p></talos-popover>`);
    const nested = $<Pop>("nested");
    p1.open = true;
    $("inner").click();
    expect(nested.trigger).toBe($<HTMLElement>("inner"));
    expect(nested.open).toBe(true);
    expect(p1.open).toBe(true);
    esc();
    expect(nested.open).toBe(false);
    expect(p1.open).toBe(true);
  });

  test("attribute and property stay in sync both ways", () => {
    const { p1, t1 } = mount();
    const events = log(p1);
    p1.setAttribute("open", "");
    expect(p1.open).toBe(true);
    expect(t1.getAttribute("aria-expanded")).toBe("true");
    p1.open = false;
    expect(p1.hasAttribute("open")).toBe(false);
    p1.open = true;
    expect(p1.getAttribute("open")).toBe("");
    p1.removeAttribute("open");
    expect(t1.getAttribute("aria-expanded")).toBe("false");
    expect(events).toEqual(["open", "close", "open", "close"]);
  });

  test("events are composed and bubble, carrying the trigger", () => {
    const { p1, t1 } = mount();
    let seen: CustomEvent | null = null;
    document.addEventListener("talos:open", (e) => (seen = e as CustomEvent), { once: true });
    p1.open = true;
    expect(seen).not.toBeNull();
    expect(seen!.composed).toBe(true);
    expect(seen!.bubbles).toBe(true);
    expect(seen!.detail.trigger).toBe(t1);
  });

  test("names the dialog by its heading, else by label", () => {
    const { p1, p2 } = mount();
    p1.open = true;
    const heading = p1.querySelector("h3")!;
    expect(p1.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(heading.id).not.toBe("");
    p2.open = true;
    expect(p2.hasAttribute("aria-labelledby")).toBe(false);
    expect(p2.getAttribute("aria-label")).toBe("Second");
  });

  test("anchor binds by id and rebinding releases the old trigger", () => {
    const { $ } = mount(`<button id="near">near</button><a id="far" href="#x">far</a><talos-popover id="p3" anchor="near"><p>x</p></talos-popover>`);
    const p3 = $<Pop>("p3");
    expect(p3.trigger).toBe($<HTMLElement>("near"));
    p3.setAttribute("anchor", "far");
    expect(p3.trigger).toBe($<HTMLElement>("far"));
    expect($("far").getAttribute("aria-controls")).toBe("p3");
    expect($("near").hasAttribute("aria-controls")).toBe(false);
    expect($("near").hasAttribute("aria-expanded")).toBe(false);
  });

  test("an anchor target inserted after the popover binds in the same task", async () => {
    const { $ } = mount();
    document.body.insertAdjacentHTML("beforeend", `<talos-popover id="p3" anchor="late"><p>x</p></talos-popover>`);
    document.body.insertAdjacentHTML("beforeend", `<button id="late">late</button>`);
    await Promise.resolve();
    expect($<Pop>("p3").trigger).toBe($<HTMLElement>("late"));
    $("late").click();
    expect($<Pop>("p3").open).toBe(true);
  });

  test("a press that never became a click does not skew the next keyboard toggle", () => {
    const { p1, t1 } = mount();
    p1.open = true;
    press(t1); // pointer dragged off: no click follows
    t1.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
    expect(p1.open).toBe(false);
  });

  test("a link trigger opens without navigating", () => {
    const { $ } = mount(`<a id="far" href="#nav">far</a><talos-popover id="p3"><p>x</p></talos-popover>`);
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    $("far").dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect($<Pop>("p3").open).toBe(true);
  });

  test("hover trigger opens after the delay and closes on leave", async () => {
    const { $ } = mount(`<span id="h" tabindex="0">hover</span><talos-popover id="p3" trigger="hover" delay="5"><p>x</p></talos-popover>`);
    const p3 = $<Pop>("p3");
    $("h").dispatchEvent(new PointerEvent("pointerenter"));
    expect(p3.open).toBe(false);
    await Bun.sleep(20);
    expect(p3.open).toBe(true);
    $("h").dispatchEvent(new PointerEvent("pointerleave"));
    p3.dispatchEvent(new PointerEvent("pointerenter"));
    await Bun.sleep(20);
    expect(p3.open).toBe(true);
    p3.dispatchEvent(new PointerEvent("pointerleave"));
    await Bun.sleep(20);
    expect(p3.open).toBe(false);
  });

  test("hover trigger: Esc returns focus without reopening", () => {
    const { $ } = mount(`<span id="h" tabindex="0">hover</span><talos-popover id="p3" trigger="hover"><p>x</p></talos-popover>`);
    const p3 = $<Pop>("p3");
    $("h").focus();
    expect(p3.open).toBe(true);
    esc();
    expect(p3.open).toBe(false);
    expect(document.activeElement).toBe($("h"));
  });

  test("hover trigger opened by focus closes when focus leaves trigger and popover", () => {
    const { $ } = mount(`<span id="h" tabindex="0">hover</span><talos-popover id="p3" trigger="hover"><button id="in3">in</button></talos-popover><button id="after">after</button>`);
    const p3 = $<Pop>("p3");
    $("h").focus();
    expect(p3.open).toBe(true);
    $("in3").focus();
    expect(p3.open).toBe(true);
    $("after").focus();
    expect(p3.open).toBe(false);
    $("h").focus();
    expect(p3.open).toBe(true);
    $("after").focus();
    expect(p3.open).toBe(false);
  });

  test("a click-trigger popover does not close on focusout", () => {
    const { p1, t1, $ } = mount();
    click(t1);
    expect(p1.open).toBe(true);
    $("outside").setAttribute("tabindex", "0");
    $("outside").focus();
    expect(p1.open).toBe(true);
  });

  test("a label change while open renames the dialog", () => {
    const { p2, t2 } = mount();
    click(t2);
    expect(p2.getAttribute("aria-label")).toBe("Second");
    p2.setAttribute("label", "Renamed");
    expect(p2.getAttribute("aria-label")).toBe("Renamed");
  });

  test("delay is observed and read at each hover, so a later change applies to the next hover", async () => {
    expect(TalosPopover.observedAttributes).toContain("delay");
    const { $ } = mount(`<span id="h" tabindex="0">hover</span><talos-popover id="p3" trigger="hover" delay="500"><p>x</p></talos-popover>`);
    const p3 = $<Pop>("p3");
    p3.setAttribute("delay", "5");
    $("h").dispatchEvent(new PointerEvent("pointerenter"));
    await Bun.sleep(20);
    expect(p3.open).toBe(true);
  });

  test("open before connect shows on connect; disconnect closes and releases the trigger", () => {
    const { p1, t1 } = mount();
    p1.remove();
    expect(t1.hasAttribute("aria-controls")).toBe(false);
    const p = document.createElement("talos-popover") as Pop;
    p.setAttribute("open", "");
    t1.after(p);
    expect(t1.getAttribute("aria-expanded")).toBe("true");
    expect(p.getAttribute("data-side")).not.toBeNull();
  });

  test("open set as a property before upgrade still opens", () => {
    const { t1 } = mount();
    const p = document.createElement("talos-popover") as Pop;
    // what a pre-define() assignment leaves: an own data property shadowing the class setter
    Object.defineProperty(p, "open", { value: true, writable: true, configurable: true, enumerable: true });
    t1.after(p);
    expect(Object.prototype.hasOwnProperty.call(p, "open")).toBe(false);
    expect(p.hasAttribute("open")).toBe(true);
    expect(t1.getAttribute("aria-expanded")).toBe("true");
  });

  test("uses the native popover API when the browser has it", () => {
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
    const calls: string[] = [];
    proto.showPopover = function (this: HTMLElement) {
      calls.push(`show:${this.id}`);
    };
    proto.hidePopover = function (this: HTMLElement) {
      calls.push(`hide:${this.id}`);
    };
    try {
      const { p1, t1 } = mount();
      expect(p1.getAttribute("popover")).toBe("auto");
      click(t1);
      expect(calls).toEqual(["show:p1"]);
      // light dismiss: the browser hides it and fires toggle
      const toggle = new Event("toggle") as Event & { newState: string };
      toggle.newState = "closed";
      p1.dispatchEvent(toggle);
      expect(p1.open).toBe(false);
      expect(t1.getAttribute("aria-expanded")).toBe("false");
    } finally {
      delete proto.showPopover;
      delete proto.hidePopover;
    }
  });

  test("the panel draws the chamfer cut; z-index rides the popover token", () => {
    const { p1 } = mount();
    const css = p1.shadowRoot!.querySelector("style")!.textContent!;
    expect(css).toContain("var(--talos-z-popover");
    expect(css).toMatch(/clip-path:\s*polygon\(/);
    expect(p1.shadowRoot!.querySelector('[part="panel"]')).not.toBeNull();
    expect(p1.shadowRoot!.querySelector('[part="arrow"]')).not.toBeNull();
  });
});
