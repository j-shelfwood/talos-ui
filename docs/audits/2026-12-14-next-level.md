# talos-ui audit, 2026-12-14: from HUD kit to the estate's UI layer

Main 9f0fad9 (v0.15.0). Eight lanes: code quality, site parity, consumer adoption,
accessibility, docs coherence, packaging/DX, live-site visual QA, external comparison.
Baseline: `bun run test` 725 pass / 0 fail; `bunx tsc --noEmit` 6 errors (test files only, CI does not run tsc).
Every row marked `re-verified` was reproduced in the main session, not only by the lane.

## 1. Defects (fix first)

| # | sev | where | defect | evidence |
|---|---|---|---|---|
| D1 | high | every `src/wc/talos-*.ts` | Importing any wc entry without a DOM throws: `class extends HTMLElement` is evaluated at module load. Breaks Astro frontmatter, Next/Nuxt SSR imports. | re-verified: `node -e 'import("./dist/wc/talos-gauge.js")'` → `HTMLElement is not defined` |
| D2 | high | talos-plane.ts:226,229; talos-spacecraft.ts:142,179; talos-groundtrack.ts:209 | A sat/part with no data renders and announces nominal (`?? 0`), a fabricated reading. | re-verified: `rg 'band \?\? 0\|band: 0 \}'` → 5 hits |
| D3 | high | README Blade section | Recipe copied only `dist/wc/`; `dist/wc/index.js` imports 37 `../chunk-*.js`. | re-verified: `rg -c chunk- dist/wc/index.js` → 37. Docs fixed in this branch. |
| D4 | med | talos-histogram.ts:93-99 | NaN values count as data (`counts[NaN]++`, data-state live). | lane probe |
| D5 | med | talos-histogram.ts:56 | Bar transition ignores `static`/reduced motion. | lane: guard count 0 |
| D6 | med | talos-compass.ts:144,348 | Readout at fixed 50%/50% under the needle; no keep-out (gauge has one). | lane |
| D7 | med | matrix cols/rows, orbital rings, groundtrack tracks; ticker/spark/trend cap | Counts not clamped to a `MAX_*`. | lane |
| D8 | med | talos.css:196-213, talos-forms.css:548 | `.talos-chip`, `.talos-window`, `.talos-range` missing from forced-colors block; focus near invisible in High Contrast. | re-verified: 0 matches in the block |
| D9 | med | gauge, meter, led, stat, readout, spark, trend | Warning/critical conveyed by colour only (WCAG 1.4.1). | lane render probe |
| D10 | med | talos-trend.ts:326 | aria-label omits the band word. | re-verified |
| D11 | low | matrix, plane, spacecraft | No Home/End in listbox keyboard model (orbital has it). | re-verified: `"Home"` only in orbital |
| D12 | low | talos-popover.ts:233 | hover-trigger popover opened by focus never closes on blur. | lane |
| D13 | low | popover `delay`/`label`, panel `animate` | Read but not observed: changes after render are ignored. | lane |
| D14 | low | 7 files | Private `parseFloat(getAttribute)` instead of `num()`; 37 raw SVG coords instead of `coord()`; 3 `clamp` and 2 `esc` copies. | lane |
| D16 | high | talos-gauge.ts:249-253 | Arc opens upward (a bowl): start 210° in y-down coords is upper-left, the path sweeps through 90° (bottom). Comment and docs say it opens at the bottom. Present since 953fdd8. | re-verified: geometry read + /tmp/design-review/gauge-zoom-sweep.png |
| D15 | low | tsconfig / ci.yml | 6 tsc errors in tests; no tsc step in CI. | re-verified: 6 |

## 2. Gaps that keep talos from powering everything

Ranked by repos unlocked (adoption lane, 23 front-ends in ~/Projects).

| # | gap | unlocks | notes |
|---|---|---|---|
| G1 | SSR-safe base (D1) + `HTMLElementTagNameMap` + JSX typings (React 19, Preact, Vue, Svelte, Astro) generated from custom-elements.json | every TS consumer; aiwo.nl, passiecenter panel | 0 `HTMLElementTagNameMap` in src (re-verified) |
| G2 | Laravel distribution: prebuilt single-file `dist/talos-ui.css` + `dist/talos-ui.js` (CDN-able), Blade components (`x-talos::panel`, badge, table, field) | fleet-server, moon, moonbase, mrezy, fleet-ingress, b2b.useveyra.ai, prj-more-apartments (7) | fleet-server/public/live/bridge.css is an 81-line hand copy; moon vendors files by hand |
| G3 | Filament 5 theme from the talos tokens | b2b.useveyra.ai, useveyra.ai, prj-more-apartments, aiwo-call-crm, agent-shells (5) | depends on G4 for client brands |
| G4 | Theming: light scheme + brand accent retheme (`color-scheme: dark` hard-coded at talos.css:83) | aiwo.nl, stayci.com, useveyra, aiwo-call-crm, more-apartments (5) | product decision: do client brands use talos? |
| G5 | App primitives: dialog on native `<dialog>`, menu/dropdown, combobox/select, date picker, accordion, command palette, form-associated inputs (only talos-toggle is) | moonbase (90 own Blade components), aiwo.nl (Radix), b2b.useveyra | reference systems (Web Awesome, Spectrum, shadcn) all ship these |
| G6 | Tailwind v4 mapping covers 12 of 111 tokens (no status colours, radius, spacing, text scale) | monitor, shelfwood.co, all TW4 apps | |
| G7 | IDE data (VS Code html/css custom data, web-types), `./package.json` export, packed-consumer CI job (Node/Vite/tsc import of every export) | DX everywhere | |
| G8 | Categorical palette tokens; Astro Badge/StatusDot | fleet-ui/trace (15 hard-coded hues), monitor | |

