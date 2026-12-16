/**
 * A recording stand-in for BaseAudioContext, for the sound tests: it keeps
 * every node, every connection and every scheduled parameter change, and
 * `advance(dt)` moves the clock and fires `onended` on sources whose stop
 * time has passed. Only the surface synth.ts, cues.ts and kit.ts use.
 */

export interface ParamEvent {
  type: "set" | "linear" | "exp" | "target" | "cancel";
  value: number;
  time: number;
}

export class FakeParam {
  readonly events: ParamEvent[] = [];
  constructor(public value = 0) {}
  private push(type: ParamEvent["type"], value: number, time: number) {
    if (!Number.isFinite(value) || !Number.isFinite(time)) throw new RangeError(`non-finite ${type}(${value}, ${time})`);
    if (type === "exp" && value <= 0) throw new RangeError("exponential ramp to a non-positive value");
    this.events.push({ type, value, time });
    return this;
  }
  setValueAtTime(v: number, t: number) {
    return this.push("set", v, t);
  }
  linearRampToValueAtTime(v: number, t: number) {
    return this.push("linear", v, t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    return this.push("exp", v, t);
  }
  setTargetAtTime(v: number, t: number, _c: number) {
    return this.push("target", v, t);
  }
  cancelScheduledValues(t: number) {
    return this.push("cancel", 0, t);
  }
  /** The highest value any event schedules. */
  peak(): number {
    return Math.max(...this.events.map((e) => e.value));
  }
}

export class FakeNode {
  outputs: Array<FakeNode | FakeParam> = [];
  disconnected = false;
  constructor(
    readonly ctx: FakeAudioContext,
    readonly kind: string,
  ) {
    ctx.nodes.push(this);
  }
  connect<T extends FakeNode | FakeParam>(dest: T): T {
    this.outputs.push(dest);
    return dest;
  }
  disconnect() {
    this.outputs = [];
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor(ctx: FakeAudioContext) {
    super(ctx, "gain");
  }
}

export class FakeFilter extends FakeNode {
  type = "lowpass";
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
  constructor(ctx: FakeAudioContext) {
    super(ctx, "filter");
  }
}

export class FakeSource extends FakeNode {
  startAt: number | null = null;
  stopAt: number | null = null;
  ended = false;
  onended: ((e: Event) => void) | null = null;
  start(t = 0) {
    if (this.startAt !== null) throw new Error("InvalidStateError: started twice");
    this.startAt = t;
  }
  stop(t = 0) {
    if (this.startAt === null) throw new Error("InvalidStateError: stop before start");
    this.stopAt = t;
  }
}

export class FakeOscillator extends FakeSource {
  type = "sine";
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  constructor(ctx: FakeAudioContext) {
    super(ctx, "oscillator");
  }
}

export class FakeBufferSource extends FakeSource {
  buffer: unknown = null;
  constructor(ctx: FakeAudioContext) {
    super(ctx, "buffer");
  }
}

export class FakeAudioContext {
  currentTime = 0;
  readonly sampleRate = 8000;
  state: "running" | "suspended" = "running";
  readonly nodes: FakeNode[] = [];
  readonly destination: FakeNode;
  constructor() {
    this.destination = new FakeNode(this, "destination");
  }
  createGain() {
    return new FakeGain(this);
  }
  createBiquadFilter() {
    return new FakeFilter(this);
  }
  createOscillator() {
    return new FakeOscillator(this);
  }
  createBufferSource() {
    return new FakeBufferSource(this);
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { length, sampleRate, getChannelData: () => data };
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  /** Every source node created so far. */
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
  }
  /** Sources started but not ended. */
  live(): FakeSource[] {
    return this.sources().filter((s) => s.startAt !== null && !s.ended);
  }
  /** Move the clock and end every source whose stop time has passed. */
  advance(dt: number) {
    this.currentTime += dt;
    for (const s of this.sources()) {
      if (!s.ended && s.stopAt !== null && s.stopAt <= this.currentTime) {
        s.ended = true;
        s.onended?.(new Event("ended"));
      }
    }
  }
  /** Whether `node` reaches the destination through its connections. */
  reaches(node: FakeNode, seen = new Set<FakeNode>()): boolean {
    if (node === this.destination) return true;
    if (seen.has(node)) return false;
    seen.add(node);
    return node.outputs.some((o) => o instanceof FakeNode && this.reaches(o, seen));
  }
}

/** A Storage stand-in over a Map. */
export function memoryStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}
