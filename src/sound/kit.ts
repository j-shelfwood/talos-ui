/**
 * The sound kit engine: one AudioContext, one master gain, the global on/off
 * and volume (persisted in localStorage), and the gates every cue passes.
 *
 * A cue plays only when all of these hold, else the call does nothing and
 * returns false:
 *   - the kit is on (`enabled`; off by default, the choice persists),
 *   - a user gesture has happened (the browser's autoplay rule; the kit
 *     listens for the first pointerdown, keydown or touchend once anything
 *     asks it to play, and also trusts `navigator.userActivation`),
 *   - the page is visible (a hidden page also mutes the master, so a running
 *     hold or loading loop goes quiet until the page returns).
 * Reduced motion does not mute; `reducedMotion` exposes the preference for
 * consumers that want to.
 *
 * On and volume changes notify subscribers and fire `talos:sound`
 * {enabled, volume} on the document (composed, bubbling). Nothing touches the
 * DOM or creates an AudioContext at construction, so the module imports during
 * SSR.
 */
import { prefersReducedMotion } from "../wc/bands";
import { holdVoice, scheduleCue, type CueName, type CueOptions } from "./cues";
import type { Out } from "./synth";

export interface HoldController {
  /** Drive the build, 0..1. */
  progress(p: number): void;
  /** The hold completed: the build stops and the finish cue plays. */
  finish(): void;
  /** The hold was let go early: the build drains away. */
  cancel(): void;
  /** False once finished or cancelled, and for a hold the kit refused to start. */
  readonly active: boolean;
}

export interface LoadingOptions {
  /** Seconds between ticks. Default 0.5. */
  interval?: number;
}

export interface SoundState {
  enabled: boolean;
  volume: number;
}

export interface SoundKitOptions {
  /** Creates the AudioContext on first use. Default: the browser's AudioContext. */
  context?: () => BaseAudioContext | null;
  /** Where on/off and volume persist. Default: localStorage when available. */
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  /** Storage key prefix. Default "talos:sound". */
  key?: string;
}

const DEFAULT_VOLUME = 0.6;
/** The same cue retriggered faster than this is dropped (key repeat, a stream of change events). */
const MIN_GAP_S = 0.025;
/** How far ahead the loading loop schedules its ticks. */
const LOOKAHEAD_S = 0.15;
const DEFAULT_INTERVAL_S = 0.5;
const MIN_INTERVAL_S = 0.08;
const HOLD_FINISH_FADE = 0.05;
const HOLD_CANCEL_FADE = 0.12;
const STOP_FADE = 0.03;
const GESTURES = ["pointerdown", "keydown", "touchend"] as const;

const IDLE_HOLD: HoldController = { progress() {}, finish() {}, cancel() {}, active: false };

function defaultContext(): BaseAudioContext | null {
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  return Ctor ? new Ctor({ latencyHint: "interactive" }) : null;
}

function defaultStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export class SoundKit {
  private readonly makeContext: () => BaseAudioContext | null;
  private readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  private readonly key: string;
  private _enabled: boolean | null = null;
  private _volume: number | null = null;
  private ctx: BaseAudioContext | null = null;
  private master: GainNode | null = null;
  private gestured = false;
  private armed = false;
  private seq = 0;
  private readonly last = new Map<CueName, number>();
  private readonly running = new Set<() => void>();
  private readonly listeners = new Set<(s: SoundState) => void>();

  constructor(opts: SoundKitOptions = {}) {
    this.makeContext = opts.context ?? defaultContext;
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.key = opts.key ?? "talos:sound";
  }

  /** The global on/off. Off until a user turns it on; the choice persists. */
  get enabled(): boolean {
    if (this._enabled === null) this._enabled = this.read("") === "on";
    return this._enabled;
  }
  set enabled(on: boolean) {
    on = !!on;
    if (on === this.enabled) return;
    this._enabled = on;
    this.write("", on ? "on" : "off");
    if (on) this.arm();
    else this.stopAll();
    this.notify();
  }

  /** Master volume, 0..1 (default 0.6); persists. */
  get volume(): number {
    if (this._volume === null) {
      const n = Number(this.read("-volume") ?? NaN);
      this._volume = Number.isFinite(n) ? clamp01(n) : DEFAULT_VOLUME;
    }
    return this._volume;
  }
  set volume(v: number) {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    const next = clamp01(n);
    if (next === this.volume) return;
    this._volume = next;
    this.write("-volume", String(next));
    this.applyMaster();
    this.notify();
  }

  /** Whether a user gesture has unlocked audio for this page. */
  get unlocked(): boolean {
    if (this.gestured) return true;
    const nav = (globalThis as { navigator?: { userActivation?: { hasBeenActive?: boolean } } }).navigator;
    return nav?.userActivation?.hasBeenActive === true;
  }

  /** The user's reduced-motion preference. The kit does not act on it; a consumer may. */
  get reducedMotion(): boolean {
    return prefersReducedMotion();
  }

  /** Whether a cue played now would sound. */
  get ready(): boolean {
    return this.enabled && this.unlocked && !this.hidden();
  }

  /**
   * Mark audio unlocked and start (or resume) the context. Call it from a
   * gesture handler when the kit's own gesture listeners may not have been
   * installed yet; returns whether audio is now available.
   */
  unlock(): boolean {
    this.gestured = true;
    this.disarm();
    if (!this.enabled) return false;
    return this.context() !== null;
  }

  /** Play one cue. Returns whether it was scheduled. */
  play(name: CueName, opts: CueOptions = {}): boolean {
    const out = this.out();
    if (!out) return false;
    const now = out.ctx.currentTime;
    const prev = this.last.get(name);
    if (prev !== undefined && now - prev < MIN_GAP_S && now >= prev) return false;
    this.last.set(name, now);
    scheduleCue(out, name, now, name === "type" && opts.seed === undefined ? { ...opts, seed: this.seq++ } : opts);
    return true;
  }

  /** Start a hold build. Drive it with progress(0..1), end it with finish() or cancel(). */
  hold(): HoldController {
    const out = this.out();
    if (!out) return IDLE_HOLD;
    const voice = holdVoice(out, out.ctx.currentTime);
    let active = true;
    const end = (fade: number, cue: CueName | null) => {
      if (!active) return;
      active = false;
      this.running.delete(silence);
      const now = out.ctx.currentTime;
      voice.release(now, fade);
      if (cue && this.ready) scheduleCue(out, cue, now);
    };
    const silence = () => end(STOP_FADE, null);
    this.running.add(silence);
    return {
      progress: (p) => {
        if (active && Number.isFinite(p)) voice.set(p, out.ctx.currentTime);
      },
      finish: () => end(HOLD_FINISH_FADE, "hold-finish"),
      cancel: () => end(HOLD_CANCEL_FADE, "hold-cancel"),
      get active() {
        return active;
      },
    };
  }

  /**
   * Tick while something loads, until the returned function is called. Each
   * tick is a `tick` cue with its step as `index`. A refused start returns a
   * stop function that does nothing.
   */
  loading(opts: LoadingOptions = {}): () => void {
    const first = this.out();
    if (!first) return () => {};
    const ctx = first.ctx;
    const interval = Math.max(MIN_INTERVAL_S, Number(opts.interval) || DEFAULT_INTERVAL_S);
    const pending = new Set<AudioScheduledSourceNode>();
    const out: Out = {
      ...first,
      track: (src) => {
        pending.add(src);
        const prev = src.onended;
        src.onended = (e) => {
          pending.delete(src);
          prev?.call(src, e);
        };
      },
    };
    let step = 0;
    let next = ctx.currentTime;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const pump = () => {
      while (next < ctx.currentTime + LOOKAHEAD_S) {
        if (next >= ctx.currentTime) scheduleCue(out, "tick", next, { index: step });
        step++;
        next += interval;
      }
      timer = setTimeout(pump, Math.max(10, (next - LOOKAHEAD_S - ctx.currentTime) * 1000));
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      this.running.delete(stop);
      clearTimeout(timer);
      const now = ctx.currentTime;
      for (const src of pending) {
        try {
          src.stop(now);
        } catch {
          /* already stopped */
        }
      }
      pending.clear();
    };
    this.running.add(stop);
    pump();
    return stop;
  }

  /** Stop every running hold and loading loop at once. */
  stopAll(): void {
    for (const stop of [...this.running]) stop();
  }

  /** Called with the new state whenever on/off or volume changes; returns the unsubscribe. */
  subscribe(fn: (s: SoundState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The output a cue may play into now, or null when a gate is closed. */
  private out(): Out | null {
    if (!this.enabled) return null;
    if (!this.unlocked) {
      this.arm();
      return null;
    }
    if (this.hidden()) return null;
    const ctx = this.context();
    return ctx && this.master ? { ctx, node: this.master } : null;
  }

  private context(): BaseAudioContext | null {
    if (!this.ctx) {
      let ctx: BaseAudioContext | null = null;
      try {
        ctx = this.makeContext();
      } catch {
        ctx = null;
      }
      if (!ctx) return null;
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.applyMaster();
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => this.applyMaster());
    }
    const live = this.ctx as AudioContext;
    if (live.state === "suspended" && typeof live.resume === "function") void live.resume().catch(() => {});
    return this.ctx;
  }

  private applyMaster(): void {
    if (!this.ctx || !this.master) return;
    const level = this.hidden() ? 0 : this.volume;
    this.master.gain.setTargetAtTime(level, this.ctx.currentTime, 0.01);
  }

  private hidden(): boolean {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  }

  /** Listen for the first gesture that may unlock audio. */
  private arm(): void {
    if (this.armed || this.gestured || typeof window === "undefined") return;
    this.armed = true;
    for (const type of GESTURES) window.addEventListener(type, this.onGesture, { capture: true, passive: true });
  }

  private disarm(): void {
    if (!this.armed || typeof window === "undefined") return;
    this.armed = false;
    for (const type of GESTURES) window.removeEventListener(type, this.onGesture, { capture: true });
  }

  private readonly onGesture = (): void => {
    this.unlock();
  };

  private notify(): void {
    const state: SoundState = { enabled: this.enabled, volume: this.volume };
    for (const fn of [...this.listeners]) fn(state);
    if (typeof document !== "undefined" && typeof CustomEvent !== "undefined") {
      document.dispatchEvent(new CustomEvent("talos:sound", { detail: state, bubbles: true, composed: true }));
    }
  }

  private read(suffix: string): string | null {
    try {
      return this.storage?.getItem(this.key + suffix) ?? null;
    } catch {
      return null;
    }
  }

  private write(suffix: string, value: string): void {
    try {
      this.storage?.setItem(this.key + suffix, value);
    } catch {
      /* storage full or blocked: the choice holds for this page only */
    }
  }
}
