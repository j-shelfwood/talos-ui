import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosCopy } from "./talos-copy";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const live = (el: HTMLElement) => el.querySelector("[data-talos-live]")!.textContent!.trim();

let written: string[] = [];
let refuse = false;
const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
beforeEach(() => {
  written = [];
  refuse = false;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (t: string) => (refuse ? Promise.reject(new Error("denied")) : void written.push(t)) },
  });
});
afterEach(() => {
  document.body.innerHTML = "";
  if (saved) Object.defineProperty(navigator, "clipboard", saved);
});

describe("<talos-copy>", () => {
  test("copies the enclosing .talos-code body, confirms with Copied and [data-copied], then resets", async () => {
    document.body.innerHTML = `
      <figure class="talos-code">
        <figcaption class="talos-code__bar">sh <talos-copy reset="20"><button class="talos-code__copy">Copy</button></talos-copy></figcaption>
        <pre class="talos-code__body"><code>bun run build</code></pre>
      </figure>`;
    const el = document.querySelector("talos-copy") as TalosCopy;
    const btn = el.querySelector("button")!;
    let done: unknown;
    el.addEventListener("talos:done", (e) => (done = (e as CustomEvent).detail.value));
    btn.click();
    await tick();
    expect(written).toEqual(["bun run build"]);
    expect(btn.textContent).toBe("Copied");
    expect(btn.hasAttribute("data-copied")).toBe(true);
    expect(live(el)).toBe("Copied");
    expect(done).toBe("bun run build");
    await tick(30);
    expect(btn.textContent).toBe("Copy");
    expect(btn.hasAttribute("data-copied")).toBe(false);
  });

  test("value wins; for reads an input's value or an element's text", async () => {
    document.body.innerHTML = `
      <input id="key" value="sk_123">
      <p id="note">hello <b>there</b></p>
      <talos-copy id="a" value="literal"><button>a</button></talos-copy>
      <talos-copy id="b" for="key"><button>b</button></talos-copy>
      <talos-copy id="c" for="note"><button>c</button></talos-copy>`;
    for (const id of ["a", "b", "c"]) document.querySelector<HTMLElement>(`#${id} button`)!.click();
    await tick();
    expect(written).toEqual(["literal", "sk_123", "hello there"]);
  });

  test("a refused clipboard write ends in Copy failed, announced; no text also fails", async () => {
    refuse = true;
    document.body.innerHTML = `<talos-copy value="x"><button>Copy</button></talos-copy><talos-copy id="empty"><button>Copy</button></talos-copy>`;
    const [el, empty] = [...document.querySelectorAll("talos-copy")] as TalosCopy[];
    el.querySelector("button")!.click();
    empty.querySelector("button")!.click();
    await tick();
    expect(el.state).toBe("failed");
    expect(el.querySelector("button")!.textContent).toBe("Copy failed");
    expect(live(el)).toBe("Copy failed");
    expect(el.querySelector("button")!.hasAttribute("data-copied")).toBe(false);
    expect(empty.state).toBe("failed");
  });
});
