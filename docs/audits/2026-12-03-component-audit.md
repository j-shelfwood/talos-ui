# talos-ui component audit, 2026-12-03

> Superseded by `2026-12-14-next-level.md`: most items here were fixed in 0.13-0.15 (re-checked on main 9f0fad9).

## 0. Re-verified against main 8de8650 (read this first)

Sections 1-4 were produced on a stale local checkout (19b9a37, 2026-11-18). origin/main already carried PRs #11-#16 (25 commits: shared FrameLoop, one band-token source, happy-dom harness, AA contrast, toast exit, toggle `disabled`, trend `cap`, delta a11y, orbital rewrite). Three re-verification lanes re-checked every item on 8de8650; `bun run test` there: 126 pass, 0 fail. This section supersedes sections 1-4 where they disagree.

Fixed on main: flow chevrons, readout label order, band-token block adoption, delta role/label, orbital NaN rate and "SYS://ATLAS", gauge per-frame layout reads, meter per-frame rebuild, toggle focus loss, percentile p-attrs observed, breadcrumb separator, input edge contrast, text-tertiary (5.28:1), slug and legend contrast, toast exit, control-h tokens on inputs, `color-scheme: dark`, Button `type="button"`, GlassPanel brackets default.

Still open, web components:
- panel: waits on `whenDefined(talos-corner, talos-notch)` (talos-panel.ts:85-88) while register/talos-panel.ts:9 defines only the panel; listener added per connect (:91), pending work not cancelled on disconnect
- odometer: stale `settle` closure per wrap (:290-297), `duration=0` listener pile-up (:266), `aria-live` re-announced per value (:202-206)
- matrix: negative canvas size at narrow widths (:181-190); matrix/plane/spacecraft `role=img` while keyboard-operable
- ticker: full `replaceChildren` inside `role=log` (:220)
- percentile: marks rebuilt via innerHTML (:253) so the slide transition is dead; labels overlap
- stat: missing/NaN value renders 0 (:117); `duration` ≤0 never ends the loop (:141-147) and is not observed
- toggle: no `formAssociated` / ElementInternals
- unbounded counts: histogram `bins`, dots `total`, plane `slots`
- status: zero channels reads NOMINAL (:169); hard-coded HSL scan colour (:175-176)
- trend: `push(NaN)` unguarded (:218-220), stale dot on empty data
- spark: `cap` read (:96) but not observed
- ambient.ts: endless rAF on `<html>`, no dispose
- compass: needle rebuilt via innerHTML per frame (:337); `invert` not observed (:63)
- hand-written band logic: histogram :98, matrix :202/:270, compass :280
- no `upgradeProps` for `.sats/.values/.cells/.nodes` set before define
- PanelShapeBuilder: radii and notch not clamped
- readout: any value change restarts the 420 ms scramble, so 10 Hz updates never settle (:123-139)
- no DOM test instantiates corner, notch, panel, sheen, odometer; 10 more appear only in the band-token CSS check

Still open, CSS and Astro:
- sheen `@property --talos-mx/--talos-sheen` `inherits:false` (talos.css:23,33)
- `:global(svg)` in talos-marketing.css:326
- placeholder 3.13:1 (talos-forms.css:115)
- `.talos-focus-ring` in `base.talos` loses to components' `outline:none`
- no `:focus-visible` on TOC button/links, footer links, timeline event, `.anim-replay`
- focus-pulse not disabled under reduced motion (talos.css:257)
- marketing reduced-motion overrides lose on specificity (talos-marketing.css:589-601)
- duplicate `talos-pulse` keyframes (talos.css:696, talos-layout.css:111)
- dead tokens: overlay-scrim, radius-lg, text-base/xl, text-on-accent, z-base/sticky/modal, glass-bg/border; button height hard-coded (talos.css:406)
- hard-coded values: 34 `hsl(0 0%`, 28 ms literals, 16 numeric z-index outside tokens.css
- four severity word sets across meter/progress, badge/alert/toast, log, avatar/status
- no `forced-colors` fallback; no global `[hidden]` reset
- Tag emits `.talos-badge` not `.talos-flag`; Astro Props `[key:string]: any`; GlassPanel `as="button"` without type
- DESIGN.md:110 says cascade-in removed, talos-motion.css ships it
- no `.talos-stat--compact`, no `.talos-flag--sm`

