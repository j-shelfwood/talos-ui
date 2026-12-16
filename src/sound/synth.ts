/**
 * The two Web Audio voices every talos cue is built from: an enveloped
 * oscillator (`tone`) and a filtered noise burst (`noise`). Each voice starts
 * at `t`, decays to silence on its own and schedules its own `stop()`, so a
 * cue never leaves a running source behind; `out.track` sees every source so
 * a controller can cut the ones still scheduled. Works on any
 * BaseAudioContext, so the same cue renders live or into an
 * OfflineAudioContext.
 */

export interface Out {
  ctx: BaseAudioContext;
  /** Where the voice connects (the kit's master gain, or a test destination). */
  node: AudioNode;
  /** Called with every source the voice starts. */
  track?: (src: AudioScheduledSourceNode) => void;
}

export interface FilterSpec {
  type: BiquadFilterType;
  freq: number;
  /** Sweep target, reached at the end of the voice. */
  to?: number;
  q?: number;
}

export interface ToneSpec {
  freq: number;
  /** Glide target for the frequency, reached after `glide` seconds (default the whole voice). */
  to?: number;
  glide?: number;
  type?: OscillatorType;
  /** Seconds from start to silence. */
  dur: number;
  /** Peak gain at full master volume. */
  gain: number;
  attack?: number;
  filter?: FilterSpec;
}

export interface NoiseSpec {
  dur: number;
  gain: number;
  attack?: number;
  filter: FilterSpec;
}

/** The level an exponential envelope ends on: -80 dB, inaudible. */
export const SILENT = 0.0001;
/** Margin after the envelope ends before the source stops. */
const TAIL = 0.02;
const DEFAULT_ATTACK = 0.003;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** One second of seeded white noise per context, so every render is reproducible. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseBuffers.get(ctx);
  if (buf) return buf;
  buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let s = 0x2f6b1d3;
  for (let i = 0; i < data.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    data[i] = (s / 0xffffffff) * 2 - 1;
  }
  noiseBuffers.set(ctx, buf);
  return buf;
}

function envelope(g: GainNode, t: number, peak: number, attack: number, dur: number): void {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur);
}

function filterNode(ctx: BaseAudioContext, f: FilterSpec, t: number, dur: number): BiquadFilterNode {
  const bq = ctx.createBiquadFilter();
  bq.type = f.type;
  bq.Q.value = f.q ?? 0.7;
  bq.frequency.setValueAtTime(f.freq, t);
  if (f.to !== undefined) bq.frequency.exponentialRampToValueAtTime(f.to, t + dur);
  return bq;
}

/** Connect `src → [filter] → gain → out`, start at `t`, stop after the envelope, and free the nodes on end. */
function wire(out: Out, src: AudioScheduledSourceNode, g: GainNode, filter: BiquadFilterNode | null, t: number, dur: number): AudioScheduledSourceNode {
  if (filter) src.connect(filter).connect(g);
  else src.connect(g);
  g.connect(out.node);
  src.onended = () => {
    src.disconnect();
    filter?.disconnect();
    g.disconnect();
  };
  src.start(t);
  src.stop(t + dur + TAIL);
  out.track?.(src);
  return src;
}

/** An oscillator with a fast attack and an exponential decay to silence by `t + dur`. */
export function tone(out: Out, t: number, s: ToneSpec): AudioScheduledSourceNode {
  const { ctx } = out;
  const osc = ctx.createOscillator();
  osc.type = s.type ?? "sine";
  osc.frequency.setValueAtTime(s.freq, t);
  if (s.to !== undefined) osc.frequency.exponentialRampToValueAtTime(s.to, t + (s.glide ?? s.dur));
  const g = ctx.createGain();
  envelope(g, t, s.gain, s.attack ?? DEFAULT_ATTACK, s.dur);
  return wire(out, osc, g, s.filter ? filterNode(ctx, s.filter, t, s.dur) : null, t, s.dur);
}

/** White noise through one filter, with the same envelope as `tone`. */
export function noise(out: Out, t: number, s: NoiseSpec): AudioScheduledSourceNode {
  const { ctx } = out;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const g = ctx.createGain();
  envelope(g, t, s.gain, s.attack ?? DEFAULT_ATTACK, s.dur);
  return wire(out, src, g, filterNode(ctx, s.filter, t, s.dur), t, s.dur);
}
