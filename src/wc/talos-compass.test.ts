import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installFrames, settle } from "../../test/dom/frames";
import { define } from "./register";
import { TalosCompass } from "./talos-compass";

define("talos-compass", TalosCompass);

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => frames.restore());

function mount(html: string): TalosCompass {
  document.body.innerHTML = html;
  return document.body.firstElementChild as TalosCompass;
}

describe("talos-compass needle", () => {
  test("the needle is one persistent node moved by its transform", async () => {
    const el = mount(`<talos-compass heading="10"></talos-compass>`);
    const group = el.shadowRoot!.querySelector(".needle")!;
    const head = group.querySelector(".head");
    expect(head).not.toBeNull();
    const t0 = group.getAttribute("transform");
    expect(t0).toContain("rotate(10");
    el.setAttribute("heading", "200");
    await settle();
    frames.flush(3);
    expect(group.querySelector(".head")).toBe(head);
    const t1 = group.getAttribute("transform");
    expect(t1).not.toBe(t0);
    frames.flush(500);
    expect(group.querySelector(".head")).toBe(head);
    expect(group.getAttribute("transform")).toContain("rotate(200");
    el.remove();
    expect(frames.pending).toBe(0);
  });
});

describe("talos-compass band", () => {
  test("off-target tolerance bands the needle", () => {
    const el = mount(`<talos-compass heading="50" target="10" warn="20" crit="40"></talos-compass>`);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_critical)");
  });

  test("toggling invert after connect flips the band", async () => {
    const el = mount(`<talos-compass heading="10" target="0" warn="20"></talos-compass>`);
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
    el.setAttribute("invert", "");
    await settle();
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_warning)");
    el.removeAttribute("invert");
    await settle();
    expect(el.style.getPropertyValue("--_c")).toBe("var(--_nominal)");
  });

  test("invert is an observed attribute", () => {
    expect(TalosCompass.observedAttributes).toContain("invert");
  });
});