Still open, API and tooling: everything in section 3 except trend `cap` (spark `points` still aliases `data`) and the percentile README claim (refuted: p-attrs are observed). 8 components emit events, not 4; none on value or band change. No custom-elements.json, llms.txt or states gallery. README:202 (spark `points`) and README:208 (status `.channels`) still wrong. CHANGELOG `[Unreleased]` is empty although PRs #11-#16 are user-visible.

Deferred from 0.13 by the release thread, not by a recorded decision: RTL/logical properties, renaming the unprefixed global classes.

Fourteen read-only agent lanes ran against talos-ui at v0.12.1 (`19b9a37`): quality A/B, CSS+Astro, configurability (run twice), consumers (sites; finance+monitor; fleet-ui+fleet-server; jig+maintenance+docs), non-consumer discovery, states/motion and external research (run twice).
Findings marked **[V]** were re-checked in source by the main session. Everything else is an agent claim with a file:line pointer and has not been re-derived.

## 1. Confirmed bugs (fix first)

| # | where | bug | fix |
|---|---|---|---|
| 1 | `talos.css:23-37` [V] | `@property --talos-sheen` / `--talos-mx` registered `inherits:false`, so the panel `::after` never sees them: the panel sheen never renders (agent also probed headless Chromium: `::after` reads `0`) | `inherits:true` |
| 2 | `talos-marketing.css:319` [V] | `.talos-toc-glyph :global(svg)` is Astro syntax in plain CSS; the rule is dropped | `.talos-toc-glyph svg` |
| 3 | `wc/talos-flow.ts:80,190` [V] | `.chev{display:none}` also matches the `<polyline class="chev">` children, so the reduced-motion chevron fallback never shows | rename the polyline class |
| 4 | `wc/talos-readout.ts:128-131` [V] | `renderCaption()` writes aria-label from `toText` before `toText` is updated: label is one value behind | update `toText` first |
| 5 | `wc/talos-orbital.ts:336` [V] | `rate=0` still orbits (base speed 0.15), contradicting "zero rate is parked"; NaN rate poisons `angle` | `rate<=0 ? 0 : …`, finite guard |
| 6 | `wc/talos-panel.ts:85-91` [V] | waits on `whenDefined(talos-corner, talos-notch)`; `register/talos-panel.ts` defines only the panel, so the per-component import never renders. Listener added per connect, never removed | render immediately; import decorators in the register entry; bind once |
| 7 | `wc/talos-odometer.ts:289-297` | stale `settle` closure on rapid 9→0 rolls shows the wrong digit; `duration=0` piles listeners | one pending settle per strip |
| 8 | `wc/talos-matrix.ts:184-192` | zero-width container gives negative canvas height | early return on width ≤ 0 |
| 9 | `wc/talos-ticker.ts:222` | full `replaceChildren` inside `role=log` re-announces the whole log per push | prepend + trim |
| 10 | `wc/talos-percentile.ts:176` | p05..p99 read but not observed; percentile marks rebuilt each render, so the CSS slide transition is dead; labels overlap when percentiles are close | observe, patch in place, stagger labels |
| 11 | `wc/talos-stat.ts:121-141` | inline `matchMedia` (house rule); negative `duration` never settles | `prefersReducedMotion()`, clamp |
| 12 | `wc/talos-toggle.ts:154,177` | click rebuilds all buttons and drops focus; no form association, no `disabled` | patch in place; `formAssociated` + ElementInternals |
| 13 | `tokens.css:139` | `--talos-text-tertiary` (.40) is 3.66:1 on #000, below AA, used for real text (help, empty body, dl terms, log timestamps) | ~.55 (6.27:1) |
| 14 | `talos.css:201,526` | `talos-focus-pulse` not disabled under reduced motion | `animation:none` |
| 15 | `feedback.css:518`, `data.css:404`, `timeline.css:257` | use `talos-pulse` keyframes defined only in `layout.css:111`; importing one module alone gives a dead dot | move shared keyframes to core |
| 16 | `nav.css` breadcrumb | `›` via `::after` inside the link: doubles separators and lands in the accessible name (monitor works around it, `components.css:40-43`) | separator outside the link |

## 2. House-rule drift

