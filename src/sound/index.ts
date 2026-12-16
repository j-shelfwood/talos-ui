/**
 * @j_shelfwood/talos-ui/sound — opt-in interface sounds, synthesised with the
 * Web Audio API (the package ships no audio files). Off by default: a user
 * turns it on (a `<talos-sound-toggle>`, or `sound.enabled = true` from a
 * settings control) and the choice persists in localStorage.
 *
 *   import { sound, bindSounds } from "@j_shelfwood/talos-ui/sound";
 *
 *   sound.play("success");
 *   sound.play("select", { index: 3 });        // pitch climbs with the option index
 *   const hold = sound.hold();                  // hold.progress(0.4); hold.finish() | hold.cancel()
 *   const stop = sound.loading();               // ticks until stop()
 *   sound.volume = 0.4;
 *   bindSounds(document, { events: true });     // data-talos-sound="…" + talos:* events
 *
 * A cue does nothing while the kit is off, before a user gesture has unlocked
 * audio, or while the page is hidden. Cues: click, type, select, toggle-on,
 * toggle-off, open, close, page, send, notification, success, reward, warning,
 * error, delete, camera, paper-slide, paper-settle, lift, drop, tick,
 * hold-finish, hold-cancel.
 *
 * `sound` is one kit per page: it lives on globalThis, so the CDN bundle, the
 * element barrel and this entry share it.
 */
import { bindSounds as bindKit, type BindOptions } from "./bind";
import { SoundKit } from "./kit";

export { SoundKit, type HoldController, type LoadingOptions, type SoundKitOptions, type SoundState } from "./kit";
export { CUE_NAMES, CUES, holdVoice, isCue, scheduleCue, type CueName, type CueOptions, type HoldVoice } from "./cues";
export { EVENT_CUES, type BindOptions } from "./bind";

const KEY = Symbol.for("talos-ui.sound");

/** The page's sound kit. */
export const sound: SoundKit = ((globalThis as Record<symbol, SoundKit>)[KEY] ??= new SoundKit());

/** Play cues for `data-talos-sound` markup and (with `events`) talos:* events under `root`; returns the unbind. */
export function bindSounds(root: Document | Element | ShadowRoot = document, opts: BindOptions = {}): () => void {
  return bindKit(sound, root, opts);
}
