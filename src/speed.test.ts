import { afterEach, describe, expect, test } from "bun:test";
import { SPEED_KEY, constrainedDevice, fpsFromIntervals, initSpeedGuard } from "./speed";
import { motionOff } from "./wc/bands";

const root = document.documentElement;
const savedRaf = globalThis.requestAnimationFrame;
const savedCaf = globalThis.cancelAnimationFrame;

/** rAF that runs every `ms` of real time with timestamps `ms` apart. */
function frameEvery(ms: number) {
  let t = 0;
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb((t += ms)), 1) as unknown as number) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame;
}

afterEach(() => {
  globalThis.requestAnimationFrame = savedRaf;
  globalThis.cancelAnimationFrame = savedCaf;
  root.removeAttribute("data-talos-speed");
  sessionStorage.clear();
});

describe("speed guard (./speed)", () => {
  test("device hints: data saver, two cores or two GB mark the device constrained", () => {
    expect(constrainedDevice({ connection: { saveData: true } })).toBe(true);
    expect(constrainedDevice({ hardwareConcurrency: 2 })).toBe(true);
    expect(constrainedDevice({ deviceMemory: 1 })).toBe(true);
    expect(constrainedDevice({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
    expect(constrainedDevice({})).toBe(false);
  });

  test("frame rate is the median interval after the first two frames", () => {
    expect(fpsFromIntervals([200, 200, 16, 17, 16, 50, 16])).toBeCloseTo(1000 / 16, 3);
    expect(fpsFromIntervals([16])).toBe(Infinity);
  });

  test("a slow frame rate sets data-talos-speed=low, fires talos:speed, keeps the verdict and stills motion", async () => {
    frameEvery(50); // 20 fps
    let seen: unknown;
    root.addEventListener("talos:speed", (e) => (seen = (e as CustomEvent).detail.speed), { once: true });
    expect(await initSpeedGuard({ sampleMs: 80 })).toBe("low");
    expect(root.getAttribute("data-talos-speed")).toBe("low");
    expect(seen).toBe("low");
    expect(sessionStorage.getItem(SPEED_KEY)).toBe("low");
    expect(motionOff(document.createElement("div"))).toBe(true);
  });

  test("a fast frame rate is normal and leaves motion on", async () => {
    frameEvery(16);
    expect(await initSpeedGuard({ sampleMs: 80 })).toBe("normal");
    expect(root.getAttribute("data-talos-speed")).toBe("normal");
    expect(motionOff(document.createElement("div"))).toBe(false);
  });

  test("an attribute the page set wins over the probe, and a kept verdict skips it", async () => {
    frameEvery(50);
    root.setAttribute("data-talos-speed", "normal");
    expect(await initSpeedGuard({ sampleMs: 80 })).toBe("normal");
    root.removeAttribute("data-talos-speed");
    sessionStorage.setItem(SPEED_KEY, "normal");
    expect(await initSpeedGuard({ sampleMs: 80 })).toBe("normal");
  });
});
