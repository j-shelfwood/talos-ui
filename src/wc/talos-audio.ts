/**
 * <talos-audio> — play a sound or a recording: a HUD control strip over a
 * native <audio> element (play/pause, a scrubber, elapsed and total time,
 * mute and volume), operable from the keyboard.
 *
 *   <talos-audio src="/pass-0412.ogg" label="Downlink pass 04:12"></talos-audio>
 *   <talos-audio label="Briefing"><audio src="/brief.mp3" preload="metadata"></audio></talos-audio>
 *
 * The media, first that applies: a child <audio> (its sources and attributes
 * are yours); else an internal one playing `src`. The native element does the
 * decoding, buffering and media session; this element only draws its state.
 *
 * Keys (focus anywhere in the player): Space or K play/pause, M mute; on the
 * scrubber Left/Right 5 s, PageUp/PageDown 30 s, Home/End start / end; on the
 * volume slider the native range keys. An unknown duration (a live stream)
 * reads — and disables the scrubber.
 *
 * Attributes:
 *   src       audio URL (when there is no child <audio>)
 *   label     accessible name of the player            (default "Audio")
 *   preload   {"none" | "metadata" | "auto"} passed to the internal <audio> (default metadata)
 *
 * Methods:  play(), pause(), toggle(), seek(seconds).
 * Property: .audio (read-only) — the native element; .playing (read-only).
 * Events:   talos:change { playing, time, volume, muted } after a user
 *           action (bubbling, composed).
 * Parts:    player, play, scrubber, time, mute, volume.
 */
import { elementBase } from "./base";
import { NO_DATA, coord, formatPlain } from "./format";
import { MEDIA_BUTTON_CSS } from "./media";
import { clamp } from "../util";

const SEEK = 5;
const SEEK_PAGE = 30;

export interface AudioChangeDetail {
  playing: boolean;
  time: number;
  volume: number;
  muted: boolean;
}

export class TalosAudio extends elementBase() {
  static get observedAttributes() {
    return ["src", "label", "preload"];
  }

