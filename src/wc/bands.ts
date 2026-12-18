/**
 * Shared health-band logic for the data-binding instruments.
 *
 * The threshold model is uniform across the library: a value crosses into
 * `warning` at the `warn` attribute and `critical` at the `crit` attribute.
 * Thresholds are read live from the element's attributes; when an attribute is
 * absent that band simply never triggers (no implicit default — the absence is
 * the contract). <talos-gauge> and <talos-meter> share this exact behaviour.
 *
 * DIRECTION. By default "high = bad": the band trips when value RISES to/past
 * the threshold (CPU, heap, error rate). Some signals are "low = bad" — frame
 * rate, coolant reserve, battery, signal strength — where danger is a value
 * FALLING. Add the `invert` attribute and the comparison flips: warning/critical
 * trip when value drops to/below the threshold. This keeps the form honest (a
 * dangerously low reading reads red) without a separate inverted instrument.
 *
 *   <talos-gauge value="20" warn="40" crit="20" invert>  → 20 ≤ crit → critical
 *
 * Attributes (read by bandOf and motionOff):
 *   warn    value at/after which the band is warning; absent: never warning
 *           (range min..max step 1)
 *   crit    value at/after which the band is critical; absent: never critical
 *           (range min..max step 1)
 *   invert  low = bad: the band trips as the value falls (flag)
 *   static  holds this element still: no tween, scramble, roll or orbit (flag)
 *
 * NOTE: <talos-orbital> deliberately uses *defaulted* thresholds (warn=70 /
 * crit=90) and no `invert`, so it does NOT use this helper; it still maps to the
 * same `Band` names and `--_nominal/--_warning/--_critical` tokens.
 */
export type Band = "nominal" | "warning" | "critical";

/**
 * Resolve the health band for `value` from the element's warn/crit attrs.
 * Honours `invert` (low = bad) when the attribute is present.
 */
export function bandOf(el: Element, value: number): Band {
  const crit = el.getAttribute("crit");
  const warn = el.getAttribute("warn");
  const invert = el.hasAttribute("invert");
  // High-bad (default): value >= threshold. Low-bad (invert): value <= threshold.
  const trips = (t: string) =>
    invert ? value <= parseFloat(t) : value >= parseFloat(t);
  if (crit !== null && trips(crit)) return "critical";
  if (warn !== null && trips(warn)) return "warning";
  return "nominal";
}

/**
 * The local CSS custom property a band maps to inside an instrument's shadow
 * root. The canonical band-token names mirror the `Band` union exactly:
 * `--_nominal` / `--_warning` / `--_critical`. Use with {@link BAND_TOKENS_CSS}.
 */
export function bandColorVar(band: Band): string {
  return band === "critical"
    ? "--_critical"
    : band === "warning"
      ? "--_warning"
      : "--_nominal";
}

/**
 * The band-token block every instrument opens its `:host` with. One source of
 * truth for the three health colours (and their palette fallbacks), so a
 * retheme via `--talos-success/warning/danger` reaches every instrument and the
 * local names (`--_nominal/--_warning/--_critical`, mirroring `Band`) never fork.
 * Inject as the first declarations inside `:host { … }`.
 */
export const BAND_TOKENS_CSS = /* css */ `
  --_nominal: var(--talos-success, hsl(140 90% 60%));
  --_warning: var(--talos-warning, hsl(38 92% 60%));
  --_critical: var(--talos-danger, hsl(0 80% 65%));`;

/**
 * The non-colour band glyph (WCAG 1.4.1): ▲ warning, ■ critical, none for
 * nominal. The one table behind {@link BAND_CUE_CSS} and {@link bandCue}.
 */
export const BAND_GLYPH: Record<Band, string> = { nominal: "", warning: "▲", critical: "■" };

/** A glyph as a CSS string escape (`"\25B2"`), so the stylesheet stays ASCII. */
const cssGlyph = (band: Band) => `"\\${BAND_GLYPH[band].codePointAt(0)!.toString(16).toUpperCase()}"`;

/**
 * The band glyph followed by a space, for SVG text that cannot take a
 * `::before` (a percentile label, an orbital node label); empty for nominal
 * and no data.
 */
export function bandCue(band: Band | null): string {
  return band && BAND_GLYPH[band] ? `${BAND_GLYPH[band]} ` : "";
}

/**
 * The non-colour band cue (WCAG 1.4.1): warning and critical prefix the
 * readout (`part="readout"` or `part="num"`) with a shape glyph, ▲ and ■, in
 * the band colour, so the state reads in monochrome, forced colours and for
 * colour-blind users. An instrument with no readout places an empty
 * `part="cue"` element, which shows the glyph alone in the band colour and is
 * hidden while there is no band. `--_cue` holds the glyph for any other
 * placement (spark's gutter). Hide it with `::part(readout)::before { display: none }`
 * or `::part(cue) { display: none }`. Append inside the shadow `<style>`,
 * after the `:host` block.
 */
