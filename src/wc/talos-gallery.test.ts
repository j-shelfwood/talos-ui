import { afterEach, describe, expect, test } from "bun:test";
import "./register/talos-gallery";
import type { TalosGallery } from "./talos-gallery";
import type { TalosPictureViewer } from "./talos-picture-viewer";

describe("<talos-gallery>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = () => {
    document.body.innerHTML = `<talos-gallery label="Arrays">
      <a href="data:image/svg+xml,a-full"><img src="data:image/svg+xml,a" alt="Array A"></a>
      <img src="data:image/svg+xml,b" data-full="data:image/svg+xml,b-full" data-caption="Array B, 04:12" alt="Array B">
      <img src="data:image/svg+xml,c" alt="Array C">
      <img src="data:image/svg+xml,d" alt="Array D">
    </talos-gallery>`;
    const el = document.querySelector("talos-gallery") as TalosGallery;
    const tiles = [...el.children] as HTMLElement[];
    // Two columns: tiles 0 and 1 share the first row.
    tiles.forEach((t, i) => Object.defineProperty(t, "offsetTop", { value: Math.floor(i / 2) * 100, configurable: true }));
    const viewer = el.shadowRoot!.querySelector("talos-picture-viewer") as TalosPictureViewer;
    const key = (target: HTMLElement, k: string) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    return { el, tiles, viewer, key };
  };

  test("each child is a picture: the large source from href, data-full or src; the caption from data-caption or alt", () => {
    const { el } = mount();
    expect(el.pictures).toEqual([
      { src: "data:image/svg+xml,a-full", alt: "Array A", caption: "Array A" },
      { src: "data:image/svg+xml,b-full", alt: "Array B", caption: "Array B, 04:12" },
      { src: "data:image/svg+xml,c", alt: "Array C", caption: "Array C" },
      { src: "data:image/svg+xml,d", alt: "Array D", caption: "Array D" },
    ]);
  });

  test("one tab stop; thumbnails announce as buttons opening a dialog, numbered in the set", () => {
    const { tiles, el } = mount();
    expect(tiles.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(tiles[0].getAttribute("role")).toBeNull();
    expect(tiles[1].getAttribute("role")).toBe("button");
    expect(tiles[1].getAttribute("aria-haspopup")).toBe("dialog");
    expect(tiles[2].getAttribute("aria-label")).toBe("Array C, 3 of 4");
    expect(el.shadowRoot!.querySelector('[part="grid"]')!.getAttribute("aria-label")).toBe("Arrays");
  });

  test("arrows move between thumbnails by column and row; Home/End jump", () => {
    const { tiles, key } = mount();
    tiles[0].focus();
    key(tiles[0], "ArrowRight");
    expect(document.activeElement).toBe(tiles[1]);
    key(tiles[1], "ArrowDown");
    expect(document.activeElement).toBe(tiles[3]);
    key(tiles[3], "ArrowUp");
    expect(document.activeElement).toBe(tiles[1]);
    key(tiles[1], "End");
    expect(document.activeElement).toBe(tiles[3]);
    expect(tiles.map((t) => t.tabIndex)).toEqual([-1, -1, -1, 0]);
    key(tiles[3], "Home");
    expect(document.activeElement).toBe(tiles[0]);
  });

  test("a click opens the viewer at that picture; Enter does too; closing focuses the thumbnail last shown", () => {
    const { el, tiles, viewer, key } = mount();
    const opened: number[] = [];
    el.addEventListener("talos:open", (e) => opened.push((e as CustomEvent).detail.index));
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    tiles[0].querySelector("img")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(viewer.open).toBe(true);
    expect(viewer.index).toBe(0);
    expect(viewer.items[0].src).toBe("data:image/svg+xml,a-full");
    viewer.next();
    viewer.next();
    el.close();
    expect(document.activeElement).toBe(tiles[2]);
    key(tiles[2], "Enter");
    expect(viewer.open).toBe(true);
    expect(viewer.index).toBe(2);
    expect(opened).toEqual([0, 2]);
  });
});
