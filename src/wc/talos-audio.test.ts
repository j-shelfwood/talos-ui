import { afterEach, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosAudio } from "./talos-audio";

define("talos-audio", TalosAudio);

/** A child <audio> with a scripted media state: play/pause flip `paused` and fire the native events. */
function fakeMedia(audio: HTMLAudioElement, duration = 184) {
  const state = { paused: true, time: 0, duration, volume: 1, muted: false, refuse: false };
  Object.defineProperties(audio, {
    paused: { get: () => state.paused, configurable: true },
    ended: { get: () => false, configurable: true },
    duration: { get: () => state.duration, configurable: true },
    currentTime: { get: () => state.time, set: (v: number) => { state.time = v; audio.dispatchEvent(new Event("timeupdate")); }, configurable: true },
    volume: { get: () => state.volume, set: (v: number) => { state.volume = v; audio.dispatchEvent(new Event("volumechange")); }, configurable: true },
    muted: { get: () => state.muted, set: (v: boolean) => { state.muted = v; audio.dispatchEvent(new Event("volumechange")); }, configurable: true },
  });
  audio.play = async () => {
    if (state.refuse) throw new DOMException("not allowed", "NotAllowedError");
    state.paused = false;
    audio.dispatchEvent(new Event("play"));
  };
  audio.pause = () => {
    state.paused = true;
    audio.dispatchEvent(new Event("pause"));
  };
  return state;
}

describe("<talos-audio>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (duration = 184) => {
    document.body.innerHTML = `<talos-audio label="Downlink pass"><audio src="data:audio/wav;base64,"></audio></talos-audio>`;
    const el = document.querySelector("talos-audio") as TalosAudio;
    const state = fakeMedia(el.querySelector("audio")!, duration);
    el.querySelector("audio")!.dispatchEvent(new Event("loadedmetadata"));
    const $ = <T extends HTMLElement = HTMLElement>(p: string) => el.shadowRoot!.querySelector<T>(`[part="${p}"]`)!;
    const changes: { playing: boolean; time: number; muted: boolean }[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail));
    return { el, state, $, changes };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  test("drives the child <audio>: duration and time as m:ss, a named group, the scrubber spans the track", () => {
    const { el, $ } = mount();
    expect(el.audio).toBe(el.querySelector("audio")!);
    expect($("player").getAttribute("aria-label")).toBe("Downlink pass");
    expect($("time").textContent).toBe("0:00 / 3:04");
    expect($<HTMLInputElement>("scrubber").max).toBe("184");
    expect($("scrubber").getAttribute("aria-valuetext")).toBe("0:00 of 3:04");
  });

  test("the play button toggles playback and announces its next action", async () => {
    const { el, $, changes } = mount();
    $<HTMLButtonElement>("play").click();
    await tick();
    expect(el.playing).toBe(true);
    expect($("play").getAttribute("aria-label")).toBe("Pause");
    expect(el.hasAttribute("data-playing")).toBe(true);
    $<HTMLButtonElement>("play").click();
    await tick();
    expect(el.playing).toBe(false);
    expect(changes.map((c) => c.playing)).toEqual([true, false]);
  });

  test("scrubber keys seek 5 s and 30 s, Home/End the ends; the time follows", () => {
    const { state, $ } = mount();
    const key = (k: string) => $("scrubber").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    key("ArrowRight");
    expect(state.time).toBe(5);
    key("PageUp");
    expect(state.time).toBe(35);
    key("ArrowLeft");
    expect($("time").textContent).toBe("0:30 / 3:04");
    key("End");
    expect(state.time).toBe(184);
    key("Home");
    expect(state.time).toBe(0);
  });

  test("Space or K toggles, M mutes from anywhere in the player; a refused play stays paused", async () => {
    const { el, state, $, changes } = mount();
    const key = (k: string) => $("volume").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    key("k");
    await tick();
    expect(el.playing).toBe(true);
    key("m");
    expect(state.muted).toBe(true);
    expect($("mute").getAttribute("aria-pressed")).toBe("true");
    expect($<HTMLInputElement>("volume").value).toBe("0");
    key(" ");
    await tick();
    expect(el.playing).toBe(false);
    state.refuse = true;
    key("k");
    await tick();
    expect(el.playing).toBe(false);
    expect($("play").getAttribute("aria-label")).toBe("Play");
    expect(changes.length).toBe(4);
  });

  test("an unknown duration (a stream) reads — and disables the scrubber; hours show as h:mm:ss", () => {
    const { el, $ } = mount(Infinity);
    expect($("time").textContent).toBe("0:00 / —");
    expect($<HTMLInputElement>("scrubber").disabled).toBe(true);
    expect(el.clock(3725)).toBe("1:02:05");
    expect(el.clock(NaN)).toBe("—");
  });

  test("without a child <audio> it plays `src` on an internal element", () => {
    document.body.innerHTML = `<talos-audio src="/a.ogg"></talos-audio>`;
    const el = document.querySelector("talos-audio") as TalosAudio;
    expect(el.audio.getAttribute("src")).toBe("/a.ogg");
    expect(el.audio.preload).toBe("metadata");
    expect(el.audio.parentNode).toBeNull();
  });

  test("a volume dragged to 0 reads muted; the mute button brings back the last audible level", () => {
    const { state, $ } = mount();
    const vol = $<HTMLInputElement>("volume");
    vol.value = "0.4";
    vol.dispatchEvent(new Event("input"));
    vol.value = "0";
    vol.dispatchEvent(new Event("input"));
    expect($("mute").getAttribute("aria-pressed")).toBe("true");
    $<HTMLButtonElement>("mute").click();
    expect(state.volume).toBe(0.4);
    expect(state.muted).toBe(false);
    expect($("mute").getAttribute("aria-pressed")).toBe("false");
  });
});