  private root: ShadowRoot;
  private player: HTMLElement;
  private playBtn: HTMLButtonElement;
  private scrubber: HTMLInputElement;
  private time: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private volume: HTMLInputElement;
  private own: HTMLAudioElement;
  private media: HTMLAudioElement | null = null;
  private lastVolume = 1;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_cut: var(--talos-chamfer-btn, 10px);
          display: block;
          font-family: var(--talos-font-display, system-ui);
          color: var(--talos-text-primary, #e7e9ec);
        }
        :host([hidden]) { display: none; }
        .player {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 0.75rem;
          border: 1px solid var(--talos-edge-default, hsl(0 0% 100% / 0.36));
          background: var(--talos-surface-1, hsl(0 0% 7%));
          clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
        }
        .play { min-width: 4.5rem; }
        input[type="range"] {
          --_fill: 0%;
          appearance: none;
          -webkit-appearance: none;
          height: 1.5rem;
          margin: 0;
          background: transparent;
          cursor: pointer;
        }
        input[type="range"]:disabled { cursor: not-allowed; opacity: 0.4; }
        input[type="range"]:focus { outline: none; }
        input[type="range"]::-webkit-slider-runnable-track {
          height: 2px;
          background: linear-gradient(to right, var(--talos-foreground, #fff) var(--_fill), var(--talos-edge-default, hsl(0 0% 100% / 0.36)) var(--_fill));
        }
        input[type="range"]::-moz-range-track { height: 2px; background: var(--talos-edge-default, hsl(0 0% 100% / 0.36)); }
        input[type="range"]::-moz-range-progress { height: 2px; background: var(--talos-foreground, #fff); }
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 0.6rem;
          height: 0.9rem;
          margin-top: calc(-0.45rem + 1px);
          border: 1px solid var(--talos-foreground, #fff);
          border-radius: 0;
          background: var(--talos-background, #000);
        }
        input[type="range"]::-moz-range-thumb { width: 0.6rem; height: 0.9rem; border: 1px solid var(--talos-foreground, #fff); border-radius: 0; background: var(--talos-background, #000); }
        input[type="range"]:focus-visible::-webkit-slider-thumb { background: var(--talos-foreground, #fff); box-shadow: 0 0 0 2px var(--talos-focus-ring, #fff); }
        input[type="range"]:focus-visible::-moz-range-thumb { background: var(--talos-foreground, #fff); }
        .scrubber { flex: 1; min-width: 4rem; }
        .volume { width: 4.5rem; }
        .time {
          flex: none;
          font-variant-numeric: tabular-nums;
          font-size: calc(0.75rem * var(--talos-type-scale, 1));
          letter-spacing: 0.04em;
          color: var(--talos-text-secondary, hsl(0 0% 62%));
          white-space: nowrap;
        }
        .mute { min-width: 3.5rem; }
        ${MEDIA_BUTTON_CSS}
        @media (forced-colors: active) {
          .player { border-color: CanvasText; }
          input[type="range"]::-webkit-slider-runnable-track { background: GrayText; }
          input[type="range"]::-webkit-slider-thumb { border-color: CanvasText; background: Canvas; }
          input[type="range"]:focus-visible::-webkit-slider-thumb { background: Highlight; }
        }
        @media (max-width: 30rem) { .volume { display: none; } }
      </style>
      <div class="player" part="player" role="group">
        <button class="btn play" part="play" type="button" aria-label="Play">Play</button>
        <input class="scrubber" part="scrubber" type="range" min="0" max="0" step="any" value="0" aria-label="Seek">
        <span class="time" part="time" aria-hidden="true"></span>
        <button class="btn mute" part="mute" type="button" aria-pressed="false">Mute</button>
        <input class="volume" part="volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
      </div>
      <slot></slot>`;
    const $ = <T extends Element>(s: string) => this.root.querySelector<T>(s)!;
    this.player = $(".player");
    this.playBtn = $(".play");
    this.scrubber = $(".scrubber");
    this.time = $(".time");
    this.muteBtn = $(".mute");
    this.volume = $(".volume");
    this.own = document.createElement("audio");
    this.own.setAttribute("preload", "metadata");
    this.playBtn.addEventListener("click", () => this.userToggle());
    this.muteBtn.addEventListener("click", () => this.userMute());
    this.scrubber.addEventListener("input", () => this.userSeek(Number(this.scrubber.value)));
    this.scrubber.addEventListener("keydown", this.onScrubKey);
    this.volume.addEventListener("input", () => {
      const m = this.media;
      if (!m) return;
      m.volume = clamp(Number(this.volume.value), 0, 1);
      if (m.volume > 0) {
        this.lastVolume = m.volume;
        m.muted = false;
      }
      this.changed();
    });
    this.player.addEventListener("keydown", this.onKeydown);
    this.root.querySelector("slot")!.addEventListener("slotchange", () => this.bind());
  }

  connectedCallback(): void {
    this.bind();
  }

  disconnectedCallback(): void {
    this.media?.pause?.();
  }

  attributeChangedCallback(name: string): void {
    if (name === "src" || name === "preload") this.syncOwn();
    this.render();
  }

  /** The native <audio> this player drives. */
  get audio(): HTMLAudioElement {
    return this.media ?? this.own;
  }

  get playing(): boolean {
    const m = this.media;
    return !!m && !m.paused && !m.ended;
  }

  play(): Promise<void> {
    return this.audio.play?.() ?? Promise.resolve();
  }

  pause(): void {
    this.audio.pause?.();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play().catch(() => this.render());
  }

  /** Jump to `seconds`, clamped to the known duration. */
  seek(seconds: number): void {
    const m = this.audio;
    const d = m.duration;
    if (!Number.isFinite(d)) return;
    m.currentTime = clamp(seconds, 0, d);
    this.render();
  }

  private syncOwn(): void {
    const src = this.getAttribute("src");
    this.own.setAttribute("preload", this.getAttribute("preload") ?? "metadata");
    if (src && this.own.getAttribute("src") !== src) this.own.src = src;
    else if (!src) this.own.removeAttribute("src");
  }

  private static readonly EVENTS = ["play", "pause", "ended", "timeupdate", "durationchange", "loadedmetadata", "volumechange", "emptied"];

  private bind(): void {
    const child = this.querySelector(":scope > audio") as HTMLAudioElement | null;
    const next = child ?? this.own;
    if (next === this.media) return this.render();
    for (const t of TalosAudio.EVENTS) this.media?.removeEventListener(t, this.onMedia);
    this.media = next;
    if (next === this.own) this.syncOwn();
    for (const t of TalosAudio.EVENTS) next.addEventListener(t, this.onMedia);
    this.render();
  }

  private onMedia = (): void => this.render();

  private changed(): void {
    const m = this.audio;
    this.render();
    this.dispatchEvent(
      new CustomEvent<AudioChangeDetail>("talos:change", {
        detail: { playing: this.playing, time: m.currentTime || 0, volume: m.volume, muted: m.muted },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private async userToggle(): Promise<void> {
    if (this.playing) {
      this.pause();
    } else {
      try {
        await this.play();
      } catch {
        // The browser refused (no source, autoplay policy): the state already says paused.
      }
    }
    this.changed();
  }

  /** Mute, or unmute to an audible level: a volume dragged to 0 counts as muted and comes back at the last level. */
  private userMute(): void {
    const m = this.audio;
    if (m.muted || m.volume === 0) {
      m.muted = false;
      if (m.volume === 0) m.volume = this.lastVolume;
    } else {
      m.muted = true;
    }
    this.changed();
  }

  private userSeek(t: number): void {
    this.seek(t);
    this.changed();
  }

  private onScrubKey = (e: KeyboardEvent): void => {
    const m = this.audio;
    const d = m.duration;
    if (!Number.isFinite(d)) return;
    const now = m.currentTime || 0;
    const to: Record<string, number> = {
      ArrowRight: now + SEEK, ArrowUp: now + SEEK, ArrowLeft: now - SEEK, ArrowDown: now - SEEK,
      PageUp: now + SEEK_PAGE, PageDown: now - SEEK_PAGE, Home: 0, End: d,
    };
    if (!(e.key in to)) return;
    e.preventDefault();
    e.stopPropagation();
    this.userSeek(to[e.key]);
  };

  private onKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const onButton = (e.target as Element).tagName === "BUTTON";
    if ((e.key === " " && !onButton) || e.key === "k" || e.key === "K") {
      e.preventDefault();
      void this.userToggle();
    } else if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      this.userMute();
    }
  };

  /** Seconds as m:ss (h:mm:ss past an hour); non-finite is no data. */
  clock(s: number): string {
    if (!Number.isFinite(s) || s < 0) return NO_DATA;
    const two = (n: number) => formatPlain(this, n, { minimumIntegerDigits: 2, maximumFractionDigits: 0, useGrouping: false });
    const t = Math.floor(s);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = t % 60;
    const plain = (n: number) => formatPlain(this, n, { maximumFractionDigits: 0, useGrouping: false });
    return h ? `${plain(h)}:${two(m)}:${two(sec)}` : `${plain(m)}:${two(sec)}`;
  }

  private render(): void {
    const m = this.audio;
    const d = m.duration;
    const known = Number.isFinite(d) && d > 0;
    const now = m.currentTime || 0;
    const playing = this.playing;
    this.player.setAttribute("aria-label", this.getAttribute("label") ?? "Audio");
    this.playBtn.textContent = playing ? "Pause" : "Play";
    this.playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
    this.scrubber.disabled = !known;
    this.scrubber.max = known ? String(d) : "0";
    this.scrubber.value = String(known ? clamp(now, 0, d) : 0);
    this.scrubber.setAttribute("aria-valuetext", known ? `${this.clock(now)} of ${this.clock(d)}` : "Duration unknown");
    this.scrubber.style.setProperty("--_fill", known ? `${coord((now / d) * 100)}%` : "0%");
    this.time.textContent = `${this.clock(now)} / ${known ? this.clock(d) : NO_DATA}`;
    const muted = m.muted || m.volume === 0;
    this.muteBtn.textContent = muted ? "Muted" : "Mute";
    this.muteBtn.setAttribute("aria-pressed", String(muted));
    this.volume.value = String(m.muted ? 0 : m.volume);
    this.volume.style.setProperty("--_fill", `${Math.round((m.muted ? 0 : m.volume) * 100)}%`);
    this.toggleAttribute("data-playing", playing);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-audio": TalosAudio;
  }
}
