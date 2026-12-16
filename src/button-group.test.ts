import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./wc/index";

/**
 * .talos-button-group and .talos-split-button are CSS over existing parts; the
 * cut geometry is pixel-checked in test/visual (kit.html #grp-first, #grp-last).
 * Here: the rules exist as the docs describe, and a split button's two halves
 * act independently (the main press does not open the menu).
 */
const css = readFileSync(join(import.meta.dir, "talos.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("button group", () => {
  test("inner buttons are square, the last keeps the button cut, neighbours share a hairline", () => {
    expect(rule(".talos-button-group > * > .talos-button")).toMatch(/--_br:\s*0px/);
    expect(rule(".talos-button-group > :last-child > .talos-button")).toMatch(/--_br:\s*var\(--talos-chamfer-btn\)/);
    expect(rule(".talos-button-group > * + *")).toMatch(/margin-inline-start:\s*-1px/);
    expect(css).toMatch(/\.talos-button-group > \.talos-button:is\(:hover, :focus-visible, \[aria-pressed="true"\]\)/);
  });

  test("split button: the main action clicks without opening the menu; the toggle opens it", async () => {
    document.body.innerHTML = `
      <div class="talos-button-group talos-split-button" role="group" aria-label="Deploy">
        <button class="talos-button" id="main">Deploy</button>
        <talos-menu-button placement="bottom-end">
          <button slot="trigger" class="talos-button talos-split-button__toggle" id="toggle" aria-label="More deploy options">▾</button>
          <div class="talos-menu"><button class="talos-menu__item" data-value="staging">Deploy to staging</button></div>
        </talos-menu-button>
      </div>`;
    await new Promise((r) => setTimeout(r, 0));
    const mb = document.querySelector("talos-menu-button") as HTMLElement & { open: boolean };
    let mains = 0;
    document.getElementById("main")!.addEventListener("click", () => mains++);
    document.getElementById("main")!.click();
    expect(mains).toBe(1);
    expect(mb.open).toBe(false);
    const toggle = document.getElementById("toggle")!;
    expect(toggle.getAttribute("aria-haspopup")).toBe("menu");
    toggle.click();
    expect(mb.open).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(rule('.talos-split-button__toggle[aria-expanded="true"]')).toContain("--_edge");
  });
});