- `BAND_TOKENS_CSS` / `bandColorVar` are imported by **no** component [V: `rg -l` hits only `bands.ts`]; 21 files inline `--_nominal` [V]. The shared standard in CLAUDE.md exists on paper only.
- Band logic hand-written instead of `bandOf()` in histogram, matrix (twice), compass (drops `invert`).
- 5 separate tween/rAF loops (gauge, meter, compass, flow, orbital; plus stat, range, readout, odometer), most run forever even when idle; flow/orbital call `matchMedia` per frame.
- `role="img"` on keyboard-operable matrix, plane, spacecraft: focus moves are never announced.
- Property-before-upgrade not handled (`.sats`, `.values`, `.cells`, `.nodes` set before define are shadowed).
- No DOM-level test for any of the 27 components; 35 unit tests cover helpers and the chamfer engine.

Extract: `ease-loop` (run only while unsettled, cached MQL), `upgradeProps()`, `CanvasHost` (matrix/groundtrack), input normalisers (`range()`, `clampCount()`, `sizeAttr()`), keyed-children patching, a happy-dom harness.

## 3. Configurability

Same concept, different names (from the configurability lane):

| concept | variants |
|---|---|
| buffer / data | spark `points`=deprecated `data` alias + `cap`; trend `points`=buffer size; ticker `cap` |
| decimals | `precision` (delta, stat) vs nothing elsewhere; all output via `toFixed`, no `Intl` |
| caption | `label` → `part="caption"` (9) vs `part="label"` (stat, status) vs `core-label`, `plane-label` |
| size | `size` px (gauge, compass, orbital, led) vs `width` (meter, range, percentile, trend) vs `--talos-*-size` (font size in stat/odometer/delta, dot size in dots) |
| update method | `push()` / `set()` / `update()` |
| animation | `duration` (400/420/500) vs `animation-duration` (panel, 800) |
| severity words | led `ok/warn/crit/idle`, status accepts both, CSS meter `ok/warn/crit`, badge `success/warning/danger`, log `info/warn/error`, WC `nominal/warning/critical`, numeric `band` 0-2 |

Missing axes: `disabled`/`loading`/`empty`/`stale` (0 of 27), `format`/`locale` (0), `::part` beyond `canvas`/`svg` on matrix/groundtrack/plane/spacecraft, value-change or band-crossing events (only 4 components emit anything), per-element motion off switch.

Proposed shared vocabulary: `value`, `min`/`max`, `warn`/`crit`, `invert`, `label`→`part="caption"`, `unit`, `precision`, `locale`, `format=compact|bytes|duration|percent|currency`, `size`, `data`, `cap`, `duration`, `static`, `state=loading|stale|offline|unknown`, `disabled`; methods `push(v)` for series, `.value` for scalars; events `talos:change`, `talos:band`.

Docs drift: README has no per-attribute reference; `README.md:202` documents `.channels` (attribute only), `:196` points at spark's deprecated `points`.

## 4. States and motion

- No component models data freshness. Missing `value` renders `0` (gauge.ts:153, stat.ts:117, meter.ts:141), not a gap.
- Readout at 10 Hz restarts the 420 ms scramble each update: the real value never shows.
- Motion tokens: only `--talos-ease-glass/liquid/out`, `--talos-dur-fast/mid/slow`; 2.4 s pulse, 220 ms, 60 ms stagger hard-coded. Toasts animate in, never out. `DESIGN.md:107-111` says cascade-in was removed; `talos-motion.css:35-78` still ships it.
- No `color-scheme: dark`, no `forced-colors` fallback, 0 `@container` queries, 65 physical vs 7 logical properties.
- Tooling: `test:visual` covers chamfer pixels only (`kit.html` has 0 `<talos-*>`); no `custom-elements.json`, no `llms.txt`, no states gallery.

## 5. Consumers

