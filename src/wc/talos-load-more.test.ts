import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * A controllable IntersectionObserver. Like the real one it reports only a
 * change of visibility, or the current state after a fresh observe():
 * `fire(true)` scrolls the observed elements into view.
 */
const observers: { cb: IntersectionObserverCallback; targets: Element[]; init?: IntersectionObserverInit; last?: boolean }[] = [];
const savedIO = globalThis.IntersectionObserver;
beforeAll(() => {
  globalThis.IntersectionObserver = class {
    private rec: (typeof observers)[number];
    constructor(cb: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      this.rec = { cb, targets: [], init };
      observers.push(this.rec);
    }
    observe(t: Element) { this.rec.targets.push(t); this.rec.last = undefined; }
    unobserve() {}
    disconnect() { this.rec.targets = []; }
    takeRecords() { return []; }
  } as unknown as typeof IntersectionObserver;
});
afterAll(() => {
  globalThis.IntersectionObserver = savedIO;
});
const fire = (visible: boolean) => {
  for (const o of [...observers]) {
    if (!o.targets.length || o.last === visible) continue;
    o.last = visible;
    o.cb(o.targets.map((target) => ({ target, isIntersecting: visible }) as IntersectionObserverEntry), {} as IntersectionObserver);
  }
};

describe("<talos-load-more>", async () => {
  const { define } = await import("./register");
  const { TalosLoadMore } = await import("./talos-load-more");
  define("talos-load-more", TalosLoadMore);
  type L = InstanceType<typeof TalosLoadMore>;

  afterEach(() => {
    document.body.innerHTML = "";
    observers.length = 0;
  });

  const item = (n: number) => `<li class="talos-list-row"><a class="talos-list-row__link" href="#${n}">Run ${n}</a></li>`;

  const mount = async (attrs = `for="runs"`, perPage = 2) => {
    document.body.innerHTML = `<ul id="runs" class="talos-list">${item(1)}${item(2)}</ul>
      <talos-load-more ${attrs}><button class="talos-button">Load more</button></talos-load-more>`;
    await tick();
    const el = document.querySelector("talos-load-more") as L;
    const button = el.querySelector("button")!;
    const list = document.getElementById("runs")!;
    const live = () => el.querySelector("[data-talos-live]")!.textContent!.trim();
    let release!: () => void;
    let loads = 0;
    el.addEventListener("talos:action", (e) => {
      loads++;
      (e as CustomEvent).detail.waitUntil(
        new Promise<void>((r) => (release = r)).then(() => {
          const start = list.children.length + 1;
          list.insertAdjacentHTML("beforeend", Array.from({ length: perPage }, (_, i) => item(start + i)).join(""));
        }),
      );
    });
    const loaded: unknown[] = [];
    el.addEventListener("talos:load", (e) => loaded.push((e as CustomEvent).detail.count));
    return { el, button, list, live, loaded, release: async () => { release(); await tick(); }, loads: () => loads };
  };

  test("a press shows the busy label, then focuses the first new item and announces the count", async () => {
    const { el, button, list, live, loaded, release } = await mount();
    button.focus();
    button.click();
    expect(el.state).toBe("busy");
    expect(button.textContent).toBe("Loading");
    button.click();
    await release();
    expect(list.children.length).toBe(4);
    expect(document.activeElement).toBe(list.children[2].querySelector("a"));
    expect(live()).toBe("2 more loaded");
    expect(loaded).toEqual([2]);
    expect(button.textContent).toBe("Load more");
  });

  test("an item with nothing focusable inside takes focus itself", async () => {
    document.body.innerHTML = `<ol id="feed"><li>one</li></ol><talos-load-more for="feed"><button>More</button></talos-load-more>`;
    await tick();
    const el = document.querySelector("talos-load-more") as L;
    const list = document.getElementById("feed")!;
    el.addEventListener("talos:action", (e) => (e as CustomEvent).detail.waitUntil(Promise.resolve().then(() => list.insertAdjacentHTML("beforeend", "<li>two</li>"))));
    el.querySelector("button")!.click();
    await tick();
    expect(document.activeElement).toBe(list.children[1]);
    expect(list.children[1].getAttribute("tabindex")).toBe("-1");
  });

  test("without for, the previous sibling is the list; added-label is the template", async () => {
    const { el, live, release, button } = await mount(`added-label="{count} nieuwe runs"`);
    expect(el.list?.id).toBe("runs");
    button.click();
    await release();
    expect(live()).toBe("2 nieuwe runs");
  });

  test("auto loads when the button scrolls into view, keeps focus where it was, and re-arms", async () => {
    const { el, list, release, loads } = await mount(`for="runs" auto margin="50px"`);
    expect(observers.at(-1)!.init?.rootMargin).toBe("50px");
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    fire(false);
    expect(loads()).toBe(0);
    fire(true);
    expect(loads()).toBe(1);
    expect(el.state).toBe("busy");
    fire(true);
    expect(loads()).toBe(1);
    await release();
    expect(list.children.length).toBe(4);
    expect(document.activeElement).toBe(outside);
    fire(true);
    expect(loads()).toBe(2);
  });

  test("an auto load that brings nothing does not re-arm; complete stops loading", async () => {
    const { el, release, loads, button } = await mount(`for="runs" auto`, 0);
    fire(true);
    await release();
    fire(true);
    expect(loads()).toBe(1);
    el.complete = true;
    button.click();
    expect(loads()).toBe(1);
    expect(el.state).not.toBe("busy");
  });

  test("after a failed auto load, a press still moves focus to the first new item", async () => {
    document.body.innerHTML = `<ul id="runs">${item(1)}</ul><talos-load-more for="runs" auto><button>More</button></talos-load-more>`;
    await tick();
    const el = document.querySelector("talos-load-more") as L;
    const list = document.getElementById("runs")!;
    let fail = true;
    el.addEventListener("talos:action", (e) =>
      (e as CustomEvent).detail.waitUntil(fail ? Promise.reject(new Error("offline")) : Promise.resolve().then(() => list.insertAdjacentHTML("beforeend", item(2)))),
    );
    fire(true);
    await tick();
    expect(el.state).toBe("failed");
    fail = false;
    el.querySelector("button")!.click();
    await tick();
    expect(document.activeElement).toBe(list.children[1].querySelector("a"));
  });
});
