# CLAUDE.md — @j_shelfwood/talos-ui (the package)

This repo is the **design system package**, published to npm. It was extracted
from the `talos-ui.shelfwood.co` monorepo on 2026-06-09 (`git filter-repo`,
history preserved). The showcase/docs **site** lives in a separate repo:
[`talos-ui.shelfwood.co`](https://github.com/j-shelfwood/talos-ui.shelfwood.co).

## Identity (read this before touching names)

The naming is deliberately mismatched — do not "correct" it:

| Thing | Value |
|---|---|
| GitHub repo | `j-shelfwood/talos-ui` |
| npm package | **`@j_shelfwood/talos-ui`** (user scope, underscore) |
| Brand / docs site | talos-ui.shelfwood.co |

The npm scope is `@j_shelfwood` (the npm **username**), NOT `@shelfwood`.
There is no `shelfwood` npm org; a user-scoped package auto-creates its scope on
first publish, which is why this scope was chosen. **Never rename to
`@shelfwood/*`** — it 404s on publish (the org doesn't exist).

## What this package is

Framework-agnostic CSS + opt-in web-component instruments + Astro wrappers. A
dark-monochrome HUD design system. See `README.md` (consumer docs),
`DESIGN.md`, `PHILOSOPHY.md`.

- `src/*.css` — the CSS layer (tokens + modules; `all.css` is the barrel).
- `src/wc/*.ts` — web components (`<talos-gauge>`, `<talos-panel>`, …). Built by
  `tsup` to `dist/wc/index.js`. The barrel `src/wc/index.ts` registers them.
- `src/astro/*.astro` — Astro wrappers, shipped as raw source (consumer compiles).
- `src/ambient.ts` → `dist/ambient.js`.
- `src/canvas/*.ts` → `./canvas` export (node-graph canvas; optional peer
  `@xyflow/system`). Browser checks: `bun run test:visual:canvas`, `test:perf:canvas`.

### Web-component gotchas (learned, do not regress)

- **`observedAttributes` is a static GETTER, not a class field** — esbuild emits a
  field as a post-class assignment that runs after `customElements.define()`, so
  the browser observes nothing. See the comment in `talos-gauge.ts`.
- **Reactivity — two valid patterns; the real hazard is the unfiltered observer.**
  The historical bug was *not* that `attributeChangedCallback` is broken — it was
  that `observedAttributes` as a class field ran *after* `define()`, so the
  browser registered no attributes and the callback never had anything to fire
  on. With the static-getter convention (above), the callback fires normally
  (verified). So both patterns ship and are fine:
  - Nine instruments (`talos-gauge`, `talos-meter`, `talos-compass`, `talos-flow`,
    `talos-odometer`, `talos-range`, `talos-readout`, `talos-ticker`, `talos-trend`;
    `rg -l 'attributeFilter: Talos\w+\.observedAttributes' src/wc`) use a **filtered
    `MutationObserver`** on their own attributes. (Other `attributeFilter` hits
    watch children, the document root or a dialog, not the host.) Its `attributeFilter` is REQUIRED — an unfiltered
    observer loops on render()'s own aria/role write-backs and freezes the
    renderer. This is the one genuine footgun; never drop the filter.
  - The rest use plain **`attributeChangedCallback`** — simpler, and immune to the write-back loop
    because it only fires for `observedAttributes`. Prefer this for new components
    unless you specifically need to observe non-attribute mutations.
- **Instrument text never overlaps its graphic by fixed fraction** — `talos-gauge`
  computes a keep-out circle from the *rendered* readout box and clamps the needle
  outside it. If you add a text-over-graphic instrument, do the same; don't
  hard-code `bottom:%`/`r*k` placement.

### Shared instrument standard (use these; don't re-copy)

`bands.ts` is the single home for cross-instrument primitives. A new instrument
should import, never re-implement:
- `num(el, attr, fallback)` — the attribute-number parser (never write a private
  `this.num`).
- `prefersReducedMotion()` — the reduced-motion check (never inline `matchMedia`;
  components call `motionOff(this)`, below).
  `watchReducedMotion(cb)` / `watchMedia(query, cb)` subscribe to changes and
  return the unsubscribe (call it in `disconnectedCallback`); `mediaMatches(q)`
  reads any other query. `bands.ts` is the only `matchMedia` call site among
  the components and the ambient layer (`rg -l matchMedia src/wc src/ambient
  src/ambient.ts` hits it and `test-dom.ts` only); `scheme.ts` and `Navbar.astro`
  run outside the components and read their own queries.
- `upgradeProps(this, [...names])` — first line of `connectedCallback` in every
  component with a property API (`.nodes`, `.sats`, `.values`, …): a property
  set before `define()` is an own data property that shadows the class setter.
- Missing or non-finite `value` is no data: the readout shows `—`, the graphic
  parks at `min`, no band; never render a fabricated `0`.
- Counts from attributes (`bins`, `total`, `slots`) are clamped to a named
  `MAX_*` constant in the component.
- `bandOf(el, value)` / `Band` / `bandColorVar(band)` — the warn/crit band model.
- `BAND_TOKENS_CSS` — the canonical band-token block. The local CSS names are
  `--_nominal` / `--_warning` / `--_critical` (mirroring the `Band` union). The
  old `--_ok/--_warn/--_crit` scheme was retired — do not reintroduce it.
- `motionOff(this)` — every tween, scramble, roll, orbit and stroke-draw gates on
  it (the per-element `static` attribute or reduced motion); never call
  `prefersReducedMotion()` from a component. A CSS-only motion (pulse, sweep)
  pairs its reduced-motion rule with a `:host([static])` one. Tweens take
  `duration` (`loop.ts` `easeFactor(el)` for the exponential eases).
- `severityOf(raw)` / `Severity` / `severityColor(s)` — the one state-word
  vocabulary (`nominal|warning|critical|idle`, `ok|warn|crit`, 0-2); unknown
  reads idle. Never write a local word table.
- `emitBand(el, band | null, value)` — call once per render with the band of
  the current value (null for no data); it fires `talos:band` on a change and
  reflects `data-band` on the host (`markBand`; never set `data-band` by hand).
- `BAND_CUE_CSS` — the non-colour band cue (▲ warning, ■ critical) before
  `part="readout"`/`part="num"`, or alone in an empty `part="cue"` element
  (dots, flow); `--_cue` holds the glyph for other placements. SVG text, which
  takes no `::before`, leads with `bandCue(band)` (percentile, orbital). Every
  `emitBand` caller needs a cue: `band-cue.test.ts` derives the list from the
  source and fails on an instrument without a row.
- `readValue` / `writeValue` — a scalar's `value` property mirrors the attribute
  (add `"value"` to its `upgradeProps`).

The rest of the 0.13 contract (docs/specs/0.13-instrument-contract.md) has one
module each; components call them, never re-implement them:
- `format.ts` — `formatNumber(el, n, defaults)` / `formatValue` for every
  numeric text (reads `format`, `precision`, `currency`, `locale`; observe
  `FORMAT_ATTRS`). `coord(n, d)` for SVG/CSS geometry. No text goes through
  `toFixed` outside format.ts: `rg -n toFixed src/wc --glob '!*.test.ts'` hits
  format.ts and `slider.ts` `snap()`, which rounds a value to its step's
  decimals (a number, never text).
- `state.ts` — `syncState(this, root, { hasData, rerender })` at the top of each
  full render (before any aria write) and `releaseState(this)` on disconnect;
  observe `STATE_ATTRS`. It reflects `data-state`, `aria-busy`, the `part="age"`
  caption and the shared 1 Hz stale timer. The a11y helpers append the state;
  a hand-written aria-label appends `stateNote(this)`.
- `form.ts` — a value-bearing element extends `FormControl` (form association, reset/restore/disabled callbacks, `setFormValue`, `setValidity`, `isDisabled()`) and announces a user change with `fireValueChange(this, detail)` (native `input` + `change`, then `talos:change`); `attachInternals` appears only there.
- `anchor.ts` — a floating element places itself with `placeAnchored(box, trigger, opts)` (CSS anchor positioning, else place.ts) or `placeAtPoint(box, x, y, opts)`, frees the trigger with `releaseAnchor`, re-places on scroll and resize with `followViewport(cb)` (returns the unsubscribe), and checks the top layer with `supportsPopover()`; `anchor-name`/`position-area` appear only there.
- `attrs.ts` — `renamedAttr(el, name, old)` for a renamed attribute: the old
  name keeps working and warns once per element class.
- `chamfer.ts` — a cut corner in a shadow root: `cutCss("tr", "bl")` on a box with `--_cut`, `--_edge` and `border: 1px solid var(--_edge)`; states rebind `--_edge`, never `border-color`. `cutShapeCss` + `cutOverlayCss` for a frame its children cover. Never write a cut polygon or diagonal in a component.
- `label` renders into `part="caption"`; an instrument whose label was only
  announced uses `render.ts` `syncHiddenCaption(root, label)`.
- `contract.test.ts` is the table of instrument × shared attribute; a new
  instrument or attribute gets a row there.

**Registration & per-component entries.** The guarded `define()` lives in
`register.ts`; both the barrel (`index.ts`) and each `register/<tag>.ts` entry use
it (idempotent). Each component file is **export-only** (no self-registration) —
add a new component by (1) writing `talos-<name>.ts` exporting its class, (2)
importing + `define()`-ing it in `index.ts`, (3) dropping a `register/<tag>.ts`
entry (copy an existing one). tsup auto-discovers `register/*.ts`, so the
per-component import `@j_shelfwood/talos-ui/wc/talos-<name>` works with no config
edit. Export any imperative-input type from `index.ts`.

**Event + a11y contract.** Interactive instruments emit `composed`, bubbling
`talos:*` CustomEvents (the full set, by element, opens the README component
reference: `talos:change`/`select`/`hover`/`open`/`close`/… ; panel chrome emits
`talos:decorator-changed`, which the manifest leaves out) and are keyboard
operable (tabindex + arrows + Enter/Space). Every instrument with one current band
also emits `talos:band` {from, to, value} when it changes (via `emitBand`). A keyboard-operable instrument is
never `role="img"`: orbital, matrix, plane and spacecraft put a `role="listbox"`
in the shadow root with `aria-activedescendant` (or a selected option) naming the
focused item. Read-only instruments set their role and a live `aria-label`
each render through `a11y.ts` (`setImageA11y` → `role="img"`, `setMeterA11y`
→ `role="meter"`, `setStatusA11y` → `role="status"`) — safe because role/aria
are never in `observedAttributes`/the MutationObserver `attributeFilter`, so the
write-back can't loop.

## Build / test

```sh
bun install
bun run build   # tsup, then the CDN bundle (scripts/bundle) and `generate` → dist/ (gitignored; `npm publish` and `publish.yml` build it, and
                # consumers install from npm — there are no git-dependency consumers.
                # There is no `prepare`/install-time build. fleet-ui/trace pins the npm
                # release; its TALOS_UI_DIR builds against a local src/ for talos development.)
bun run test    # bun test: unit tests + the chamfer engine registry guard
bun run typecheck  # tsc --noEmit
bun run test:visual  # real-browser checks (needs Chromium): chamfer.ts runs the chamfer engine and the
                     # corner, form-input, overlay, date-picker, theming, dialog and Livewire-morph groups;
                     # then page.ts and labels.ts
bun run dev     # tsup --watch
bun run generate  # scripts/manifest → custom-elements.json, talos-classes.json (gitignored),
                  # llms.txt and the README reference block (committed). Run after changing any
                  # observed attribute, part, event, public method, CSS class or token: the
                  # staleness test fails until llms.txt and the README block match the source.
```

`llms.txt` and `custom-elements.json` are how agents discover what talos already ships.
Before writing CSS or a component in a consumer, check them.

## Publishing — OIDC trusted publishing (no token, no OTP)

Releases are **tag-driven** and publish via **OIDC trusted publishing** — there
is no `NPM_TOKEN` secret (classic automation tokens were revoked Nov 2025;
granular tokens can't publish).

```sh
# bump version in package.json + CHANGELOG, then:
git tag vX.Y.Z && git push --tags    # → .github/workflows/publish.yml publishes
```

`publish.yml` has `permissions: id-token: write`, upgrades npm to ≥11.5.1, and
runs `npm publish --access public` with no token. **One-time prerequisite:** a
Trusted Publisher must be configured on the npm package settings page (publisher
= GitHub Actions, repo = `j-shelfwood/talos-ui`, workflow = `publish.yml`). npm
only allows that config once the package exists, so `0.1.0` is published once
manually (with an OTP); every release after is hands-off.

The tag version **must** match `package.json` `version` (the workflow asserts it).

## Conventions

- Bun, not npm, for the local toolchain (`bun install`/`bun run`). The CI publish
  step uses `npm` only because OIDC publishing is an npm-CLI feature.
- Pre-1.0: minor versions may break. Keep `CHANGELOG.md` current per release.