| repo | talos version | how | main signal |
|---|---|---|---|
| shelfwood.co | 0.9.0 + patch | npm | ~7 of 14 local pieces already exist in talos (eyebrow, rule, dot, field, empty, radius tokens); 64 raw `hsl(0 0% 100% / x)`; patch obsolete in 0.12.1 [V] |
| talos-ui.shelfwood.co | 0.12.1 | npm | compass, odometer, percentile, ticker, range have no demo anywhere; 7 more only on showcase |
| finance | 0.7.0 | npm | currency formatting (24 calls), KPI rows, hand-rolled `.txtable`, burn/budget charts; fallback hex next to every token; dropped ClientRouter over clip-path repaint glitches |
| monitor | 0.7.1 | npm | three relative-age helpers, a refresh/stale/offline indicator (71 lines), duplicated tooltip/spinner/skeleton |
| fleet-ui | aliases a local checkout, unpinned | source alias | canvas module written to move into talos (`canvas.ts:3`), `.dv-talos` dockview theme, ref-chip, popover, markdown, time-axis; restyles stat/flag/eyebrow (missing compact variants); 4× `[hidden]{display:none!important}` |
| jig/site | 0.12.1 | npm | docs shell (sidebar/TOC/pager), remark callouts → `.talos-alert`, shiki theme on `--talos-code-*`, chips, window/terminal |
| shelfwood-docs | none (6 vendored values) | copy | needs a light/print token set and Tailwind-free `.talos-prose` |
| fleet-server, maintenance | no UI use | – | `maintenance/CLAUDE.md:79` says the Navbar fix is unreleased: refuted, shipped in v0.12.1 [V] |

Non-consumers with UI: obsidian-claude-lens (Obsidian theme by design), fleet `design/` mockups (unbranded). Native apps (visualize, rehoboam-study, nasdara: egui/Bevy) cannot use CSS; visualize carries its own HUD theme crate.

## 6. Candidate additions, ranked by evidence

| rank | addition | evidence (repos) | size |
|---|---|---|---|
| 1 | shared `state` contract + `updated-at`/`stale-after` age caption, `<talos-age>` / `.talos-live[data-state]` | monitor (3 age helpers, refresh.css), every dashboard; Grafana NoData vs Error | M |
| 2 | number formatting: `format=` + `locale` via `Intl` (currency, bytes, compact, duration) | finance (24), monitor | S |
| 3 | `custom-elements.json` + `llms.txt` generated from JSDoc, plus a states gallery | agents cannot discover 27 components; 5 never demoed; shelfwood.co rebuilt 7 existing pieces | S-M |
| 4 | `.talos-chip` (kind + title link) and `<talos-popover>` (anchored, Esc, refocus) | fleet-ui, obsidian-claude-lens, fleet mockups, jig `.chip`, shelfwood.co icon tile | S + M |
| 5 | `talos-canvas` node/edge/lane module (peer `@xyflow/system`) + time-axis ticks | fleet-ui (627 LOC, written to move), fleet mockups, obsidian-claude-lens timeline | L |
| 6 | window chrome + terminal surface (`.talos-window`, `.talos-terminal`, mono surface token) | shelfwood.co, jig, fleet-ui `.tl` palette | S |
| 7 | docs kit: Tailwind-free `.talos-prose`, shiki theme export, remark callouts, docs shell + pager | jig, talos-ui.shelfwood.co, shelfwood-docs | M |
| 8 | light/print token set (`[data-theme=light]`, `@media print`) | shelfwood-docs, jig mermaid hard-codes hex | M |
| 9 | compact variants: `.talos-stat--compact`, `.talos-flag--sm` / interactive, button inset focus; global `[hidden]` reset | fleet-ui restyles all four | S |
| 10 | alarm acknowledge (`ack`, `talos:ack`), data-flash on change, toast exit | Astro UXDS alarm tier + `rux-status` 6-level taxonomy | S-M |
| 11 | replay transport / range scrubber, grouped list with disclosure | fleet-ui, obsidian-claude-lens, visualize | M |
| 12 | bar-series (mirror, budget line), clock (`rux-clock`: timezone, static, AOS/LOS) | finance, Astro UXDS | M |
| 13 | dockview theme `talos-dockview.css` | fleet-ui (112 token uses) | S |

Not found in any personal repo: command palette, kanban, JSON viewer, trace waterfall.

## 7. Refuted or unverified

- Refuted: Navbar JSX-comment fix unreleased (`maintenance/CLAUDE.md:79`); it is in v0.12.1.
- Unverified (inferred by agents, no browser run): matrix negative canvas height wrap, histogram `Math.max` spread RangeError, ambient restyling the document per frame, clip-path cutting tab focus rings.
- External research returned single-source claims mostly from search snippets; treat the Astro/Grafana/Arwes lists as leads.
