/**
 * The 0.13 instrument contract, table-driven (docs/specs/0.13-instrument-contract.md §6).
 *
 * For every instrument and every shared attribute of spec §1 that applies to
 * it, two identical elements are mounted (a control and a twin); the attribute
 * is set on the twin AFTER connect; both get the same drive (a value change and
 * frames, for the motion attributes); then the rendered output must differ.
 * "Rendered output" is the shadow DOM, the host's style, the host attributes the
 * component writes (data-*, aria-*, role) and, for canvas instruments, the 2D
 * context calls. The attribute being set is excluded, so setting it can never
 * count as a change by itself.
 *
 * A `css:` entry is a motion switch that lives only in the shadow stylesheet
 * (a CSS pulse or sweep): the check is that the stylesheet carries the rule.
 * The printed matrix is the coverage report (set CONTRACT_MATRIX=1).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import "./index";
import { installFrames, settle } from "../../test/dom/frames";

const SHARED = [
  "value", "min", "max", "warn", "crit", "invert", "label", "unit", "precision", "format",
  "currency", "locale", "data", "cap", "duration", "static", "state", "updated-at", "stale-after",
] as const;
type Shared = (typeof SHARED)[number];

type El = HTMLElement & Record<string, unknown>;
interface Probe {
  /** Value set on the twin; default from DEFAULTS. */
  set?: string;
  /** Extra attributes on BOTH elements, so the attribute has something to act on. */
  base?: string;
  /** What both elements go through after the twin gets the attribute. */
  drive?: (el: El) => void;
  /** CSS-only switch: the selector the shadow stylesheet must carry. */
  css?: string;
}
interface Instrument {
  tag: string;
  base: string;
  setup?: (el: El) => void;
  canvas?: boolean;
  probes: Partial<Record<Shared, Probe | true>>;
}

const DEFAULTS: Record<Shared, string> = {
  value: "73", min: "-50", max: "400", warn: "10", crit: "20", invert: "", label: "Zeta",
  unit: "zz", precision: "2", format: "percent", currency: "USD", locale: "nl", data: "5 95 5",
  cap: "2", duration: "0", static: "", state: "offline", "updated-at": "", "stale-after": "10",
};

const ago = () => String(Date.now() - 60_000);
const setValue = (attr: string, v: string, frames = 2) => (el: El) => {
  el.setAttribute(attr, v);
  pendingFrames = frames;
};
let pendingFrames = 1;
const replay = (el: El) => {
  (el.replay as () => void)();
  pendingFrames = 2;
};

/** The state trio, shared by every instrument. */
const STATE: Partial<Record<Shared, Probe | true>> = {
  state: true,
  "updated-at": { base: `stale-after="10"` },
  "stale-after": { base: `updated-at="@ago"` },
};

/** Categorical items for the chart instruments; 12345.5 makes locale and precision visible. */
const CATEGORIES = [{ label: "a", value: 5 }, { label: "b", value: 45 }, { label: "c", value: 12345.5 }];