export const BAND_CUE_CSS = /* css */ `
  :host([data-band="warning"]) { --_cue: ${cssGlyph("warning")}; --_cue-color: var(--_warning); }
  :host([data-band="critical"]) { --_cue: ${cssGlyph("critical")}; --_cue-color: var(--_critical); }
  :is([part~="readout"], [part~="num"])::before {
    content: var(--_cue);
    margin-inline-end: 0.35em;
    font-size: 0.55em;
    vertical-align: 0.2em;
  }
  [part~="cue"] { color: var(--_cue-color); line-height: 1; }
  [part~="cue"]::before { content: var(--_cue); }
  :host(:not([data-band])) [part~="cue"] { display: none; }`;

/**
 * Read a finite number from an element attribute, falling back when the
 * attribute is absent or non-numeric. The uniform attribute-number parser for
 * every instrument (replaces the per-component `this.num()` copies).
 */
export function num(el: Element, attr: string, fallback: number): number {
  const v = parseFloat(el.getAttribute(attr) ?? "");
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Whether the user prefers reduced motion. Instruments use this to skip tweens
 * while keeping the static frame fully readable (the honesty clause). SSR-safe.
 */
export function prefersReducedMotion(): boolean {
  return mediaMatches(REDUCED_MOTION);
}

/**
 * The root attributes that hold the whole page still: `data-talos-motion="off"`
 * (the page motion switch, `@j_shelfwood/talos-ui/motion`) and
 * `data-talos-speed="low"` (the slow-device guard, `@j_shelfwood/talos-ui/speed`).
 * tokens.css turns either into `--talos-still: none`, which every shadow-root
 * animation and transition reads, and talos.css stops light-DOM motion.
 */
export const PAGE_MOTION_ATTRS = ["data-talos-motion", "data-talos-speed"] as const;

/** Whether the page root holds every talos motion still. SSR-safe (false). */
export function pageStill(): boolean {
  const root = typeof document === "undefined" ? null : document.documentElement;
  if (!root) return false;
  return root.getAttribute("data-talos-motion") === "off" || root.getAttribute("data-talos-speed") === "low";
}

/**
 * Whether the page as a whole wants no motion: the user's reduced-motion
 * preference or a root switch ({@link pageStill}). Page-level layers (the
 * ambient crosshair) gate on this; elements use {@link motionOff}.
 */
export function pageMotionOff(): boolean {
  return prefersReducedMotion() || pageStill();
}

/**
 * Whether `el` should hold still: its own `static` attribute (a per-element
 * motion off switch: no tween, no scramble, no orbit), the user's
 * reduced-motion preference, or the page switch. Every animated instrument
 * gates on this.
 */
export function motionOff(el: Element): boolean {
  return el.hasAttribute("static") || pageMotionOff();
}

/**
 * Call `onChange(off)` whenever {@link pageMotionOff} may have flipped: the
 * reduced-motion query or a root switch attribute. Returns the unsubscribe.
 */
export function watchPageMotion(onChange: (off: boolean) => void): () => void {
  const fire = () => onChange(pageMotionOff());
  const unwatch = watchReducedMotion(fire);
  const root = typeof document === "undefined" ? null : document.documentElement;
  if (!root || typeof MutationObserver === "undefined") return unwatch;
  const mo = new MutationObserver(fire);
  mo.observe(root, { attributes: true, attributeFilter: [...PAGE_MOTION_ATTRS] });
  return () => {
    unwatch();
    mo.disconnect();
  };
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** The one `matchMedia` call site of the library. `null` where there is none (SSR). */
function mediaQuery(query: string): MediaQueryList | null {
  return typeof matchMedia === "undefined" ? null : matchMedia(query);
}

/** Whether a media query matches now. SSR-safe (false without `matchMedia`). */
export function mediaMatches(query: string): boolean {
  return mediaQuery(query)?.matches ?? false;
}

/**
 * Call `onChange(matches)` whenever `query` flips. Returns the unsubscribe
 * function. SSR-safe and tolerant of engines without MediaQueryList events.
 */
export function watchMedia(query: string, onChange: (matches: boolean) => void): () => void {
  const mql = mediaQuery(query);
  if (!mql?.addEventListener) return () => {};
  const fn = (e: MediaQueryListEvent) => onChange(e.matches);
  mql.addEventListener("change", fn);
  return () => mql.removeEventListener("change", fn);
}

/** {@link watchMedia} for `prefers-reduced-motion: reduce`. */
export function watchReducedMotion(onChange: (reduced: boolean) => void): () => void {
  return watchMedia(REDUCED_MOTION, onChange);
}

/**
 * Re-apply properties that were set on an element before its class was
 * defined. Such a value lives as an own data property on the instance and
 * shadows the class accessor, so the setter never ran. Call from the
 * constructor or `connectedCallback` with every property-API name.
 */
export function upgradeProps(el: object, names: readonly string[]): void {
  const rec = el as Record<string, unknown>;
  for (const name of names) {
    if (!Object.prototype.hasOwnProperty.call(el, name)) continue;
    const v = rec[name];
    delete rec[name];
    rec[name] = v;
  }
}
/** Where a value sits against the [min, max] domain. */
export type RangeState = "under" | "over" | null;

export function rangeState(value: number, min: number, max: number): RangeState {
  return value < min ? "under" : value > max ? "over" : null;
}

/** Reflect an out-of-domain value as `data-range="over|under"` on the host. */
export function markRange(el: Element, state: RangeState): void {
  if (state) el.setAttribute("data-range", state);
  else el.removeAttribute("data-range");
}

/** The `value` attribute as a number; null when missing or non-finite (no data). */
export function readValue(el: Element): number | null {
  const v = parseFloat(el.getAttribute("value") ?? "");
  return Number.isFinite(v) ? v : null;
}

/** Mirror a `value` property write onto the attribute; null/NaN removes it (no data). */
export function writeValue(el: Element, v: number | string | null | undefined): void {
  if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) {
    el.removeAttribute("value");
  } else {
    el.setAttribute("value", String(v));
  }
}

/** Detail of the `talos:band` event. */
export interface BandEventDetail {
  from: Band;
  to: Band;
  value: number;
}

const lastBand = new WeakMap<Element, Band>();

/**
 * Reflect a band onto the host as `data-band="warning|critical"` (removed for
 * nominal, idle and no data). The attribute drives {@link BAND_CUE_CSS} and
 * gives consumers one selector for the state.
 */
export function markBand(el: Element, band: Severity | null): void {
  if (band === "warning" || band === "critical") el.setAttribute("data-band", band);
  else el.removeAttribute("data-band");
}

/**
 * Record the band an instrument rendered, reflect it with {@link markBand}, and
 * fire `talos:band` (composed, bubbling, detail {@link BandEventDetail}) when it
 * differs from the last one. The first render only records. `null` (no data)
 * records nothing, so the event after a gap compares with the band before it.
 */
export function emitBand(el: Element, band: Band | null, value: number): void {
  markBand(el, band);
  if (band === null) return;
  const from = lastBand.get(el);
  lastBand.set(el, band);
  if (from === undefined || from === band) return;
  el.dispatchEvent(
    new CustomEvent<BandEventDetail>("talos:band", {
      detail: { from, to: band, value },
      bubbles: true,
      composed: true,
    }),
  );
}

/** A severity: one of the three bands, or `idle` (nothing to report). */
export type Severity = Band | "idle";

const SEVERITY_WORDS: Readonly<Record<string, Severity>> = {
  nominal: "nominal",
  ok: "nominal",
  warning: "warning",
  warn: "warning",
  critical: "critical",
  crit: "critical",
  idle: "idle",
};

/**
 * The one severity vocabulary of every state-word input (led `state`, status
 * channels, ticker `level`, the 0-2 `band` of groundtrack/plane/spacecraft):
 * `nominal|warning|critical|idle` and the short forms `ok|warn|crit`, plus
 * the numbers 0, 1, 2 (also as strings). Anything else reads `idle`, never a
 * false green.
 */
export function severityOf(raw: unknown): Severity {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? BAND_ORDER[Math.max(0, Math.min(2, Math.trunc(raw)))] : "idle";
  }
  const key = String(raw ?? "").trim().toLowerCase();
  if (/^[0-2]$/.test(key)) return BAND_ORDER[Number(key)];
  return SEVERITY_WORDS[key] ?? "idle";
}

/** Whether `raw` is a word or number {@link severityOf} recognises. */
export function isSeverity(raw: unknown): boolean {
  if (typeof raw === "number") return Number.isFinite(raw);
  const key = String(raw ?? "").trim().toLowerCase();
  return /^[0-2]$/.test(key) || key in SEVERITY_WORDS;
}

/** Bands in rank order: index 0 nominal, 1 warning, 2 critical (the numeric `band`). */
export const BAND_ORDER: readonly Band[] = ["nominal", "warning", "critical"];

/** The CSS colour of a severity: the band token, or the muted foreground for idle. */
export function severityColor(s: Severity): string {
  return s === "idle" ? "var(--talos-muted-foreground, hsl(0 0% 60%))" : `var(${bandColorVar(s)})`;
}
