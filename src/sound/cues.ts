/**
 * The talos cue set: short, dry, instrument-like signals, each a few
 * oscillators and noise bursts from synth.ts. Every cue is a pure function of
 * (output, start time, options) and returns how long it sounds, so the same
 * definition plays through the kit and renders into an OfflineAudioContext in
 * the browser check. Levels are set for full master volume: the loudest cue
 * peaks well under 1.0, so no cue clips at any volume.
 *
 * The hold build is a sustained voice, not a one-shot: `holdVoice` returns
 * the handle the kit's hold controller drives.
 */
import { noise, SILENT, tone, type NoiseSpec, type Out, type ToneSpec } from "./synth";

export interface CueOptions {
  /** Position in a sequence: the option index for `select`, the step for `tick`. */
  index?: number;
  /** Variation seed for `type` (the kit passes a running counter). */
  seed?: number;
}

/** Schedules one cue on `out` at `t`; returns its length in seconds. */
type Cue = (out: Out, t: number, o: CueOptions) => number;

/** Collects the voices of one cue and the time the last one falls silent. */
function score(out: Out, t: number) {
  let end = t;
  const at = (dt: number, dur: number) => {
    end = Math.max(end, t + dt + dur + 0.02);
    return t + dt;
  };
  return {
    tone(dt: number, s: ToneSpec) {
      tone(out, at(dt, s.dur), s);
    },
    noise(dt: number, s: NoiseSpec) {
      noise(out, at(dt, s.dur), s);
    },
    length: () => end - t,
  };
}

/** A major pentatonic run upward from E5, one step per option, wrapping after two octaves. */
const PENTA = [0, 2, 4, 7, 9];
function selectPitch(index: number): number {
  const i = Math.abs(Math.trunc(index)) % (PENTA.length * 2);
  const semis = PENTA[i % PENTA.length] + 12 * Math.floor(i / PENTA.length);
  return 659.26 * 2 ** (semis / 12);
}

/** 0..1 from an integer seed, spread so neighbouring seeds land apart. */
function jitter(seed: number): number {
  return (((Math.trunc(seed) * 2654435761) >>> 0) % 1000) / 999;
}

function toggle(first: number, second: number): Cue {
  return (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.01, gain: 0.08, filter: { type: "bandpass", freq: 3600, q: 2 } });
    s.tone(0, { freq: first, type: "triangle", dur: 0.035, gain: 0.14 });
    s.tone(0.045, { freq: second, type: "triangle", dur: 0.06, gain: 0.14 });
    return s.length();
  };
}