const INSTRUMENTS: Instrument[] = [
  {
    tag: "talos-stat", base: `value="40"`,
    probes: {
      value: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345.5" precision="1"` },
      duration: { set: "5000", drive: setValue("value", "90") }, static: { drive: setValue("value", "90") },
      ...STATE,
    },
  },
  {
    tag: "talos-gauge", base: `value="40"`,
    probes: {
      value: true, min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true,
      unit: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345" max="20000"` },
      duration: { drive: setValue("value", "90") }, static: { drive: setValue("value", "90") }, ...STATE,
    },
  },
  {
    tag: "talos-arc-picker", base: `value="40"`,
    probes: {
      value: true, min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true,
      unit: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345" max="20000"` }, ...STATE,
    },
  },
  {
    tag: "talos-meter", base: `value="40"`,
    probes: {
      value: true, min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true,
      unit: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345" max="20000"` },
      duration: { drive: setValue("value", "90") }, static: { drive: setValue("value", "90") }, ...STATE,
    },
  },
  {
    tag: "talos-range", base: `value="50" low="40" high="60"`,
    probes: {
      value: true, min: true, max: true, warn: { set: "5", base: `value="70"` }, crit: { set: "5", base: `value="70"` },
      invert: true, label: true, unit: true, precision: true, format: true,
      currency: { base: `format="currency"` }, locale: { base: `value="12345" max="20000"` },
      duration: { drive: setValue("value", "90") }, static: { drive: setValue("value", "90") }, ...STATE,
    },
  },
  {
    tag: "talos-readout", base: `value="40"`,
    probes: {
      value: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345.5" precision="1"` },
      duration: { drive: setValue("value", "99999") }, static: { drive: setValue("value", "99999") }, ...STATE,
    },
  },
  {
    tag: "talos-compass", base: `heading="10" target="30"`,
    probes: {
      warn: { set: "5" }, crit: { set: "5" }, invert: { base: `warn="5"` }, label: true, precision: true,
      duration: { drive: setValue("heading", "200") }, static: { drive: setValue("heading", "200") }, ...STATE,
    },
  },
  {
    tag: "talos-odometer", base: `value="40"`,
    probes: {
      value: true, label: true, unit: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345" group` },
      duration: { set: "900", drive: setValue("value", "41") }, static: { drive: setValue("value", "41") }, ...STATE,
    },
  },
  {
    tag: "talos-delta", base: `value="10" from="5"`,
    probes: {
      value: true, label: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `value="12345.5" from="0" precision="1"` }, ...STATE,
    },
  },
  {
    tag: "talos-dots", base: `value="3" total="8"`,
    probes: { value: true, warn: { set: "2" }, crit: { set: "2" }, invert: { base: `warn="5"` }, label: true, ...STATE },
  },
  {
    tag: "talos-led", base: `value="40"`,
    probes: {
      value: { base: `warn="50"` }, warn: true, crit: true, invert: { base: `warn="30"` }, label: true,
      static: { css: ":host([live][static]) .dot" }, ...STATE,
    },
  },
  {
    tag: "talos-flow", base: `rate="40"`,
    probes: {
      warn: true, crit: true, invert: { base: `warn="30"` }, label: true, precision: true,
      locale: { base: `rate="12345" max="20000"` }, static: true, ...STATE,
    },
  },
  {
    tag: "talos-spark", base: `data="10 40 60"`,
    probes: {
      min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, precision: true,
      locale: { base: `data="1 12345.5"` }, data: true, cap: true, ...STATE,
    },
  },
  {
    tag: "talos-trend", base: `data="10 40 60"`,
    probes: {
      value: true, min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true,
      unit: true, precision: true, format: true, currency: { base: `format="currency"` },
      locale: { base: `data="1 12345"` }, data: true, cap: true, ...STATE,
    },
  },
  {
    tag: "talos-chart", base: `data="10 40 60"`,
    probes: {
      min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` }, locale: { base: `data="1 12345"` },
      data: true, duration: { drive: replay }, static: { drive: replay }, ...STATE,
    },
  },
  {
    tag: "talos-stat-chart", base: `data="10 40"`,
    probes: {
      warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true, precision: true, format: true,
      currency: { base: `format="currency"` }, locale: { base: `data="1 12345"` }, data: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-multiples", base: ``, setup: (el) => (el.series = [{ values: [10, 40, 60] }, { values: [5, 95] }]),
    probes: {
      min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` }, locale: { base: `precision="1"` }, ...STATE,
    },
  },
  {
    tag: "talos-scatter", base: ``,
    setup: (el) => (el.series = [{ points: [{ x: 1, y: 10 }, { x: 3, y: 12345.5 }] }, { points: [{ x: 2, y: 40, size: 5 }] }]),
    probes: { min: true, max: true, label: true, precision: true, format: true, locale: true, ...STATE },
  },
  {
    tag: "talos-swarm", base: `data="5 95 5"`,
    probes: {
      min: true, max: true, label: true, unit: true, precision: true, format: true, locale: { base: `data="1 12345.5"` },
      data: { set: "1 2 3" }, ...STATE,
    },
  },
  {
    tag: "talos-ridge", base: ``, setup: (el) => (el.groups = [{ label: "a", values: [10, 12, 14] }, { label: "b", values: [40, 45] }]),
    probes: { min: true, max: true, label: true, unit: true, precision: true, format: true, ...STATE },
  },
  {
    tag: "talos-horizon", base: ``, setup: (el) => (el.series = [{ values: [10, -40, 60] }, { values: [5, 95] }]),
    probes: { max: true, label: true, unit: true, precision: true, format: true, ...STATE },
  },
  {
    tag: "talos-slope", base: ``, setup: (el) => (el.series = [{ values: [10, 40] }, { values: [12345.5, 20] }]),
    probes: { min: true, max: true, label: true, precision: true, format: true, locale: true, ...STATE },
  },
  {
    tag: "talos-percentile", base: `p50="10" p90="30" p99="45"`,
    probes: {
      min: true, max: true, warn: { set: "40" }, crit: { set: "40" }, invert: { base: `warn="40"` }, label: true,
      unit: true, precision: { set: "1" }, locale: { base: `p50="12345" max="20000"` },
      duration: { set: "90" }, static: true, ...STATE,
    },
  },
  {
    tag: "talos-histogram", base: ``, setup: (el) => (el.values = [5, 15, 45, 55, 85, 95]),
    probes: { min: true, max: true, warn: { set: "50" }, crit: { set: "50" }, invert: { base: `warn="50"` }, label: true, ...STATE },
  },
  {
    tag: "talos-orbital", base: ``,
    setup: (el) => (el.nodes = [{ id: "a", value: 50, rate: 40 }, { id: "b", value: 80 }, { id: "c", value: 12345.5 }]),
    probes: {
      warn: { set: "40" }, crit: { set: "40" }, invert: true, label: true, precision: { set: "1" }, locale: true,
      static: { drive: () => (pendingFrames = 4) }, ...STATE,
    },
  },
  {
    tag: "talos-matrix", base: `cols="4" rows="2"`, canvas: true,
    setup: (el) => (el.cells = [10, 50, 75, 95, 80, 85, 75, 95]),
    probes: { warn: { set: "40" }, crit: { set: "40" }, invert: { base: `warn="70"` }, label: true, ...STATE },
  },
  {
    tag: "talos-status", base: `channels="ok,warn" scan`,
    probes: { label: true, static: { css: ":host([scan][static]) .bar::after" }, ...STATE },
  },
  {
    tag: "talos-ticker", base: ``,
    setup: (el) => (el.events = [{ msg: "a", time: "00:00:01" }, { msg: "b", time: "00:00:02" }]),
    probes: {
      label: true, cap: { set: "1" }, duration: true,
      static: { drive: (el) => (el.push as (e: object) => void)({ msg: "c", time: "00:00:03" }) }, ...STATE,
    },
  },
  {
    tag: "talos-plane", base: `slots="4"`, setup: (el) => (el.sats = [{ band: 0 }, { band: 1 }]),
    probes: { label: true, ...STATE },
  },
  {
    tag: "talos-spacecraft", base: ``, setup: (el) => (el.parts = { gpu: { band: 1, value: 3 } }),
    probes: { label: true, ...STATE },
  },
  {
    tag: "talos-groundtrack", base: ``, canvas: true, setup: (el) => (el.sats = [{ lon: 0, lat: 0, band: 1 }]),
    probes: { label: true, ...STATE },
  },
  {
    tag: "talos-bars", base: ``, setup: (el) => (el.items = CATEGORIES),
    probes: {
      min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` }, locale: true,
      duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-treemap", base: ``, setup: (el) => (el.items = CATEGORIES),
    probes: {
      warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true, precision: true, format: true,
      currency: { base: `format="currency"` }, locale: true, duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-rings", base: ``, setup: (el) => (el.items = CATEGORIES),
    probes: {
      max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true, precision: true,
      format: true, currency: { base: `format="currency"` }, locale: true, duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-waterfall", base: ``, setup: (el) => (el.items = CATEGORIES),
    probes: {
      min: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` }, locale: true,
      duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-sunburst", base: ``, setup: (el) => (el.items = CATEGORIES),
    probes: {
      label: true, unit: true, precision: true, format: true, currency: { base: `format="currency"` }, locale: true,
      duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-ribbon", base: ``,
    setup: (el) => {
      el.categories = ["x", "y"];
      el.series = [{ label: "a", values: [5, 12345.5] }, { label: "b", values: [45, 3] }];
    },
    probes: {
      label: true, unit: true, precision: true, format: true, currency: { base: `format="currency"` }, locale: true,
      duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-share", base: `value="40"`,
    probes: {
      value: true, max: true, warn: true, crit: true, invert: { base: `warn="30"` }, label: true, unit: true,
      precision: true, format: true, currency: { base: `format="currency"` }, locale: { base: `value="12345.5" max="20000"` },
      duration: true, static: true, ...STATE,
    },
  },
  {
    tag: "talos-world-clock", base: `zones="Europe/Amsterdam Asia/Tokyo" value="1797422400000"`,
    probes: { value: true, label: true, locale: true, ...STATE },
  },
  {
    tag: "talos-seat-map", base: `rows="3" cols="4" taken="A2" value="B1"`,
    probes: { label: true, ...STATE },
  },
  {
    tag: "talos-journey", base: `current="1" progress="0.5"`,
    setup: (el) => {
      el.stages = [{ label: "Picked up", at: "2026-12-14T09:12:00Z" }, { label: "Hub", at: "2026-12-15T21:40:00Z" }, { label: "Delivered", at: "2026-12-16T15:00:00Z" }];
    },
    probes: { label: true, locale: true, static: { css: ":host([static]) li .node::after" }, ...STATE },
  },
];

// ── harness ────────────────────────────────────────────────────────────────

const ctxLog = new WeakMap<HTMLCanvasElement, string[]>();
function fakeCtx(canvas: HTMLCanvasElement): unknown {
  const log: string[] = [];
  ctxLog.set(canvas, log);
  return new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : (...args: unknown[]) => log.push(`${String(k)}(${args.join(",")})`)),
    set: (t, k, v) => {
      log.push(`${String(k)}=${v}`);
      t[k as string] = v;
      return true;
    },
  });
}
class FakeRO {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
const origGetContext = HTMLCanvasElement.prototype.getContext;
const origRO = globalThis.ResizeObserver;
beforeAll(() => {
  (HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = function (this: HTMLCanvasElement) {
    return fakeCtx(this);
  };
  (globalThis as { ResizeObserver: unknown }).ResizeObserver = FakeRO;
});
afterAll(() => {
  HTMLCanvasElement.prototype.getContext = origGetContext;
  (globalThis as { ResizeObserver: unknown }).ResizeObserver = origRO;
});

let frames: ReturnType<typeof installFrames>;
beforeEach(() => {
  frames = installFrames();
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
  frames.restore();
});

const INPUTS = new Set<string>([...SHARED, "heading", "target", "low", "high", "rate", "from", "total", "p50", "p90", "p99", "channels", "scan", "cols", "rows", "slots", "group"]);

function snapshot(el: El): string {
  const host = [...el.attributes]
    .filter((a) => !INPUTS.has(a.name))
    .map((a) => `${a.name}=${a.value}`)
    .sort()
    .join(" ");
  const canvases = [...el.shadowRoot!.querySelectorAll("canvas")].map((c) => (ctxLog.get(c) ?? []).join(";"));
  return `${host}\n${el.style.cssText}\n${el.shadowRoot!.innerHTML}\n${canvases.join("\n")}`;
}

function resolve(raw: string): string {
  return raw.replace("@ago", ago());
}

async function pair(inst: Instrument, attr: Shared, probe: Probe): Promise<[El, El]> {
  // Probe attributes first: on a duplicate the HTML parser keeps the first.
  const base = resolve(`${probe.base ?? ""} ${inst.base}`);
  document.body.innerHTML = `<${inst.tag} ${base}></${inst.tag}><${inst.tag} ${base}></${inst.tag}>`;
  const [control, twin] = [...document.body.children] as El[];
  for (const el of [control, twin]) inst.setup?.(el);
  await settle();
  frames.flush(1);

  const set = probe.set ?? (attr === "updated-at" ? ago() : DEFAULTS[attr]);
  twin.setAttribute(attr, set);
  pendingFrames = 1;
  for (const el of [control, twin]) probe.drive?.(el);
  await settle();
  frames.flush(pendingFrames);
  await settle();
  return [control, twin];
}

const rows: string[] = [];

describe("shared attribute set after connect changes the render", () => {
  for (const inst of INSTRUMENTS) {
    const cells = SHARED.map((a) => (inst.probes[a] ? (typeof inst.probes[a] === "object" && (inst.probes[a] as Probe).css ? "css" : "✓") : "–"));
    rows.push(`| ${inst.tag.replace("talos-", "")} | ${cells.join(" | ")} |`);
    for (const attr of SHARED) {
      const entry = inst.probes[attr];
      if (!entry) continue;
      const probe: Probe = entry === true ? {} : entry;
      test(`${inst.tag} ${attr}`, async () => {
        if (probe.css) {
          const el = document.createElement(inst.tag);
          const css = [...el.shadowRoot!.querySelectorAll("style")].map((s) => s.textContent).join("\n");
          expect(css).toContain(probe.css);
          return;
        }
        const [control, twin] = await pair(inst, attr, probe);
        expect(snapshot(twin)).not.toBe(snapshot(control));
      });
    }
  }
});

afterAll(() => {
  if (!process.env.CONTRACT_MATRIX) return;
  console.log(`| instrument | ${SHARED.join(" | ")} |\n|${"---|".repeat(SHARED.length + 1)}\n${rows.join("\n")}`);
});

describe("every instrument observes the state trio", () => {
  test.each(INSTRUMENTS.map((i) => i.tag))("%s", (tag) => {
    const ctor = customElements.get(tag) as unknown as { observedAttributes: string[] };
    for (const a of ["state", "updated-at", "stale-after"]) expect(ctor.observedAttributes).toContain(a);
  });
});
