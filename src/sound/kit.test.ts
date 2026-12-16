import { afterEach, describe, expect, test } from "bun:test";
import { SoundKit } from "./kit";
import { CUE_NAMES, type CueName } from "./cues";
import { FakeAudioContext, FakeFilter, FakeGain, FakeOscillator, memoryStorage } from "./test-audio";

function makeKit(opts: { enabled?: boolean; unlocked?: boolean; storage?: ReturnType<typeof memoryStorage> } = {}) {
  const ctx = new FakeAudioContext();
  const storage = opts.storage ?? memoryStorage();
  const kit = new SoundKit({ context: () => ctx as unknown as BaseAudioContext, storage });
  if (opts.enabled ?? true) kit.enabled = true;
  if (opts.unlocked ?? true) kit.unlock();
  return { kit, ctx, storage };
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "visibilityState", { value: hidden ? "hidden" : "visible", configurable: true });
}

afterEach(() => setHidden(false));

describe("every cue", () => {
  for (const name of CUE_NAMES) {
    test(`${name}: schedules sources that reach the output, start now and stop by themselves`, () => {
      const { kit, ctx } = makeKit();
      ctx.currentTime = 2;
      expect(kit.play(name as CueName)).toBe(true);
      const started = ctx.sources().filter((s) => s.startAt !== null);
      expect(started.length).toBeGreaterThan(0);
      for (const s of started) {
        expect(s.startAt!).toBeGreaterThanOrEqual(2);
        expect(s.stopAt).not.toBeNull();
        expect(s.stopAt! - 2).toBeLessThan(1);
        expect(ctx.reaches(s)).toBe(true);
      }
      const voices = ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain && n.gain.events.some((e) => e.type === "linear"));
      expect(voices.length).toBeGreaterThan(0);
      for (const g of voices) expect(g.gain.peak()).toBeLessThan(0.5);
      ctx.advance(1);
      expect(ctx.live()).toEqual([]);
      expect(started.every((s) => s.disconnected)).toBe(true);
    });

    test(`${name}: silent while off, before a gesture, and while the page is hidden`, () => {
      const off = makeKit({ enabled: false });
      expect(off.kit.play(name as CueName)).toBe(false);
      const locked = makeKit({ unlocked: false });
      expect(locked.kit.play(name as CueName)).toBe(false);
      const hidden = makeKit();
      setHidden(true);
      expect(hidden.kit.play(name as CueName)).toBe(false);
      setHidden(false);
      for (const { ctx } of [off, locked, hidden]) expect(ctx.sources()).toEqual([]);
    });
  }
});

describe("gates", () => {
  test("the first gesture after a refused play unlocks audio", () => {
    const { kit, ctx } = makeKit({ unlocked: false });
    expect(kit.unlocked).toBe(false);
    expect(kit.play("click")).toBe(false);
    window.dispatchEvent(new Event("pointerdown"));
    expect(kit.unlocked).toBe(true);
    expect(kit.play("click")).toBe(true);
    expect(ctx.sources().length).toBeGreaterThan(0);
  });

  test("a hidden page mutes the master, and it returns on visibility", () => {
    const { kit, ctx } = makeKit();
    kit.play("click");
    const master = ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain && n.outputs.includes(ctx.destination))!;
    setHidden(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(master.gain.events.at(-1)).toMatchObject({ type: "target", value: 0 });
    setHidden(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(master.gain.events.at(-1)).toMatchObject({ type: "target", value: kit.volume });
  });

  test("the same cue retriggered within the gap is dropped; another cue is not", () => {
    const { kit, ctx } = makeKit();
    expect(kit.play("click")).toBe(true);
    expect(kit.play("click")).toBe(false);
    expect(kit.play("select")).toBe(true);
    ctx.advance(0.05);
    expect(kit.play("click")).toBe(true);
  });

  test("a context that cannot be created leaves every call a no-op", () => {
    const kit = new SoundKit({ context: () => null, storage: memoryStorage() });
    kit.enabled = true;
    expect(kit.unlock()).toBe(false);
    expect(kit.play("success")).toBe(false);
    expect(kit.hold().active).toBe(false);
    expect(() => kit.loading()()).not.toThrow();
  });

  test("reducedMotion reports the preference and does not mute", () => {
    const { kit } = makeKit();
    expect(typeof kit.reducedMotion).toBe("boolean");
    expect(kit.play("click")).toBe(true);
  });
});

describe("state", () => {
  test("off by default; on/off and volume persist and restore", () => {
    const storage = memoryStorage();
    const a = new SoundKit({ context: () => null, storage });
    expect(a.enabled).toBe(false);
    expect(a.volume).toBe(0.6);
    a.enabled = true;
    a.volume = 1.7;
    expect(a.volume).toBe(1);
    expect(storage.map.get("talos:sound")).toBe("on");
    expect(storage.map.get("talos:sound-volume")).toBe("1");
    const b = new SoundKit({ context: () => null, storage });
    expect(b.enabled).toBe(true);
    expect(b.volume).toBe(1);
    a.volume = Number.NaN;
    expect(a.volume).toBe(1);
  });

  test("a change notifies subscribers and fires talos:sound on the document", () => {
    const kit = new SoundKit({ context: () => null, storage: memoryStorage() });
    const seen: unknown[] = [];
    const events: CustomEvent[] = [];
    const unsub = kit.subscribe((s) => seen.push(s));
    const onEvent = (e: Event) => events.push(e as CustomEvent);
    document.addEventListener("talos:sound", onEvent);
    kit.enabled = true;
    kit.volume = 0.2;
    kit.enabled = true;
    unsub();
    kit.enabled = false;
    document.removeEventListener("talos:sound", onEvent);
    expect(seen).toEqual([{ enabled: true, volume: 0.6 }, { enabled: true, volume: 0.2 }]);
    expect(events.map((e) => e.detail)).toEqual([...seen, { enabled: false, volume: 0.2 }]);
    expect(events.every((e) => e.bubbles && e.composed)).toBe(true);
  });

  test("volume sets the master gain", () => {
    const { kit, ctx } = makeKit();
    kit.play("click");
    kit.volume = 0.25;
    const master = ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain && n.outputs.includes(ctx.destination))!;
    expect(master.gain.events.at(-1)).toMatchObject({ type: "target", value: 0.25 });
  });
});