export const CUES = {
  /** A dry press: a narrow noise snap with a faint pitched edge. */
  click: (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.018, gain: 0.24, attack: 0.001, filter: { type: "bandpass", freq: 3200, q: 2.5 } });
    s.tone(0, { freq: 1760, dur: 0.02, gain: 0.07, attack: 0.001 });
    return s.length();
  },
  /** One key: a softer snap whose colour and length move with `seed`, so a run of keys never repeats exactly. */
  type: (out, t, o) => {
    const j = jitter(o.seed ?? 0);
    const s = score(out, t);
    s.noise(0, { dur: 0.012 + 0.008 * j, gain: 0.12, attack: 0.001, filter: { type: "bandpass", freq: 2000 + 1600 * j, q: 3 } });
    s.tone(0, { freq: 130 + 40 * j, dur: 0.018, gain: 0.05, attack: 0.001 });
    return s.length();
  },
  /** One option passed: a short blip whose pitch climbs a pentatonic scale with `index`. */
  select: (out, t, o) => {
    const f = selectPitch(o.index ?? 0);
    const s = score(out, t);
    s.tone(0, { freq: f, dur: 0.04, gain: 0.12 });
    s.tone(0, { freq: f / 2, type: "triangle", dur: 0.03, gain: 0.04 });
    return s.length();
  },
  /** Switch on: two clicks, the second a fifth up. */
  "toggle-on": toggle(660, 990),
  /** Switch off: the same two clicks falling. */
  "toggle-off": toggle(990, 660),
  /** A panel opens: a filtered sweep up with air behind it. */
  open: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 280, to: 840, glide: 0.08, type: "square", dur: 0.12, gain: 0.06, filter: { type: "lowpass", freq: 1400, to: 3200 } });
    s.noise(0, { dur: 0.09, gain: 0.05, attack: 0.02, filter: { type: "bandpass", freq: 1500, to: 4000, q: 1.2 } });
    return s.length();
  },
  /** A panel closes: the sweep down, ending on a soft latch. */
  close: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 840, to: 280, glide: 0.08, type: "square", dur: 0.1, gain: 0.06, filter: { type: "lowpass", freq: 3200, to: 1200 } });
    s.noise(0, { dur: 0.08, gain: 0.05, attack: 0.01, filter: { type: "bandpass", freq: 4000, to: 1500, q: 1.2 } });
    s.tone(0.08, { freq: 220, dur: 0.035, gain: 0.1, attack: 0.001 });
    return s.length();
  },
  /** A page change: a band of noise swept upward, closed by a light tick. */
  page: (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.16, gain: 0.12, attack: 0.05, filter: { type: "bandpass", freq: 700, to: 2600, q: 1.2 } });
    s.tone(0.12, { freq: 1320, dur: 0.04, gain: 0.06 });
    return s.length();
  },
  /** A message leaves: a fast upward glide with a breath of high noise. */
  send: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 520, to: 1560, glide: 0.1, dur: 0.16, gain: 0.14 });
    s.noise(0, { dur: 0.08, gain: 0.05, attack: 0.03, filter: { type: "highpass", freq: 3000 } });
    return s.length();
  },
  /** Something new: a two-note chime, a fourth apart, each with a quiet octave. */
  notification: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 1318.5, dur: 0.35, gain: 0.15 });
    s.tone(0, { freq: 2637, dur: 0.2, gain: 0.03 });
    s.tone(0.12, { freq: 1760, dur: 0.45, gain: 0.15 });
    s.tone(0.12, { freq: 3520, dur: 0.25, gain: 0.025 });
    return s.length();
  },
  /** It worked: a rising major triad, quick and even. */
  success: (out, t) => {
    const s = score(out, t);
    [784, 988, 1175].forEach((f, i) => {
      s.tone(i * 0.07, { freq: f, type: "triangle", dur: 0.22, gain: 0.13 });
      s.tone(i * 0.07, { freq: f * 2, dur: 0.12, gain: 0.03 });
    });
    return s.length();
  },
  /** A small reward: a four-note arpeggio that ends in a high shimmer. */
  reward: (out, t) => {
    const s = score(out, t);
    [1047, 1319, 1568, 2093].forEach((f, i) => s.tone(i * 0.055, { freq: f, type: "triangle", dur: 0.25, gain: 0.11 }));
    s.tone(0.2, { freq: 4186, dur: 0.35, gain: 0.025, attack: 0.02 });
    s.noise(0.2, { dur: 0.3, gain: 0.02, attack: 0.05, filter: { type: "highpass", freq: 6000 } });
    return s.length();
  },
  /** A caution: two level pulses, the ▲ of the band cue in sound. */
  warning: (out, t) => {
    const s = score(out, t);
    for (const dt of [0, 0.13]) {
      s.tone(dt, { freq: 466, type: "triangle", dur: 0.09, gain: 0.15 });
      s.tone(dt, { freq: 466, type: "square", dur: 0.09, gain: 0.035, filter: { type: "lowpass", freq: 1200 } });
    }
    return s.length();
  },
  /** A failure: two low buzzes stepping down over a sub tone, the ■ of the band cue. */
  error: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 196, to: 174, type: "square", dur: 0.1, gain: 0.1, filter: { type: "lowpass", freq: 900 } });
    s.tone(0.11, { freq: 165, to: 147, type: "square", dur: 0.16, gain: 0.1, filter: { type: "lowpass", freq: 900 } });
    s.tone(0, { freq: 98, dur: 0.26, gain: 0.1 });
    return s.length();
  },
  /** Something removed: noise and a tone falling away together. */
  delete: (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.2, gain: 0.16, filter: { type: "lowpass", freq: 2400, to: 180 } });
    s.tone(0, { freq: 320, to: 70, glide: 0.16, dur: 0.2, gain: 0.14 });
    return s.length();
  },
  /** A capture: a shutter's two clicks around a short mechanical body. */
  camera: (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.02, gain: 0.2, attack: 0.001, filter: { type: "bandpass", freq: 4500, q: 1.5 } });
    s.noise(0.01, { dur: 0.05, gain: 0.12, filter: { type: "lowpass", freq: 900 } });
    s.noise(0.07, { dur: 0.025, gain: 0.17, attack: 0.001, filter: { type: "bandpass", freq: 3800, q: 1.5 } });
    s.tone(0.07, { freq: 2400, dur: 0.015, gain: 0.05, attack: 0.001 });
    return s.length();
  },
  /** A sheet slides: a soft brushed band of noise rising in colour. */
  "paper-slide": (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.24, gain: 0.1, attack: 0.06, filter: { type: "bandpass", freq: 1100, to: 3200, q: 0.8 } });
    s.noise(0, { dur: 0.2, gain: 0.03, attack: 0.08, filter: { type: "highpass", freq: 5000 } });
    return s.length();
  },
  /** The sheet settles: a dull low tap with a crisp edge. */
  "paper-settle": (out, t) => {
    const s = score(out, t);
    s.noise(0, { dur: 0.06, gain: 0.16, attack: 0.002, filter: { type: "lowpass", freq: 600 } });
    s.tone(0, { freq: 130, dur: 0.07, gain: 0.1 });
    s.noise(0.005, { dur: 0.02, gain: 0.05, attack: 0.001, filter: { type: "bandpass", freq: 2500 } });
    return s.length();
  },
  /** An item lifted for dragging: a light upward glide. */
  lift: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 380, to: 640, glide: 0.06, dur: 0.09, gain: 0.1 });
    s.noise(0, { dur: 0.015, gain: 0.06, attack: 0.001, filter: { type: "bandpass", freq: 2000 } });
    return s.length();
  },
  /** The item set down: a glide down landing on a low thud. */
  drop: (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 600, to: 260, glide: 0.05, dur: 0.1, gain: 0.12 });
    s.noise(0.035, { dur: 0.04, gain: 0.12, attack: 0.001, filter: { type: "lowpass", freq: 800 } });
    s.tone(0.035, { freq: 110, dur: 0.06, gain: 0.1 });
    return s.length();
  },
  /** One step: a very short high tick, accented every fourth `index`. */
  tick: (out, t, o) => {
    const accent = (o.index ?? 0) % 4 === 0;
    const s = score(out, t);
    s.tone(0, { freq: accent ? 2400 : 1800, dur: 0.012, gain: accent ? 0.09 : 0.07, attack: 0.001 });
    s.noise(0, { dur: 0.006, gain: 0.04, attack: 0.001, filter: { type: "bandpass", freq: 5000 } });
    return s.length();
  },
  /** A hold completes: a bright two-note lock. */
  "hold-finish": (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 1568, type: "triangle", dur: 0.3, gain: 0.12 });
    s.tone(0.04, { freq: 2093, type: "triangle", dur: 0.32, gain: 0.1 });
    s.noise(0, { dur: 0.04, gain: 0.04, filter: { type: "highpass", freq: 4000 } });
    return s.length();
  },
  /** A hold released early: the charge drains downward. */
  "hold-cancel": (out, t) => {
    const s = score(out, t);
    s.tone(0, { freq: 440, to: 220, glide: 0.12, type: "triangle", dur: 0.14, gain: 0.1 });
    return s.length();
  },
} satisfies Record<string, Cue>;

