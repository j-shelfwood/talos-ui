import { afterEach, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosCarousel } from "./talos-carousel";
import { TalosPreviewRail } from "./talos-preview-rail";

define("talos-carousel", TalosCarousel);
define("talos-preview-rail", TalosPreviewRail);

describe("<talos-preview-rail>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = () => {
    document.body.innerHTML = `
      <talos-carousel id="c" label="Stations">
        <article data-label="Goonhilly"><img src="data:image/svg+xml,g" alt=""></article>
        <article><h3>Kourou</h3><p>French Guiana</p></article>
        <article>Svalbard ground station</article>
      </talos-carousel>
      <talos-preview-rail for="c" label="Jump to station"></talos-preview-rail>`;
    const carousel = document.querySelector("talos-carousel") as TalosCarousel;
    const rail = document.querySelector("talos-preview-rail") as TalosPreviewRail;
    const $ = (p: string) => rail.shadowRoot!.querySelector<HTMLElement>(`[part="${p}"]`)!;
    const ticks = () => [...rail.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="tick"]')];
    const events: string[] = [];
    for (const t of ["talos:select", "talos:hover"]) rail.addEventListener(t, (e) => events.push(`${t} ${(e as CustomEvent).detail.index}`));
    return { carousel, rail, $, ticks, events };
  };

  test("one tick per item of the target, labelled from data-label, a heading or the text; the picture from the first img", () => {
    const { rail, ticks, $ } = mount();
    expect(rail.items).toEqual([
      { label: "Goonhilly", src: "data:image/svg+xml,g" },
      { label: "Kourou" },
      { label: "Svalbard ground station" },
    ]);
    expect(ticks().map((t) => t.getAttribute("aria-label"))).toEqual(["Goonhilly, 1 of 3", "Kourou, 2 of 3", "Svalbard ground station, 3 of 3"]);
    expect(ticks().map((t) => t.getAttribute("aria-current"))).toEqual(["true", "false", "false"]);
    expect(ticks().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect($("rail").getAttribute("role")).toBe("toolbar");
    expect($("rail").getAttribute("aria-label")).toBe("Jump to station");
  });

  test("focus previews; arrows move the preview; Enter jumps the carousel; Escape hides the preview", () => {
    const { rail, ticks, $, carousel, events } = mount();
    ticks()[0].focus();
    expect($("preview").hidden).toBe(false);
    expect($("preview-label").textContent).toBe("Goonhilly");
    expect(($("preview-image") as HTMLImageElement).hidden).toBe(false);
    ticks()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(rail.shadowRoot!.activeElement).toBe(ticks()[1]);
    expect($("preview-label").textContent).toBe("Kourou");
    expect(($("preview-image") as HTMLImageElement).hidden).toBe(true);
    ticks()[1].click();
    expect(carousel.index).toBe(1);
    expect(rail.current).toBe(1);
    ticks()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect($("preview").hidden).toBe(true);
    expect(events).toEqual(["talos:hover 0", "talos:hover 1", "talos:select 1", "talos:hover null"]);
  });

  test("the rail follows the carousel when it moves on its own", () => {
    const { carousel, rail, ticks } = mount();
    carousel.goTo(2);
    expect(rail.current).toBe(2);
    expect(ticks()[2].getAttribute("aria-current")).toBe("true");
  });

  test("the pointer scrubs: the tick under it previews; leaving hides it", () => {
    const { rail, $ } = mount();
    $("rail").getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 28, right: 300, bottom: 28, x: 0, y: 0, toJSON() {} });
    $("rail").dispatchEvent(new PointerEvent("pointermove", { clientX: 250, bubbles: true }));
    expect($("preview-label").textContent).toBe("Svalbard ground station");
    $("rail").dispatchEvent(new PointerEvent("pointerleave"));
    expect($("preview").hidden).toBe(true);
    expect(rail.current).toBe(0);
  });

  test("items set directly drive a rail with no target; thumbs paint the pictures", () => {
    document.body.innerHTML = `<talos-preview-rail thumbs></talos-preview-rail>`;
    const rail = document.querySelector("talos-preview-rail") as TalosPreviewRail;
    rail.items = [{ label: "T+0", src: "data:image/svg+xml,a" }, { label: "T+10" }];
    const ticks = [...rail.shadowRoot!.querySelectorAll<HTMLElement>('[part="tick"]')];
    expect(ticks.length).toBe(2);
    expect(ticks[0].style.getPropertyValue("--_thumb")).toBe('url("data:image/svg+xml,a")');
    let selected = -1;
    rail.addEventListener("talos:select", (e) => (selected = (e as CustomEvent).detail.index));
    rail.jump(1);
    expect(selected).toBe(1);
  });
});