## 3. Consumer drift

Correction: the adoption lane read stale local checkouts (57, 15 and 7 commits behind). On origin/main
monitor.shelfwood.co, shelfwood.co and jig/site all pin 0.15.0 (`git show origin/main:package.json`).
The duplication counts in section 2 come from the same stale trees and are upper bounds.

| repo | pin (origin/main) | action |
|---|---|---|
| monitor.shelfwood.co | 0.15.0 | residual local re-implementations only (lane checks on origin/main) |
| shelfwood.co | 0.15.0 | same |
| jig/site | 0.15.0 | none: `.chip` already replaced (PR #3), 0.15 merged (PR #4, #5) |
| fleet-server | hand copy | replace bridge.css with the G2 bundle |
| moon.shelfwood.co | hand copy | G2 bundle |

## 4. Docs site (talos-ui.shelfwood.co, origin/main pins 0.15.0)

No stale docs found on site main (345 class names, every token and every documented attribute exist in the package).
Missing pages: Navbar + marketing CSS, prose, motion (`cascade-in`, `hud-bracket`), density (`data-talos-density`),
~15 token groups (space, z, radius, shadow, focus, edge, glass, control, overlay, ...), `.talos-scroll`, `.talos-slug`,
`.talos-scrim`, `.talos-field-row`, `.noise-overlay-subtle`, GlassPanel Astro props. Local checkout is 24 commits behind on a merged branch.


## 5. Docs in this repo (fixed on branch docs/audit-2026-12-14)

CLAUDE.md reactivity lists (9 MutationObserver instruments, not 2), event list (+open/close/decorator-changed), fleet-ui note, canvas bullet;
README Blade path and Astro wrapper count; banner on the 12-03 audit.
Still open: README has no `talos-prose.css` mention and no `@xyflow/system` peer note in the canvas section;
0.13 spec says aliases end "within 0.13" but they ship in 0.15 (needs a removal version);
`src/wc/test-dom.ts` hand-rolled DOM duplicates the happy-dom preload; css-contrast.test.ts covers placeholder only.

## 6. Live site visual QA (talos-ui.shelfwood.co, 17 routes, 1440/768/375)

| sev | where | finding |
|---|---|---|
| blocker | home, 375 | DOCS link off-screen, logo wraps, fixed HUD readouts (SECT/FPS/HEAP, SCROLL/CAM.Z) overlay scene text and panels |
| high | home, 1440 scene 06-07 | fixed SCROLL/CAM readout covers TIMING rows; scene-07 headline bleeds through panels |
| high | every gauge | D16 (bowl orientation) |
| high | /docs/instruments/gauge Size | demo has warn/crit, its code snippet does not |
| high | /docs/instruments/orbital | Rings, Core label, Band thresholds demos render "0 NODES"; deployed site differs from the mdx |
| high | /showcase/ 768 | GROUND STATION status overflows (847px page) |
| high | /gallery/ 375 | `.talos-log--feed` 390px, horizontal scroll |
| med | /docs/ | bare URL returns nginx 403 |
| med | code blocks | narrower than preview, cut mid-token, no scroll cue |
| med | /showcase/ | browser default focus ring instead of the talos outline |
| med | docs layout | no skip link (about 60 sidebar links before content); two MENU controls at 375; docs MENU 67x18 px target |
| med | getting started 375 | "Which layer when" table clips its third column |
| nit | | meter/flow demos small in wide frames; gallery says `npm i`, getting started `bun add` |

Console: 0 errors on every page except `/docs/` (403 + one 404). Screenshots: /tmp/design-review/.

## Refuted candidates

Per-entry code duplication (37 shared chunks, entries 383-498 B); sideEffects breaking per-component registration (define survives Vite);
missing wc `.d.ts`; missing provenance (SLSA v1 present); stale attribute names on the site; listener/timer leaks in disconnectedCallback
(all released); matrix/plane/spacecraft `role=img` (now listbox); placeholder contrast (5.28:1).
