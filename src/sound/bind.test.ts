import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { bindSounds } from "./bind";
import { SoundKit } from "./kit";
import type { CueName } from "./cues";
import { memoryStorage } from "./test-audio";

/** A kit whose play() records the cue instead of sounding it. */
function recordingKit() {
  const played: CueName[] = [];
  const kit = new SoundKit({ context: () => null, storage: memoryStorage() });
  kit.enabled = true;
  kit.play = (name: CueName) => {
    played.push(name);
    return true;
  };
  return { kit, played };
}

let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => host.remove());

describe("bindSounds markup", () => {
  test("a marked element plays its cue on click; unmarked and unknown names stay silent", () => {
    const { kit, played } = recordingKit();
    host.innerHTML = `<button data-talos-sound="send"><span>Send</span></button><button>plain</button><button data-talos-sound="nope">x</button>`;
    const off = bindSounds(kit, host);
    host.querySelector("span")!.click();
    (host.children[1] as HTMLElement).click();
    (host.children[2] as HTMLElement).click();
    expect(played).toEqual(["send"]);
    off();
    host.querySelector("span")!.click();
    expect(played).toEqual(["send"]);
  });

  test("toggle plays on or off by the control's state after the press", () => {
    const { kit, played } = recordingKit();
    host.innerHTML = `<input type="checkbox" data-talos-sound="toggle"><button aria-pressed="false" data-talos-sound="toggle">b</button>`;
    bindSounds(kit, host);
    const box = host.querySelector("input")!;
    box.click();
    box.click();
    const btn = host.querySelector("button")!;
    btn.addEventListener("click", () => btn.setAttribute("aria-pressed", String(btn.getAttribute("aria-pressed") !== "true")));
    btn.click();
    expect(played).toEqual(["toggle-on", "toggle-off", "toggle-on"]);
  });

  test("type plays per input event; fields play other cues on change, not click", () => {
    const { kit, played } = recordingKit();
    host.innerHTML = `<input data-talos-sound="type"><select data-talos-sound="select"><option>a</option><option>b</option></select>`;
    bindSounds(kit, host);
    const input = host.querySelector("input")!;
    input.click();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const select = host.querySelector("select")!;
    select.click();
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(played).toEqual(["type", "type", "select"]);
  });

  test("drag plays lift on dragstart and drop on dragend", () => {
    const { kit, played } = recordingKit();
    host.innerHTML = `<li draggable="true" data-talos-sound="drag">item</li>`;
    bindSounds(kit, host);
    const li = host.querySelector("li")!;
    li.click();
    li.dispatchEvent(new Event("dragstart", { bubbles: true }));
    li.dispatchEvent(new Event("dragend", { bubbles: true }));
    expect(played).toEqual(["lift", "drop"]);
  });
});

describe("bindSounds events", () => {
  const fire = (el: Element, type: string, detail: unknown = {}) => el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));

  test("off by default: talos events play nothing", () => {
    const { kit, played } = recordingKit();
    bindSounds(kit, host);
    fire(host, "talos:open");
    expect(played).toEqual([]);
  });

  test("events: true maps talos events to cues, talos:change with checked to the toggle pair", () => {
    const { kit, played } = recordingKit();
    bindSounds(kit, host, { events: true });
    const el = document.createElement("span");
    host.append(el);
    for (const t of ["talos:open", "talos:close", "talos:select", "talos:confirm", "talos:cancel", "talos:delete", "talos:done", "talos:failed", "talos:complete", "talos:change"]) fire(el, t);
    fire(el, "talos:change", { checked: true });
    fire(el, "talos:change", { checked: false });
    expect(played).toEqual(["open", "close", "select", "hold-finish", "hold-cancel", "delete", "success", "error", "success", "click", "toggle-on", "toggle-off"]);
  });

  test("a map overrides and extends; none and the sound toggle stay silent", () => {
    const { kit, played } = recordingKit();
    bindSounds(kit, host, { events: { "talos:open": "page", "talos:band": "warning" } });
    host.innerHTML = `<div data-talos-sound="none"><span></span></div><talos-sound-toggle></talos-sound-toggle><i></i>`;
    fire(host.querySelector("span")!, "talos:open");
    fire(host.querySelector("talos-sound-toggle")!, "talos:change", { enabled: true });
    fire(host.querySelector("i")!, "talos:open");
    fire(host.querySelector("i")!, "talos:band");
    expect(played).toEqual(["page", "warning"]);
  });
});