export type CueName = keyof typeof CUES;
export const CUE_NAMES = Object.keys(CUES) as CueName[];

export function isCue(name: string): name is CueName {
  return Object.prototype.hasOwnProperty.call(CUES, name);
}

/** Schedule `name` on `out` at `t`; returns its length in seconds. */
export function scheduleCue(out: Out, name: CueName, t: number, opts: CueOptions = {}): number {
  return (CUES[name] as Cue)(out, t, opts);
}

/** The sustained voice under a hold: pitch, level and tremolo rate rise with progress. */
export interface HoldVoice {
  /** Move to progress `p` (0..1) from time `t`. */
  set(p: number, t: number): void;
  /** Fade out over `fade` seconds from `t` and stop every source. */
  release(t: number, fade: number): void;
}

const HOLD_LOW = 180;
const HOLD_OCTAVES = 1.6;
const holdFreq = (p: number) => HOLD_LOW * 2 ** (p * HOLD_OCTAVES);
const holdGain = (p: number) => 0.03 + 0.09 * p;
const holdRate = (p: number) => 5 + 13 * p;
/** Seconds a parameter takes to follow a progress change (time constant). */
const FOLLOW = 0.03;

export function holdVoice(out: Out, t: number): HoldVoice {
  const { ctx } = out;
  const body = ctx.createOscillator();
  body.type = "triangle";
  const over = ctx.createOscillator();
  over.detune.value = 7;
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  const amp = ctx.createGain();
  const overAmp = ctx.createGain();
  overAmp.gain.value = 0.35;

  body.frequency.setValueAtTime(holdFreq(0), t);
  over.frequency.setValueAtTime(holdFreq(0) * 2, t);
  lfo.frequency.setValueAtTime(holdRate(0), t);
  amp.gain.setValueAtTime(0, t);
  amp.gain.setTargetAtTime(holdGain(0), t, FOLLOW);
  depth.gain.setValueAtTime(0, t);
  depth.gain.setTargetAtTime(holdGain(0) * 0.3, t, FOLLOW);

  body.connect(amp);
  over.connect(overAmp).connect(amp);
  lfo.connect(depth).connect(amp.gain);
  amp.connect(out.node);

  const sources = [body, over, lfo];
  for (const src of sources) {
    src.start(t);
    out.track?.(src);
  }
  body.onended = () => {
    for (const n of [body, over, lfo, depth, amp, overAmp]) n.disconnect();
  };

  let released = false;
  return {
    set(p, at) {
      if (released) return;
      const q = Math.min(1, Math.max(0, p));
      body.frequency.setTargetAtTime(holdFreq(q), at, FOLLOW);
      over.frequency.setTargetAtTime(holdFreq(q) * 2, at, FOLLOW);
      lfo.frequency.setTargetAtTime(holdRate(q), at, FOLLOW);
      amp.gain.setTargetAtTime(holdGain(q), at, FOLLOW);
      depth.gain.setTargetAtTime(holdGain(q) * 0.3, at, FOLLOW);
    },
    release(at, fade) {
      if (released) return;
      released = true;
      for (const p of [amp.gain, depth.gain]) {
        p.cancelScheduledValues(at);
        p.setTargetAtTime(SILENT, at, fade / 5);
      }
      for (const src of sources) src.stop(at + fade);
    },
  };
}
