import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import "./index";
import { sound } from "../sound/index";
import { FakeAudioContext } from "../sound/test-audio";

const g = globalThis as { AudioContext?: unknown };
const saved = g.AudioContext;
const contexts: FakeAudioContext[] = [];

beforeAll(() => {
  g.AudioContext = class extends FakeAudioContext {
    constructor() {
      super();
      contexts.push(this);
    }
  };
});
afterAll(() => {
  g.AudioContext = saved;
});
afterEach(() => {
  sound.enabled = false;
  document.body.innerHTML = "";
});

const mount = (html = "<talos-sound-toggle></talos-sound-toggle>") => {
  document.body.insertAdjacentHTML("beforeend", html);
  const el = document.body.lastElementChild as HTMLElement & { enabled: boolean };
  return { el, button: el.shadowRoot!.querySelector("button")! };
};

describe("<talos-sound-toggle>", () => {
  test("starts off, labelled, as a toggle button", () => {
    const { el, button } = mount();
    expect(el.enabled).toBe(false);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).toBe("Sound");
    expect(el.shadowRoot!.querySelector('[part="state"]')!.textContent).toBe("Off");
  });

  test("a press turns the kit on, persists it, fires talos:change and plays toggle-on", () => {
    const { el, button } = mount('<talos-sound-toggle label="Interface sounds"></talos-sound-toggle>');
    const events: CustomEvent[] = [];
    document.addEventListener("talos:change", (e) => events.push(e as CustomEvent), { once: true });
    button.click();
    expect(sound.enabled).toBe(true);
    expect(localStorage.getItem("talos:sound")).toBe("on");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(el.shadowRoot!.querySelector('[part="state"]')!.textContent).toBe("On");
    expect(events[0].detail).toEqual({ enabled: true });
    expect(events[0].bubbles && events[0].composed).toBe(true);
    expect(contexts.at(-1)!.sources().length).toBeGreaterThan(0);
  });

  test("every toggle follows a change made anywhere", () => {
    const a = mount();
    const b = mount();
    a.button.click();
    expect(b.button.getAttribute("aria-pressed")).toBe("true");
    sound.enabled = false;
    expect(a.button.getAttribute("aria-pressed")).toBe("false");
    expect(b.button.getAttribute("aria-pressed")).toBe("false");
  });

  test("disabled ignores presses", () => {
    const { button } = mount("<talos-sound-toggle disabled></talos-sound-toggle>");
    expect(button.disabled).toBe(true);
    button.dispatchEvent(new MouseEvent("click"));
    expect(sound.enabled).toBe(false);
  });

  test("enabled set before upgrade reaches the kit", () => {
    const el = document.createElement("talos-sound-toggle-late") as HTMLElement & { enabled: boolean };
    el.enabled = true;
    customElements.define("talos-sound-toggle-late", class extends (customElements.get("talos-sound-toggle") as CustomElementConstructor) {});
    document.body.append(el);
    customElements.upgrade(el);
    expect(sound.enabled).toBe(true);
  });
});