describe("variation", () => {
  test("type varies key to key", () => {
    const { kit, ctx } = makeKit();
    const freqs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const before = ctx.nodes.length;
      kit.play("type");
      const filter = ctx.nodes.slice(before).find((n): n is FakeFilter => n instanceof FakeFilter)!;
      freqs.push(filter.frequency.events[0].value);
      ctx.advance(0.05);
    }
    expect(new Set(freqs).size).toBe(4);
  });

  test("select climbs with the option index", () => {
    const { kit, ctx } = makeKit();
    const pitch = (index: number) => {
      const before = ctx.nodes.length;
      kit.play("select", { index });
      ctx.advance(0.05);
      return (ctx.nodes.slice(before).find((n) => n instanceof FakeOscillator) as FakeOscillator).frequency.events[0].value;
    };
    const run = [0, 1, 2, 3, 4, 5].map(pitch);
    expect(run).toEqual([...run].sort((a, b) => a - b));
    expect(new Set(run).size).toBe(6);
  });
});

describe("hold", () => {
  test("progress raises the build; finish stops every build source and plays the finish cue", () => {
    const { kit, ctx } = makeKit();
    const hold = kit.hold();
    expect(hold.active).toBe(true);
    const build = ctx.sources();
    expect(build.length).toBe(3);
    expect(build.every((s) => s.stopAt === null)).toBe(true);
    ctx.advance(0.1);
    hold.progress(0.5);
    hold.progress(1);
    const body = build[0] as FakeOscillator;
    const targets = body.frequency.events.filter((e) => e.type === "target").map((e) => e.value);
    expect(targets[1]).toBeGreaterThan(targets[0]);
    hold.finish();
    expect(hold.active).toBe(false);
    for (const s of build) expect(s.stopAt!).toBeLessThanOrEqual(ctx.currentTime + 0.1);
    expect(ctx.sources().length).toBeGreaterThan(3);
    hold.finish();
    hold.cancel();
    hold.progress(0.2);
    ctx.advance(1);
    expect(ctx.live()).toEqual([]);
    expect(build.every((s) => s.disconnected)).toBe(true);
  });

  test("cancel drains the build and plays the cancel cue", () => {
    const { kit, ctx } = makeKit();
    const hold = kit.hold();
    hold.progress(0.3);
    hold.cancel();
    const cancelVoices = ctx.sources().slice(3);
    expect(cancelVoices.length).toBe(1);
    ctx.advance(1);
    expect(ctx.live()).toEqual([]);
  });

  test("turning the kit off silences a running hold", () => {
    const { kit, ctx } = makeKit();
    const hold = kit.hold();
    kit.enabled = false;
    expect(hold.active).toBe(false);
    ctx.advance(0.2);
    expect(ctx.live()).toEqual([]);
  });

  test("a refused hold is inert", () => {
    const { kit, ctx } = makeKit({ enabled: false });
    const hold = kit.hold();
    expect(hold.active).toBe(false);
    hold.progress(1);
    hold.finish();
    expect(ctx.sources()).toEqual([]);
  });
});

describe("loading", () => {
  test("ticks on the interval until stopped, then schedules nothing and leaves nothing running", async () => {
    const { kit, ctx } = makeKit();
    const stop = kit.loading({ interval: 0.1 });
    const ticksAt = () => [...new Set(ctx.sources().map((s) => s.startAt))];
    expect(ticksAt()).toEqual([0, 0.1]);
    ctx.advance(0.2);
    await Bun.sleep(80);
    expect(ticksAt().length).toBeGreaterThan(2);
    stop();
    const count = ctx.sources().length;
    for (const s of ctx.sources()) expect(s.stopAt!).toBeLessThanOrEqual(ctx.currentTime + 0.1);
    ctx.advance(0.5);
    await Bun.sleep(30);
    expect(ctx.sources().length).toBe(count);
    expect(ctx.live()).toEqual([]);
    stop();
  });

  test("turning the kit off stops a loading loop", async () => {
    const { kit, ctx } = makeKit();
    kit.loading({ interval: 0.1 });
    kit.enabled = false;
    const count = ctx.sources().length;
    ctx.advance(0.5);
    await Bun.sleep(30);
    expect(ctx.sources().length).toBe(count);
    expect(ctx.live()).toEqual([]);
  });

  test("a refused loading loop schedules nothing", async () => {
    const { kit, ctx } = makeKit({ unlocked: false });
    const stop = kit.loading();
    await Bun.sleep(20);
    stop();
    expect(ctx.sources()).toEqual([]);
  });
});
