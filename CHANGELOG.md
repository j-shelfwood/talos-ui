# Changelog

All notable changes to `@j_shelfwood/talos-ui` are documented here. The format
follows [Keep a Changelog](https://keepachangelog.com/); this package is
pre-1.0, so minor versions may include breaking changes until `1.0.0`.

## [Unreleased]

## [0.20.0] — 2026-12-21

### Added
- `.talos-eyebrow--tight`: the eyebrow label at `--talos-tracking-hud-tight`, matching `.talos-hud--tight`. For dense rows that hand-wrote the eyebrow with the tight tracking.
- `.talos-dl--text`: values of a `.talos-dl` read from the start and wrap anywhere, for sentence-length values (a right-aligned sentence reads badly). The default stays right-aligned for short spec-sheet values.

## [0.19.2] — 2026-12-19

### Fixed
- Cut corners inside web components carry their hairline round the cut. `<talos-rating>`, the text fields, combobox, time picker, color picker, file upload, signature pad and expanding picker drew the diagonal on the side the clip removes; seat map, number pad, wheel picker, range slider, palette, audio, gallery, preview rail, picture, picture viewer and before-after drew none. All compose one module (`src/wc/chamfer.ts`) with the two paths of the talos.css engine: the bevelled border where `corner-shape: bevel` is supported, a 1px gradient elsewhere. Hover, focus and invalid states colour the diagonal with the straight edges. A gallery thumbnail that is a picture keeps an open cut where `corner-shape` is unsupported, because the picture covers the gradient.
- `<talos-rating>`: a lit or half-lit mark has a lit edge instead of a grey one.

### Changed
- Docs only; exports, tags, attributes, classes and tokens are unchanged. `bun run generate` now writes the README CDN pin (the current minor, from package.json) and an index of every event by element at the top of the component reference, which replaces the hand-written five-element events table. README: a "Use — toast" section, the CSS module list, the `Window` and `Terminal` Astro wrappers, and the Livewire command-palette example without `wire:ignore.self` (the adapter keeps the dialog open). DESIGN.md gives the light-scheme palette and where the accent is used; PHILOSOPHY.md names `talos-prose.css` as the third opt-in module and lists the marketing sections; CLAUDE.md follows the chart, anchor and visual-test splits.

## [0.19.1] — 2026-12-17

### Fixed
- `<talos-popover open>` and `<talos-date-picker open>` in the markup before the element is defined now open in the top layer. The upgrade fired `attributeChangedCallback("open")` before `connectedCallback` gave the box its `popover` attribute, so it showed inline through the `[open]` style without light dismiss.
- `<talos-waterfall>`: a value label is never cut mid-number. When one is wider than its column the labels read compact (`€11.2K`, through format.ts), and when that still does not fit only the totals keep a label, or the final total alone when totals collide (`data-fit="compact" | "totals" | "final"` on the plot). Refits on resize.
- `<talos-percentile>`: every percentile label stays inside the element. A label centres on its marker and clamps to the rail ends by its rendered width; the old edge flip never applied, because the stylesheet's `text-anchor: middle` overrode the attribute.

- Manifest: `warn`/`crit` (and the percentile marks) on `<talos-bars>`, `<talos-chart>`, `<talos-multiples>`, `<talos-percentile>`, `<talos-stat-chart>`, `<talos-trend>` and `<talos-waterfall>` no longer resolve to a -1000..1000 slider. Their `min`/`max` default to auto or are unset, so the named bound falls back to the `min`/`max` range, which is now the element's data domain (trend, chart, multiples 0..100; percentile 0..1000; stat-chart 0..2500; bars 0..5000; waterfall 0..20000). A numeric `min`/`max` still bounds the slider live. Guarded in attribute-metadata.test.ts.
- Manifest: `static` is a flag (`boolean`) on the ten elements that document it in their own block (action, calendar, context-menu, expanding-picker, highlight, menu-button, picture, picture-viewer, pin, preview-rail), and `<talos-context-menu open>` too; an own entry now inherits the shared module's flag, union, range and default for every name it documents, not only for names the element's code reads (`<talos-copy reset>` gains its 0..10000 range, `<talos-load-more reset>` its default 2000). `<talos-audio preload>` is typed `"none" | "metadata" | "auto"`. Elements whose only controls are free text: 6, now 3 (bulk-actions, motion-switch, theme-toggle: ids, selectors and labels).

### Added
- `formatNumber(el, n, { compact: true })`: compact notation for number and currency text short of room; an element `precision` still holds.

## [0.19.0] — 2026-12-16

### Added
- `custom-elements.json` carries the control schema of every attribute: a union type for each attribute the source branches on (125, was 2), its default (368, was 258; a prose default such as "the idle label" moves to the description), a description for all 1016, and a custom `x-talos-range` field (`{ min, max, step }`, a bound may name another attribute) on 309 numeric attributes. Written in each element's "Attributes" docblock as `{"a" | "b"}` and `(range 48..320 step 8)`; the shared contract attributes (format, state, warn/crit, duration, ...) are declared once in the module that reads them and inherited. llms.txt lists the allowed values and default next to each attribute; the README reference shows the range. Spec: docs/specs/0.19-sandbox-gallery.md, section 4.1.
- `scripts/manifest/attribute-metadata.test.ts`: fails when an element compares an attribute against a string literal its declared type does not name, when a size, count, time or threshold attribute has no range, or when an attribute has no description.

### Fixed
- Docs named values the code already accepted: `<talos-time-picker hour-cycle>` also takes `h11` and `h24`; `<talos-meter ticks="off">`; `<talos-chart stacked>` and `<talos-slope rank>` as bare flags; `<talos-led state>` takes the 0-2 severity numbers and the data states; `<talos-count tone>` takes 0-2. JSX typings accept a string for every attribute whose type includes `number`.

## [0.18.0] — 2026-12-16

Covers every in-scope component of ui.xprmts.com (189 of 195; audit: docs/audits/2026-12-16-xprmts-coverage.md).

### Fixed
- `<talos-date-picker>`: a picker connected before its own `<input>` child arrives (a script-built tree, or a definition that runs before the parser reaches the children) no longer ends with two inputs; the created field gives way to the markup's.
- Livewire adapter: `<talos-context-menu>` keeps its ids, its target wiring, the menu's `popover` and item roles across a morph, like `<talos-menu-button>`.

### Added
- `@j_shelfwood/talos-ui/motion`: the page-wide motion switch. `setMotion("off")` puts `data-talos-motion="off"` on `<html>` (persisted; `initMotion()` and the inline `MOTION_BOOT` re-apply it before paint, `talos:motion` on change). `motionOff()` now also reads the root switch, tokens.css turns it into `--talos-still: none`, which every shadow-root `animation`/`transition` falls back through (pinned by a source test), and talos.css stops light-DOM motion. `<talos-motion-switch>` is the control; it shows Off and is disabled while the system asks for reduced motion or the speed guard holds the page. The ambient cursor parks under it. Covers xprmts motion-switch.
- `@j_shelfwood/talos-ui/speed`: `initSpeedGuard()` sets `data-talos-speed="low"` on a slow device (data saver, two cores or two GB, else a median-frame-interval probe under `minFps`); the verdict is kept per session and a preset attribute wins. Low speed is motion off plus no backdrop blur and no pointer crosshair. Covers xprmts speed-guard.
- `@j_shelfwood/talos-ui/scheme`: dark/light over the existing light token set. `setScheme("light" | "dark" | "system")` persists the choice and fires `talos:scheme`; with no stored choice `initScheme()` follows `prefers-color-scheme` live; `SCHEME_BOOT` inlined in `<head>` applies it before the first paint. `<talos-theme-toggle>` is the control (a `role="switch"` with sun/moon glyphs; every toggle on the page follows). Covers xprmts theme-toggle.
- `@j_shelfwood/talos-ui/icons`: the talos icon set, 40 original glyphs on a 24 grid (1.5 stroke, `currentColor`, square caps, framed glyphs cut like the panels): close, check, plus, minus, chevrons and arrows in four directions, menu, more, search, filter, copy, download, upload, external, link, info, warning, alert, trash, edit, refresh, settings, eye, eye-off, lock, user, home, bell, calendar, clock, play, pause, sun, moon. `iconSvg(name, { label, size })`, `iconSprite()`, `ICON_NAMES`; no DOM. `<talos-icon name label size>` renders one at text size. Covers xprmts icon-set.
- `@j_shelfwood/talos-ui/gestures`: `gestures(el)` recognises swipe (`talos:swipe` { direction, dx, dy, velocity }), two-pointer pinch (`talos:pinch` { scale, phase, x, y }) and long-press (`talos:longpress`, which suppresses the swipe and click after it) from Pointer Events only, and sets `touch-action` until disposed. Covers xprmts touch-gestures.
- Ambient: `initDaylight()` writes the local hour's colour to `--talos-ambient-hsl` (cool night, warm dawn and dusk, neutral noon; mirrored for the light scheme) and wakes once per quarter hour; `glowFromImage(img)` writes an image's dominant colour (saturation-weighted hue bins) to `--talos-glow-hsl`, which the new `.ambient-glow` layer paints as a wash from the top. The cursor code moved to `src/ambient/cursor.ts`; the `./ambient` export is unchanged. Covers xprmts daylight-demo and ambient-light.
- `<talos-back-to-top>`: appears past `threshold` (default one viewport), scrolls to the top (instantly with motion off) and moves focus to `target`, `<main>` or `<body>`. Covers xprmts back-to-top.
- `<talos-text-reveal>`: prose revealed word by word (`by="line"` groups words by rendered line) on entering the viewport, one accessible string, shown at once with motion off. Covers xprmts text-reveal.
- `<talos-cover>`: a chamfered shutter that slides off (`from` right, left, up, down) on click, Enter or Space; the content is inert until uncovered, focus moves into it, Escape slides the cover back. `talos:open` / `talos:close`. Covers xprmts sliding-cover.
- `.talos-link` (talos-nav.css): a text link outside `.prose` with an underline cue, hover, focus ring, visited ink, and the icon set's external glyph on `target="_blank"`, `rel~="external"` or `.talos-link--external`. Covers xprmts text-link.
- `.talos-section-title` (talos-layout.css): a heading with a hairline rule; talos-motion.css lifts it and draws the rule as it scrolls in. `.talos-reveal` (talos-motion.css): any block rises in on scroll. Both are CSS scroll-driven animations (`animation-timeline: view()`), present without motion or support. Covers xprmts scroll-reveal and section-title.
- `render.ts` `CHAMFER_DECLS`: the shadow-root chamfer (cut plus hairline diagonal), now shared by `<talos-calendar>`, `<talos-popover>` and the new surfaces.
- `bun run test:visual` also runs `test/visual/page.ts`: the page-behaviour layer in Chromium (icons in both schemes, theme toggle, motion switch on a shadow-root pulse, speed guard, scroll reveal, back to top, cover, line reveal, image glow).
- `<talos-reorder-list>`: change the order of a list's `[data-value]` items. Keyboard: items are one roving tab stop, Space/Enter picks up, arrows (Left/Right with `orientation="horizontal"`), Home and End move the held item, Space/Enter drops, Escape puts it back, Tab away drops, Alt+arrow moves at once; each step is announced ("Alpha, position 2 of 4") and the items carry the key help as their description. Pointer: drag the `.talos-reorder-list__handle` (or the row when there are no handles). `value`/`values` reflect the order and reorder the items; form-associated (one entry per item, in order); `talos:change` `{ value, values, item, from, to }` after a drop that changed the order. Covers xprmts reorderable-list.
- `<talos-load-more>`: a button that loads the next page, built on `<talos-action>`: the `talos:action` listener appends the items through `detail.waitUntil`, the button reads "Loading" meanwhile, then focus moves to the first new item (its first focusable descendant, else the item) and the count is announced (`added-label`); `talos:load` `{ count, first }`. `auto` loads when the button scrolls into view (IntersectionObserver, `margin`), keeps focus where the reader is, and does not re-arm after an empty page; `complete` hides it. Covers xprmts load-more.
- `<talos-bulk-actions>`: the bar a selection raises. Watches the row checkboxes of its `for` table or list (default the parent), shows while any is checked with the count (`count-label`), holds the actions, and `[data-clear]`/`clear()` unchecks every row and returns focus to the `[data-select-all]` checkbox (checked or mixed for the rows) or the first row; each count and the clear are announced; rows removed by an action are recounted; `talos:select` `{ count, values }`. Chamfered bar; `--sticky` pins it to the bottom of a scroller. Covers xprmts bulk-actions-bar.
- `<talos-filter-toolbar>`: wires a `.talos-toolbar` of `.talos-chip` filters (`button[data-filter]`, count in `__meta`): a press flips `aria-pressed`, `[data-summary]` reads the active filters (`summary` template, `empty-label`), `[data-clear]` releases them all, is disabled while none is on and hands focus to the first filter; each change is announced. `value`/`values` reflect; form-associated (one entry per active filter); `talos:change` `{ value, values }`. Covers xprmts filter-toolbar.
- `<talos-pin>`: pin an item to keep it. A toggle button (`aria-pressed`) with a pin mark, hollow and tilted when loose, filled and upright when pinned; `pinned` reflects, a press fires `input`, `change` and `talos:change` `{ pinned, value }`; form-associated, submitting `name=value` while pinned like a checkbox. Covers xprmts pin-button.
- `talos-list.css` (in `all.css`, export `./talos-list.css`): `.talos-list` and `.talos-list-row`, one item with `__media`, `__body` (`__title`, `__meta`), `__trail` and `__actions`, as `<li>`, `<a>` or `<button>`; `__link` on the title stretches it over the row while the actions stay their own targets; `[aria-current]`, `[aria-selected]` and a checked row checkbox mark the row; `--divided`, `--dense`. `.talos-task-list`: rows of `label.talos-task` on native `.talos-checkbox`, a ticked task struck through, and `__remaining` / `__total` filled by CSS counters. A `.talos-table` row with a checked checkbox cell is tinted. Covers xprmts list-row and task-list.
- `<talos-date-picker range>`: passes `range` and `span-unit` to its `<talos-calendar>`. The value is the ISO interval `start/end`, shown in the field and submitted as one entry; the calendar stays open after the first end and closes when the second (or a drag) commits; typed text is `start/end` or two locale dates joined by ` – `, ` - ` or ` to `; validity is checked per end; `talos:change` carries `{ value, start, end }`; Escape drops a pending start before it closes.
- Interface sound kit, `@j_shelfwood/talos-ui/sound` (also in the CDN bundle): Web Audio synthesised cues, no audio files. Off by default; one persisted on/off (`sound.enabled`) and master volume (`sound.volume`); a cue does nothing while off, before a user gesture unlocks audio, or while the page is hidden (a hidden page mutes a running hold or loading loop). Cues: `click`, `type` (varies per key), `select` (pitch climbs with `index`), `toggle-on`/`toggle-off`, `open`, `close`, `page`, `send`, `notification`, `success`, `reward`, `warning`, `error`, `delete`, `camera`, `paper-slide`/`paper-settle`, `lift`/`drop`, `tick`, `hold-finish`/`hold-cancel`. `sound.hold()` returns a controller (`progress(p)`, `finish()`, `cancel()`), `sound.loading()` a stop function. `bindSounds(root, { events })` plays `data-talos-sound` markup and maps talos:* events (`EVENT_CUES`). On/off and volume changes fire `talos:sound` on the document; `sound.reducedMotion` exposes the preference without muting.
- `<talos-sound-toggle>`: the on/off switch for the sound kit (`aria-pressed`, `label`, `disabled`, `.enabled`, `talos:change {enabled}`); every toggle on the page follows the kit, and turning sound on plays `toggle-on`.
- `bun run test:visual:sound`: renders every cue, a hold and a loading run in Chromium through an OfflineAudioContext and fails on silence, overlong output or a peak at or above 1.0.
- Marketing page sections in the opt-in `talos-marketing.css` (not in `all.css`), each plain semantic HTML plus `.talos-*` classes on the chamfer engine, with an Astro wrapper rendering the same markup from props: `.talos-section` (`Section.astro`), `.talos-page-heading` (`PageHeading.astro`: breadcrumb slot, eyebrow, h1, lead, actions), `.talos-cta` (`CallToAction.astro`), `.talos-features` / `.talos-feature` (`FeatureGrid.astro`, `--wide` spans two tracks), `.talos-pricing` / `.talos-plan` (`PricingPlans.astro`: `--featured` with a text flag and a heavier forced-colors border; excluded features spoken as "Not included"), `.talos-testimonials` / `.talos-testimonial` (`Testimonials.astro`: figure, blockquote, figcaption with `.talos-avatar`; `--single`), `.talos-logos` (`LogoRow.astro`: wrapping row, or `--marquee` that stops, hides its copy and wraps under reduced motion and pauses on hover and focus), `.talos-articles` / `.talos-article-card` (`ArticleGrid.astro`: stretched title link, `<time>`), `.talos-contact` (`ContactSection.astro`: talos-forms fields beside a routes panel), `.talos-signin` (`SignInForm.astro`: `<talos-password-field>`, remember, forgot link, providers, error alert tied to the email field), `.talos-notfound` on `.talos-empty` (`NotFound.astro`: code, search, way back), `.talos-releases` / `.talos-release` (`ReleaseNotes.astro`: linkable version headings that clear `--talos-nav-h`, `<time>`, changes grouped by kind) and `.talos-preview-card` (`PreviewCard.astro`: the peek inside `<talos-popover>`, spans only so it may sit in a paragraph). Icon positions are empty slots. `bun run test:visual:marketing` screenshots every section and checks the chamfer, the highlighted plan with and without colour, the marquee under both motion preferences, the stretched link, the release anchors and the phone layout.
- Time-series chart frame, `src/wc/chart-frame.ts`: the shared pieces of every x/y chart as pure functions over generic series (`normalizeSeries`: `{ values }` per index or shared `.x`, or `{ points: [{x, y}] }`, x as number, Date or ISO string; a null or non-finite y is a gap). Scales and ticks (`linearScale`, `niceDomain`, `niceTicks`, `timeTicks`, `formatX`, `extentX`, `extentY`, `stackSeries`), paths (`linePath`, `areaPath`, `markPath`), the no-colour vocabulary (`MARK_SHAPES`, `CHART_PATTERNS` from the timeline's solid/hatched/dotted/outline plus crosshatch, `DASHES`), the reading line (`xValues`, `nearestIndex`, `readingAt`, `stepIndex`), `brushDomain`, `forecastCrossing`, `periodDelta`, and `renderTicks`/`renderLegend`/`patternDefs`/`CHART_CSS`. Series and points are clamped to `MAX_SERIES` (24) and `MAX_POINTS` (10 000).
- `<talos-chart>`: multi-series line, area (`stacked`) and bar chart with x/y axes and a second y axis (`axis: "right"`), point marks per series, a legend that toggles series (`talos:select`), a reading line on hover or from the keyboard (arrows, PageUp/PageDown, Home/End; `talos:hover`) naming every series' value at x, a range selector (`brush`: drag, or Shift+arrows and Enter; `zoomTo()`, `resetZoom()`, `talos:zoom`), a ghost series for the previous period with the like-for-like delta, a forecast to `limit` naming the crossing x, and `replay` (draws in x order over `duration`; `static` and reduced motion show it whole). `x-type="time"` takes epoch ms, Dates or ISO strings. `<talos-trend>` stays the single-series sparkline.
- `<talos-stat-chart>`: a stat that opens into the `<talos-chart>` of its series (button with `aria-expanded`, `open` attribute, `talos:open`/`talos:close`), replaying the line on open when motion is on.
- `<talos-multiples>`: small multiples, one cell per series on a shared y scale (`scale="independent"` to opt out), with one keyboard reading line through every cell.
- `<talos-chart stacked="expand">` (shares over time: each x as shares of its total on a 0-100 % axis, the share in the reading; an x totalling 0 is a gap, not 0 %) and `stacked="stream"` (a streamgraph: layers centred on 0, no y scale). Chart frame: `stackSeries(series, offset)` with `zero | expand | center`; `extentY` reads stack bottoms too.
- Chart frame: `density` (Gaussian kernel density estimate), `bandwidth` (Silverman), `quantile`, `rankSeries` (1 = highest, ties share the better place, gaps take no place), `setActiveOption` (the listbox option of every chart's keyboard model) and `svgPoint` (pointer to viewBox units); `CHART_CSS` carries the shared head, caption, values and plot focus styles.
- `<talos-scatter>`: two measures per item, series by mark shape, an optional third measure sizing the mark by area (`size-max`), `fit` (least-squares line), the nearest item on hover and every item from the keyboard (`talos:hover`), legend toggles (`talos:select`). Items without a finite x or y are left out and counted.
- `<talos-swarm>`: every item as a dot along one axis (beeswarm, `swarmOffsets`); groups by mark shape, a median rule, the view grows taller instead of overlapping dots; `.items` or `data`.
- `<talos-ridge>`: distributions across groups as overlapping density ridges on a shared axis and height scale (`overlap`, `row-height`), a median tick per group; Up/Down read a group's median, middle half and count.
- `<talos-horizon>`: a folded line chart (horizon), one short row per series cut into `bands` folds on one shared scale; negatives fold down from the top in a hatched fill with a ▼ on the value; one reading line through every row.
- `<talos-slope>`: items across ordered columns, labelled at both ends (spread so they never overlap) with the move since the previous column (▲ +12 / ▼ -3). Two columns is a before-and-after slope chart; `rank` (or `rank="asc"`) plots places instead of values, a bump chart with ▲ 2 / ▼ 1 place changes. Up/Down pick an item, Left/Right/Home/End a column.
- `format.ts` `formatPlain(el, n, intlOptions)`: locale-aware text with fixed Intl options, for axis ticks and percentages that ignore the element's `format`.
- Categorical and composition charts, each with a property API (`.items`, or `.categories` + `.series` on the ribbon), the 0.13 state, format and motion contract, `role="img"` with a live summary (the sunburst is a listbox), and missing values shown as `—` with nothing drawn:
  - `<talos-bars>`: amounts per category, `orientation="horizontal|vertical"`, `ranked` for a ranked list (rank, label, bar, value; no data last). Each bar takes its own warn/crit band and leads its value with ▲ / ■.
  - `<talos-share>`: parts of one whole as `shape="donut|pie|bar|waffle"` (the waffle is 100 tiles, one per percent, apportioned by largest remainder). Without items, `value` of `max` is one banded share with `talos:band`.
  - `<talos-treemap>`: parts by area, squarified; each tile states label, value and share.
  - `<talos-rings>`: values as concentric rings; a per-item `goal` makes them progress rings, closing past the goal while the key states the true percent.
  - `<talos-sunburst>`: a hierarchy as rings; arrows move over the focused node's children, Enter or Space drills in (or selects a leaf), Escape or Backspace climbs; `talos:select` {path, value, leaf}.
  - `<talos-waterfall>`: steps floating to a total, subtotals via `{ total: true }`; increases solid, decreases hatched; a step with no value makes every later total no data. The total is banded and emits `talos:band`.
  - `<talos-ribbon>`: per category a column stacked largest on top (height = total, order = rank), ribbons joining each series between columns.
- `src/wc/chart.ts`: what the categorical charts share (item normalisation, series fills on chart-frame's pattern vocabulary with HTML counterparts, the value key, `shareText` over `formatPlain`, sector paths, apportionment, motion sync).
- `<talos-action>`: wraps a light-DOM button and moves its label idle → busy → done | failed. A `talos:action` listener calls `detail.waitUntil(promise)` (and `detail.progress(f)`); fulfilled ends in `done-label`, rejected in `failed-label`, each announced through a polite live region, back to idle after `reset` ms. A press while busy is ignored; the `state` attribute drives it from the server. `.talos-action__icon` turns while busy (the refresh button). `--talos-progress` on the host fills the button. Covers xprmts changing-label and refresh-button.
- `<talos-copy>`: a press writes `value`, the `for` element's value or text, or the enclosing `.talos-code__body` to the clipboard; the label turns "Copied" (announced) and the button carries `[data-copied]` until `reset`; a refused write reads "Copy failed". Wires the existing `.talos-code__copy`. Built on `<talos-action>`. Covers xprmts copy-button.
- `<talos-download>`: a press fetches `href`, fills the button and shows "Downloading 42%" as the bytes arrive (when the server sends Content-Length), then saves the Blob as `filename`; an HTTP or network error reads "Download failed". Cancel `talos:action` to handle the download yourself. Built on `<talos-action>`. Covers xprmts download-button.
- `<talos-delete>`: a press opens an undo window instead of deleting; the button reads "Undo 5s" counting down over a draining fill, holds while a pointer comes back over it or keyboard focus is on it (not the focus the press left behind), and fires `talos:commit` when the window runs out (a second press fires `talos:undo`). Each step is announced; removal while pending never commits. Covers xprmts delete-button.
- `<talos-hold>`: confirm by holding the button (pointer, or Space/Enter held) for `duration`; a danger fill tracks the hold, early release fires `talos:cancel`, completion fires `talos:confirm` and is announced. A plain click only announces the hint (also the accessible description) and never submits a form. Covers xprmts hold-to-burn.
- `.talos-button-group`: related buttons joined into one control: inner buttons square, the last keeps the bottom-right cut, neighbours share one hairline, the hovered, focused or pressed button rises. Works one level down (`<talos-action>`, `<talos-menu-button>`). Covers xprmts button-group.
- `.talos-split-button`: a main action joined to a `<talos-menu-button>` whose trigger is the narrow `.talos-split-button__toggle`. Covers xprmts split-button.
- `<talos-count>`: a count badge capped at `max` ("99+") with the full count and its `label` noun in the accessible text; zero and no data hide it (`show-zero` keeps 0); `tone` takes the severity vocabulary; `corner` hangs it on the parent's top-right corner, inside the corner on a clipped button or panel. Covers xprmts count-badge.
- `<talos-private>`: masks every `.talos-private__value` inside with dots until the reveal button is held (`mode="hold"`, pointer or Space/Enter) or toggled (`mode="toggle"`, `aria-pressed`). The mask is CSS: no layout shift, the value leaves the accessibility tree and reads "hidden", and it holds in forced colours. Covers xprmts private-balance.
- `<talos-highlight>`: wraps a list or tab row and slides one `.talos-highlight__box` to the hovered or focused item, back to the selected one (`aria-selected`, `aria-current`, `aria-pressed`, `.is-active`) when both leave; hidden with no selection. Eased by CSS, jumps on first show, under `static` and reduced motion. Covers xprmts following-highlight.
- `<talos-context-menu>`: a right-click on the target opens its `.talos-menu` at the pointer; Shift+F10 or the ContextMenu key opens it at the focused target; Esc or an activation returns focus. Extends `<talos-menu-button>` (same items, keys, type-ahead, events, light dismiss), which now exposes protected trigger hooks for it. `anchor.ts` gains `placeAtPoint`. Covers xprmts right-click-menu.
- `<talos-cursor-caption>`: a caption that follows the pointer and says what a press will do, from the nearest `[data-caption]` or the host `caption`; placed beside the point by `anchor.ts` `placeAtPoint`, aria-hidden (the target keeps its own label), hidden for touch, and shown at an element that takes visible keyboard focus. Covers xprmts cursor-caption.
- `@j_shelfwood/talos-ui/toast`: `toast(opts | title)` queues a `.talos-toast` in the page's `.talos-toast-region` (created when absent): tone glyph (✓ ▲ ■ i) beside the colour, optional action button (`.talos-toast__actions`), close button and Esc, auto-dismiss after `duration` held while hovered or focused, at most `max` on screen with the rest waiting. The region is a polite live region; a critical toast is `role="alert"`. Returns `{ element, dismiss(), closed }`; `dismissAllToasts()`. In the CDN bundle. Covers xprmts toast.
- `<talos-toggle multiple>`: a toggle group. Each segment is a toggle button (`aria-pressed`) in a `role="group"`; any number may be on, none included. `value` is the comma-separated list of pressed options in option order, `.values` the same as an array; the form submits one `name=option` entry per pressed option. Arrow keys, Home and End move focus only, Enter, Space and a click flip the focused segment. Forced-colors rules for the toggle in both modes.
- `<talos-rating>`: a score out of N chamfered marks (`max` up to 10, `step` 1 or 0.5), the APG slider pattern with the score as `aria-valuetext` ("3.5 of 5") and a visible readout, pointer preview, the left half of a mark for a half step, `readonly`, `required`. Form-associated (`name=value`).
- `slider.ts`: the shared slider model (`snap`, the APG `sliderKey` table, `setSliderA11y`) behind the new numeric controls.
- `<talos-range-slider>`: a low and a high value on one track. Two `role="slider"` thumbs, each bounded by the other (they meet, never cross), APG keys per thumb, a track press takes the nearer thumb and drags it. `value` is `low,high` (`.low`, `.high`); the form submits two `name` entries, low then high. Readout and announced text follow `format`/`unit`/`locale`.
- `<talos-arc-picker>`: turn a dial to set a level. The interactive sibling of `<talos-gauge>` on the same arc (`arc.ts`, now shared by both): press and drag round the arc, APG slider keys, warn/crit/invert bands with `talos:band` and the band cue on the readout, `format`/`unit`/`locale`, the state trio, `required`. Form-associated (`name=value`). Rows in `contract.test.ts` and `band-cue.test.ts`.
- `<talos-wheel-picker>`: roll through values on a scroll-snap wheel; the row settled in the centre band (two hairlines) is the value. Rows from `options` (`value:Label`) or numeric `min`/`max`/`step` (formatted, at most 1000), a listbox with `aria-activedescendant`, arrow/Page/Home/End keys and first-letter typeahead, click to roll a row in, smooth scrolling off under `static` or reduced motion. Form-associated (`name=value`).
- `<talos-time-picker>`: a time of day in hour, minute and (where the locale counts 12 hours, or `hour-cycle="h12"`) AM/PM segments, each an APG spinbutton: arrows with wrap and AM/PM carry, `step` in minutes, typed digits that move on when a segment is complete, A/P, Backspace to clear. Valued as 24-hour `HH:MM`; validity for `required`, `min`/`max`, `step` and bad input. Form-associated (`name=HH:MM`).
- `<talos-color-picker>`: choose an exact colour. A saturation/brightness area and a hue strip (both APG sliders, pointer drag, Shift for ten) and a hex field (`#rgb` or `#rrggbb`, committed on Enter or blur, junk restores), bound to one lowercase `#rrggbb` value; the hue survives a grey. `required`; forced-colors rules. Form-associated (`name=#rrggbb`).
- `<talos-file-upload>`: a drop zone with a browse button (a native chooser) and the chosen files listed with their size (`formatByteSize`, new in `format.ts`) and a remove button. `accept`, `multiple` and `max-size` leave files out and name them in a polite status line; a form submits each file under `name`, a form reset clears the list; `required`.
- `<talos-signature-pad>`: sign by hand on a chamfered pad with a dashed baseline. Pointer strokes (coalesced events, smoothed through midpoints) are kept as points and redrawn on resize at the device pixel ratio; the value is a PNG data URL set at the end of each stroke, a clear button wipes it. `ink`, `stroke-width`, `required`; the pad is an image named signed or not signed. Form-associated (`name=<data URL>`), a form reset clears it.
- `<talos-expanding-picker>`: options that open to a preview, then one is chosen. Each child element with a `value` (and `label`) is an option whose content is slotted into its panel; an APG accordion (one panel open, arrow/Home/End between headers, `talos:open`) where the panel's choose button (`aria-pressed`) sets the value. The chosen header carries a ◆ mark and "chosen" for screen readers; the height transition is off under `static` or reduced motion. Form-associated (`name=value`).
- `<talos-calendar range>`: a date range picker. The value is an ISO 8601 interval `start/end`; the first pick anchors the start, the pointer or the focused day previews the run, the second pick commits (either order); drag a committed end to move it, or press and drag across days for a range in one stroke; Escape drops a pending start. The ends are filled and the days between tinted with hairlines (`data-range`), a live `part="span"` caption reads "14 Dec – 18 Dec · 4 nights" (`span-unit="days"` counts inclusively). `.start`/`.end`; `talos:change` carries `{ value, start, end }`; validity checks both ends (`rangeValidity`, `parseIsoRange`, `daysBetween` in `date.ts`).
- Media elements, sharing `src/wc/media.ts` (ratio parser, chamfered frame, hatch, media button). Each is in its own register entry; images in tests are generated, none ship:
  - `<talos-picture>`: keep a picture's shape before it loads. The frame takes `ratio` (or the img's width/height) before any byte arrives, holds a hatched placeholder, fades the image in on load (`static` and reduced motion skip the fade); `data-loaded` / `data-failed`, the alt text as fallback, `talos:load` / `talos:error`. Covers xprmts picture-frame.
  - `<talos-before-after>`: two slotted pictures split by a divider dragged across them or moved with APG slider keys; form-associated position (percent). Covers xprmts before-and-after.
  - `<talos-picture-viewer>`: a lightbox on a native modal `<dialog>`: zoom (buttons, +/-/0, wheel about the pointer, double click), pan (drag, arrows while zoomed, clamped to the stage), previous/next through `.items`, Escape closes and focus returns; `talos:open` / `talos:close` / `talos:select` / `talos:zoom`. Covers xprmts picture-viewer.
  - `<talos-gallery>`: a thumbnail grid (links, `data-full`, `data-caption`) with one tab stop and arrow keys by row and column, opening the set in `<talos-picture-viewer>`; closing focuses the thumbnail last shown. Covers xprmts image-gallery.
  - `<talos-carousel>`: a scroll-snap track with previous/next, an "n / N" position and tick marks, on the APG carousel pattern (named region, "n of N" slides, polite live track). `per-view`, `loop`; rotation only with `autoplay`, behind a rotation button, paused on hover and focus, never under reduced motion or `static`; `talos:change` { index }. Covers xprmts carousel.
  - `<talos-preview-rail>`: ticks or thumbnails (`thumbs`), one per item of a `for` target, previewing on hover (the pointer scrubs the rail) or focus and jumping the target on a press; drives `<talos-carousel>` through `goTo()` and follows its `talos:change`. Covers xprmts preview-rail.
  - `<talos-palette>`: the dominant colours of an image (`src` or `for`), sampled on a 64 px canvas and split by median cut at the best value gap (`palette.ts` `extractPalette`, exported); swatches with hex (or rgb) and share that copy on a press. A canvas the browser will not read is reported, never guessed. Covers xprmts color-palette.
  - `<talos-audio>`: a HUD control strip over a native `<audio>` (child or `src`): play/pause, scrubber with m:ss time, mute and volume; Space/K and M from anywhere in the player, 5 s / 30 s seeks; an unknown duration reads —. Covers xprmts audio-player.
- Studies:
  - `<talos-world-clock>`: local times across cities on one scale. One row per IANA zone (`zones`), each a strip of its own local hours (night hatched, local midnight dated, half-hour zones and DST from Intl) under one shared cursor; Left/Right 15 min, PageUp/PageDown and the −1h/+1h buttons an hour, Home or Now back to now, drag to scrub; follows now with one wake per minute boundary. Row in `contract.test.ts`. Covers xprmts world-clock.
  - `<talos-seat-map>`: choose seats on an APG grid (row letters, numbered columns, `aisles`): available, `taken`, selected; `pairs` takes the partner in the same block, `max` caps the choice and says so. Form-associated: one `name=seat` entry per selected seat, `required`. Row in `contract.test.ts`. Covers xprmts seat-map.
  - `<talos-journey>`: a shipment's stages (`.stages`: label, time, place, note, severity) in the `.talos-steps` vocabulary, done / current / planned, with the marker `progress` along the current leg, horizontal or `orientation="vertical"`; the current stage's severity is the element's band with the ▲ / ■ cue. `locale`, `time-zone`, the state trio. Rows in `contract.test.ts` and `band-cue.test.ts`. Covers xprmts delivery-tracker.
  - `<talos-crop>`: a crop box over a slotted image, moved by drag or arrows, resized by eight handles or Alt+arrows, drawn anew by a press outside it, `aspect` locked; the value is "x y width height" in source pixels (the img's natural size or `width`/`height`). Form-associated. Covers xprmts crop-selector.
- `<talos-number-field>`: a number you type or nudge (APG Spinbutton). Decrement and increment buttons step once on press and repeat while held; Up/Down step, Page Up/Down step ten, Home/End go to `min`/`max`, Enter commits the typed text (read in the element's locale and clamped), Esc reverts it. A nudge snaps to the `step` grid from `min`. Form-associated: submits the raw number, `required` reports valueMissing. `.valueAsNumber`, `stepUp()`, `stepDown()`.
- `<talos-money-input>`: an amount shown grouped to the currency's minor unit with the symbol on the locale's side (`currency`, `locale`); submits the raw number. The number field's keyboard; the stepper shows only with `step`.
- `<talos-password-field>`: wraps a light-DOM native `<input type="password">` (created from `name`/`autocomplete`/`required` when absent), so password managers and the form see a plain field. A reveal toggle (`aria-pressed`, keeps focus and caret, hidden again on submit, `talos:change` `{ revealed }`), a Caps Lock hint (`part="caps"`, polite status) and, with `strength`, a four-bar meter with a word per score (`strength-labels`) and a band colour; `passwordScore(text)` is exported. `talos-forms.css` pads the input for the button.
- `<talos-one-time-code>`: N single-character cells (`length`, 1-12; `mode` numeric or alphanumeric). Typing fills and advances, a paste or the first cell's `autocomplete="one-time-code"` autofill fills every cell, Backspace clears and steps back, arrows/Home/End move; a cell past the first empty one is not reachable. Form-associated: submits the code, `required` reports valueMissing then tooShort; `talos:complete` `{ value }` when the last cell fills.
- `<talos-tag-input>`: free-entry tags as chips. Enter, a comma or blur adds the typed text, a paste splits on commas and new lines, repeats are ignored, `max` caps the count. Backspace in an empty field removes the last tag; Left from the field start walks the chips, Backspace/Delete remove the focused one; each chip has a named remove button; changes are announced in a polite status. `.value` is a `string[]`; one form entry per tag; `required` reports valueMissing. `addTag()` / `removeTag()` change it without events.
- `<talos-edit-in-place>`: text that becomes an input to rename something without a form. A button at rest (value plus a hidden "Edit {label}"); click, Enter or Space opens the field with the text selected; Enter or blur commits, Esc reverts, focus returns to the button; an unchanged or (with `required`) blank commit fires nothing. `talos:change` `{ value, previous }`; `editing` reflects; `edit()`. Form-associated.
- `<talos-number-pad>`: a quantity keypad (digits, clear, enter) under a readout. Keys are one roving tab stop with arrows through the 3 × 4 grid; typed digits, Backspace and Escape work with focus anywhere in the pad. A digit past `max` or `max-length` is refused and its key reads `aria-disabled`. Each change fires `talos:change` `{ value }`; Enter fires `talos:submit` `{ value }`. Form-associated.
- `<talos-phone-number>`: a country (native select of names in the element's locale, shown as flag and calling code) and a national number, submitted in E.164 form. One trunk 0 is dropped (kept for IT, SM, VA); typing or pasting `+44…` / `0044…` switches the country; `value` sets both parts and `country` settles a shared code (+1, +7, +44). `countries` limits and orders the list; the default country is the locale's region. Form-associated: valueMissing when required, typeMismatch under 4 national or over 15 total digits. Calling codes and parsing live in `src/wc/phone.ts`.
- `src/wc/field.ts` (`FIELD_CSS`, `FIELD_BUTTON_CSS`): the shadow-root text-field chrome (edge/fill ladder, cut corner, invalid and disabled states, forced colors) for form controls. `format.ts` gains `parseNumber(el, text)` (typed text in the element's locale), `currencyParts(el)` and `currencyOf(el)`.

### Changed
- `FormControl.value` may be a number or null, for numeric controls.

## [0.17.3] — 2026-12-14

### Changed
- Chamfer engine: where `corner-shape: bevel` is supported (Chromium 139+), every engine element sets `border-radius` per corner from `--_tl/--_tr/--_br/--_bl` with `corner-shape: bevel`, so the border itself runs round the cut at the width of the straight edges and eases with `--_edge` transitions. `--_cut-lines` is four `none` layers there, so rules that stack their own background layers on it (`.talos-select`, `.talos-timeline__lane`, `.talos-navbar-pill`) keep aligned. Other browsers keep the 1px gradient diagonals. The `clip-path` stays on both paths (same outline as the bevel), so children, the panel sheen and overflowing content stay inside the cut. Forced colors also reset the radii; `.talos-alert--bare` and the input inside `.talos-input-group` square theirs. `chamfer-engine.test.ts` holds the `@supports` list to the registry and fails on a rule that drops the clip without the radii; the visual suite checks the bevel border pixel, a panel with an overflowing child, and reruns the corner checks with corner-shape disabled.

### Added
- README "Dark Reader": dark talos sites put `<meta name="darkreader-lock">` in `<head>`; Dark Reader otherwise repaints the page to `#181a1b` and turns `calc()`-derived surfaces near-white.

## [0.17.2] — 2026-12-14

### Fixed
- `<talos-command>`: closing the palette clears the query. A query left over from the last open (one with no matches, say) used to persist, so reopening showed an empty list and Enter did nothing. The clear refilters the list and fires the host's `input` event, so a server-mode palette or `wire:model` resets with it.

## [0.17.1] — 2026-12-14

### Fixed
- Brand accent contrast: under `[data-talos-brand]`, `--talos-accent` was the raw brand, so a light brand in the light scheme (amber `#f59e0b`, 2.15:1 on white) or a dark brand in the dark scheme (`#003b73`, 1.87:1 on black) made links, active navigation, selected and focus marks unreadable. The accent is now the brand mixed in OKLCH toward the foreground by `--talos-accent-shift-dark-ink` / `--talos-accent-shift-light-ink` (dark scheme 18% / 66%, light scheme 49% / 9%), and clears 4.5:1 on `--talos-surface-0..4` for any brand colour in both schemes; `brand-contrast.test.ts` sweeps the sRGB gamut per scheme and checks the nine client brands, and the visual suite checks that Chromium resolves the mixed accent to the colour `tokens-resolve.ts` measures. `--talos-brand` (fills with `--talos-text-on-brand`) and `--talos-accent-hsl` (tints) stay the raw brand. `.talos-progress` and `--talos-code-attribute` read the accent colour instead of the raw channel. The README caveat that a dark brand needs the light scheme is gone.
- `<talos-command>` `hotkey`: a shortcut without Meta, Ctrl or Alt (`/`, `v`) no longer fires while the user types in an `<input>`, `<textarea>`, `<select>` or contenteditable, including a field inside a shadow root (read from the event's composed path), nor during IME composition. Modifier shortcuts (`mod+k`) still fire everywhere. The check lives in `hotkey.ts` `matchesHotkey`.
- `.talos-accordion` on a chamfered panel: the accordion's hairlines (`border-top` on the group, `border-bottom` on an item) moved to a sub-layer, `components.talos.edges`, which ranks below the chamfer engine, so `<details class="talos-accordion__item glass-panel">` (or `talos-chamfer`) keeps the engine's edge and clip on every side. A plain accordion is unchanged.

## [0.17.0] — 2026-12-14

Opt-in theming and app primitives for client-branded apps. The default dark HUD is unchanged (tokens-parity snapshot): an app changes only when it sets `data-talos-scheme`, `data-talos-brand`, imports `filament.css`, or uses a new element. Behaviour changes for existing users: `talos-toggle` now also fires native `input`/`change`; overriding `--talos-foreground-hsl` now also shifts the text and edge roles derived from it.

### Added
- Filament 5 panel theme, `@j_shelfwood/talos-ui/filament.css` (`src/filament/theme.css`), imported after Filament's vendor theme in a panel's Tailwind 4 `viteTheme` file. It redeclares Filament's palette on `.fi-body` (Filament writes it as unlayered `:root` variables): `--primary-50..950` as an OKLCH ramp around the talos brand (the accent without one; shade 600, the primary button fill, is the brand), `--gray-*` as talos neutrals, `--danger/-warning/-success/-info-*` around the talos bands. Filament's `.dark` maps to the talos dark scheme and its absence to the light scheme (`html.fi:not(.dark)` carries the tokens.css light block). In `utilities.talos` it gives the body, topbar, sidebar, sections, tables, inputs and modals talos surfaces, square talos edges and Oxanium headings, and chamfers the buttons, badges and dropdown panels (containers stay unclipped, because Filament hangs select and action dropdowns outside them); under a brand the light scheme keeps the brand accent; filled primary and status buttons take the talos ink instead of the shade Filament picks in PHP. README "Use — Filament 5" gives the render hook and a PHP port of `brandInk()`/`brandChannels()`; `src/filament/theme.test.ts` keeps the copied light and engine blocks equal to their sources, compiles the theme with Tailwind 4 and runs the PHP helper against theme.ts, and the visual suite checks a Filament stand-in (`test/visual/filament.html`): primary button = brand over Filament's `:root` palette, brand ink, unclipped containers, the brand accent in the light scheme, `.dark` toggling the scheme.
- `<talos-combobox>` `remove-label` (chip remove button name, `{label}` placeholder) and `required-message` (validation message) so non-English apps can replace the defaults.
- Opt-in brand theming: `[data-talos-brand]` with `--talos-brand-hsl` (required) and optional `--talos-brand-2-hsl` / `--talos-brand-3-hsl` (exposed as `--talos-brand-2/-3`, falling back to the brand). Under it `--talos-accent-hsl` is the brand, so every accent use follows it; the status bands never change. Derived in OKLCH with `color-mix()`: `--talos-brand-hover` (15% away from the ink), `--talos-brand-subtle` (16% brand over surface-0), `--talos-brand-edge` (60% brand toward the foreground, ≥ 3:1 on surface-0). `--talos-text-on-brand` is 2% grey by default or white under `data-talos-brand-ink="light"`. The `:root` dark output is unchanged (`tokens-parity.test.ts`).
- `@j_shelfwood/talos-ui/theme` (`dist/theme.js`, no DOM): `brandInk(hex)` picks the ink with the higher WCAG contrast (≥ 4.5:1 on any brand colour), `brandChannels(hex)` gives the `--talos-brand-hsl` triple. `brand-contrast.test.ts` checks the client brands (Filament Indigo 500/600, Teal 600, Amber 500, `#f47b20`, `#0273aa`, `#003b73`, `#ff5f00`, `#3c2415`): on-brand text at rest and hover ≥ 4.5:1, brand edge ≥ 3:1 on surface-0, primary text on brand-subtle ≥ 4.5:1, in the dark and the light scheme. A `data-talos-scheme` container inside a brand keeps the brand accent and derives the brand tokens from its own surfaces. The visual suite checks that Chromium resolves every brand token to the colour `tokens-resolve.ts` measures.
- `tailwind.css` maps `--color-talos-brand`, `-brand-2`, `-brand-3`, `-brand-hover`, `-brand-subtle`, `-brand-edge` and `--color-talos-text-on-brand`.
- Opt-in light scheme: `data-talos-scheme="light"` on `<html>` or any container. It flips the colour channels (white background, black ink, a surface ladder from 100% descending by `--talos-surface-lift: -0.5`, a softer shadow channel), sets light band values (success, warning, danger, info at L 26-40%) and a dark accent (`140 70% 28%`, white on-accent ink), and raises the text and edge alphas. `css-contrast.test.ts` runs over both schemes: text and bands at 4.5:1, control edges, the focus ring and the accent at 3:1, on surface-0..4.
- `--talos-color-scheme` (`dark` | `light`): talos.css and talos-forms.css set `color-scheme` from it, so native pickers, scrollbars and form controls follow the scheme.
- `<talos-menu-button>`: a WAI-ARIA APG Menu Button over server-rendered light DOM (a trigger `<button slot="trigger">` or first button child, and a `.talos-menu`), so it works from Blade, Livewire and plain HTML. The menu becomes `popover="auto"` and is placed with `anchor.ts` (flips above near the viewport bottom). Roles: `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; `menu`, `menuitem`, `menuitemcheckbox`, `menuitemradio` (from `role` or `data-type="checkbox|radio"`, radio groups by `data-group`), `separator`. Keys: Enter, Space, ArrowDown open on the first item and ArrowUp on the last; in the menu Up/Down wrap, Home/End, type-ahead by label, Enter/Space activate, Esc closes and refocuses the trigger, Tab closes; disabled items are skipped. Events: `talos:select` `{ value, item, checked? }`, `talos:open`, `talos:close`; `<a>` items navigate natively. talos-nav.css adds the check column for checkbox and radio items, the fixed placement box, a forced-colors outline, and hides the menu until the element upgrades.
- `.talos-dialog` (`talos-dialog.css`, in all.css): a modal on the native light-DOM `<dialog>` opened with `showModal()`, so the browser supplies the top layer, inert page, focus trap, Esc and focus return; `closedby="any"` adds backdrop dismiss and a `<form method="dialog">` inside closes it with the submitter's value. Chamfered panel on the engine (and its forced-colors square box), `::backdrop` in `--talos-overlay-scrim`, parts `__header`, `__title`, `__body` (scrolls), `__actions`, sizes `--sm` (24rem), default (32rem), `--lg` (48rem), `--full` (full viewport below 640px). Opening and closing fade and lift via `@starting-style` and `allow-discrete` on `overlay`/`display`; instant under reduced motion.
- `@j_shelfwood/talos-ui/dialog` (`installDialogOpener()`, also installed by the CDN bundle `dist/talos-ui.js`): one delegated, idempotent, SSR-safe document listener set for `.talos-dialog`. `data-talos-dialog-open="<id>"` opens a dialog with `showModal()`, `data-talos-dialog-close` closes the nearest one with its `value` as `returnValue`; Invoker Commands (`commandfor`, `command="show-modal|close|request-close"`) run natively where supported and are polyfilled elsewhere. Emits composed, bubbling `talos:open` {opener} and `talos:close` {returnValue} (once per close, any cause) on the dialog, resets `returnValue` on open and returns focus to a still-connected opener. Alert dialogs: `role="alertdialog"` with `closedby="none"`.
- `@j_shelfwood/talos-ui/livewire` (`installLivewireAdapter(Livewire)`, not in the CDN bundle): one `morph.updating` hook that keeps talos overlays open across a Livewire 4 morph while their content updates. It carries `open` on a `.talos-dialog` (Livewire otherwise calls `close()`; an open modal stays in the top layer with its focus) and on a `<details>` in a `.talos-accordion`; on `<talos-menu-button>` and `<talos-popover>` the host's `open`, the trigger's `aria-expanded`/`aria-haspopup`/`aria-controls`/`anchor-name`, the box's `popover`, `data-open`, `data-side`, role and label wiring and inline placement, menu item roles, `tabindex` and `aria-checked`, and the generated ids (the morph keys by id, so a lost id replaced the whole overlay). Open and closed belong to the browser in both directions; attributes the server renders still win. Takes the Livewire object as an argument (no dependency, SSR-safe, idempotent, returns dispose); `carryOverlayState(el, toEl)` is the same step for a direct `Alpine.morph`. Replaces `wire:ignore.self` on talos overlays. Tested in happy-dom and in Chromium with `@alpinejs/morph` 3.17.5 (what Livewire 4.4.10 bundles) under Livewire's morph config.
- `.talos-accordion` (`talos-accordion.css`, in all.css): flat hairline rows on native `<details>`/`<summary>` (`__item`, `__summary`, `__body`); exclusive groups through a shared `name`; a chevron that turns when open; the house focus ring; height transition on `::details-content` with `interpolate-size` where supported, instant under reduced motion.
- `<talos-calendar>`: an inline month grid, the WAI-ARIA APG Date Picker grid, form-associated through `FormControl` and valued as `Y-m-d`. Attributes `value`, `name`, `min`, `max`, `weekdays-only` (Saturday and Sunday disabled), `locale` (month and weekday names through Intl; first day of the week from `Intl.Locale#getWeekInfo`, else Sunday for a US region and Monday elsewhere), `disabled`, `required`, `label`, `prev-label`, `next-label`. Keys: arrows by day (mirrored under RTL) and week, PageUp/PageDown by month, Shift+PageUp/PageDown by year (a missing day lands on the month's last), Home/End to the week's edges, Enter/Space select; focus stays inside [min, max] with one roving tab stop. `aria-selected`, `aria-disabled`, `aria-current="date"` on today, an `aria-live` month caption, previous/next month buttons. Native `input`/`change` then `talos:change` `{ value }` on a user selection. Validity: valueMissing, badInput, rangeUnderflow/rangeOverflow, patternMismatch (a weekend under `weekdays-only`). Chamfered HUD panel; disabled days are struck through; forced-colors and reduced-motion rules.
- `<talos-date-picker>`: the APG Date Picker Dialog. A light-DOM `<input class="talos-input">` (created when absent) plus a button that opens a `<talos-calendar>` in a `popover="auto"` box placed by `anchor.ts`; the picker, not the input or the inner calendar, is the form value. Typed text commits on `change`: `Y-m-d` or the locale's short numeric form with a four-digit year (`14-12-2026` for nl, `12/14/2026` for en-US), rewritten as `Y-m-d`; other text empties the value and sets badInput. Opening focuses the selected day (else today); a pick closes and focuses the button; Esc closes and returns focus; Alt+ArrowDown in the input opens. Attributes as the calendar plus `button-label`, `placeholder`, `placement`, `open`; `talos:open`/`talos:close`. `@j_shelfwood/talos-ui/wc/talos-date-picker` registers both elements.
- `FormControl` exposes the native constraint-validation surface of a form-associated element: `form`, `validity`, `validationMessage`, `willValidate`, `checkValidity()`, `reportValidity()` (from ElementInternals), so `el.validity.badInput` works on talos-toggle, talos-calendar and talos-date-picker.
- `<talos-combobox>`: a form-associated select with a listbox popup (WAI-ARIA APG Combobox). Options are light-DOM `<option value>` children, optionally in `<optgroup label>`, re-read whenever they change (a server render or a Livewire morph of the list). Attributes `name`, `value` (a comma list in `multiple` mode), `placeholder`, `disabled`, `required`, `multiple` (chips, the listbox stays open), `searchable` (an editable filter input), `label`, `empty-label`. `.value` is a string, or `string[]` with `multiple`; a user selection fires native `input` and `change`, then `talos:change`, so `wire:model` and `x-model` bind to it. Submits one form entry per value, resets to its initial `value` (or the `<option selected>` children), restores, reports `valueMissing` for an empty `required` field and draws the dashed danger edge once the user changed it or a submit failed. The listbox opens in the top layer (`popover="auto"`) under the field via anchor.ts, with `aria-activedescendant` focus. Keys: Down / Alt+Down open, Up / Down move, Home / End (select-only), Enter selects (closes in single mode), Alt+Up selects and closes, Esc closes and a second Esc clears the filter, type-ahead in select-only mode, Backspace removes the last chip.
- `<talos-command>`: a command palette (APG Combobox in a modal Dialog) placed inside a light-DOM `<dialog class="talos-dialog">`, so the top layer, focus trap and Esc stay native and `data-talos-dialog-open` / `commandfor` open it. `hotkey` (`mod+k`: ⌘ on Apple platforms, Ctrl elsewhere; parsed by `src/wc/hotkey.ts`), `open()` / `close()`, focus returns to the element focused before. Items are light-DOM `<option value>` and `<a href>` (value `data-value`, else the href), grouped by `<optgroup label>` or `data-group`, with `data-hint` shortcut text. Typing filters client-side (every word, or the letters in order, accent-insensitive); `server` turns that off and each keystroke fires a native `input` with `.value` / `.query` = the query for `wire:model.live`; a re-render keeps the active item when its value is still listed. Keys: Up/Down, Home/End, PageUp/PageDown, Enter (cancelable `talos:select` `{ value, item }`, then closes; a link navigates), Esc. `empty-label` shows when a query matches nothing.
- `FormControl.setFormValue` takes a `FormData` (one entry per value) and a restore state; `value` may be a `string[]`.

### Changed
- `<talos-combobox>` renders its listbox through `src/wc/listbox.ts`, shared with `<talos-command>` (grouping, active option, navigation, `aria-activedescendant`). A re-read of the options keeps the active option by value instead of by index.
- tokens.css writes no neutral as a literal: text, edge, focus and HUD roles compose from `--talos-foreground-hsl`, `--talos-text-on-accent` from `--talos-background-hsl`, shadows and the overlay scrim from the new `--talos-shadow-hsl`, and the surface ladder (surface-0..4, HUD fill) from three new channels: `--talos-surface-tint` (hue and saturation), `--talos-surface-lightness` (surface-0) and `--talos-surface-lift` (per-step direction and scale; a negative lift makes the ladder descend). The default dark scheme renders the same colours: `tokens-parity.test.ts` checks every colour token of `:root` against a snapshot taken from the literals. An app that overrides `--talos-foreground-hsl` now also shifts the text, edge, HUD edge and focus ring roles.
- The derived colour roles (surfaces, text, edges, bands, terminal) are declared on `:root, [data-talos-scheme="light"]` (in tokens.css, and the prose and code tokens in talos-prose.css and talos-data.css), so they resolve against a scheme set on any element. `talos-plane`, `talos-orbital` and the loading state stripe compose their outline, core fill and stripe from the background, shadow and foreground channels instead of black and white literals.
- `css-contrast.test.ts` resolves tokens per scheme selector through `src/tokens-resolve.ts` (var() with fallback, calc()), so a second scheme block is no longer invisible to it.
- `talos-toggle` fires bubbling native `input` and `change` events before `talos:change` on a user selection, so Livewire `wire:model` and Alpine `x-model` bind to it through `.value`. A `value` set from code fires nothing, as before.
- Shared helpers for the coming menu, combobox and calendar: `src/wc/form.ts` (`FormControl` base: form association, reset/restore/disabled, `setValidity`; `fireValueChange`) extracted from `talos-toggle`, and `src/wc/anchor.ts` (`placeAnchored`, `releaseAnchor`: CSS anchor positioning with the place.ts fallback) extracted from `talos-popover`, which places as before. The manifest generator reads members inherited from `FormControl` and lists the native events.

### Fixed
- `--talos-edge` (compass major ticks) and `--talos-surface-raised` (orbital tooltip) are declared, at the values their in-component fallbacks painted.
- Navbar Menu and TOC disclosure buttons hold a 24px minimum target height (WCAG 2.5.8); they rendered 18px tall.

## [0.16.1] — 2026-12-14

### Fixed
- Band cue (WCAG 1.4.1) on the six banded instruments that still showed warning and critical by colour only. `talos-range` and `talos-compass` prefix their readout with ▲ / ■ (`BAND_CUE_CSS`); `talos-dots` shows the glyph before the strip and `talos-flow` above the path's midpoint, both in a new `part="cue"` element that `BAND_CUE_CSS` styles and hides while there is no band (hide it with `::part(cue) { display: none }`); `talos-percentile` leads its p99 label with the glyph, and `talos-orbital` leads each warning or critical node label and the core label (worst band) with it. The glyph table lives once in bands.ts (`BAND_GLYPH`, `bandCue()` for SVG text); `band-cue.test.ts` derives the list of `emitBand` callers from the source, so an instrument without a cue fails the suite.

## [0.16.0] — 2026-12-14

Visible changes for every consumer: talos-gauge now opens at the bottom (it rendered upside down since 0.1), warning/critical readouts carry a ▲/■ glyph, `--talos-danger` is 3% lighter, invalid checkbox/radio borders are dashed.

### Added
- Prebuilt bundle for consumers without a bundler (Laravel/Blade, plain HTML): `dist/talos-ui.js` (every web component in one minified self-registering ESM file, no chunk imports) and `dist/talos-ui.css` (all.css with its `@import`s inlined, font `url()`s pointing at the sibling `dist/fonts/`). Exported as `./bundle.js` and `./bundle.css`; served by jsDelivr and unpkg at `/npm/@j_shelfwood/talos-ui@<version>/dist/talos-ui.css`. Built by `scripts/bundle/build.ts` as part of `bun run build`. README "Use — Laravel / Blade" now covers the CDN tags, copying `dist/` to `public/vendor/talos-ui`, and a `laravel-vite-plugin` import.
- `tailwind.css` maps every token family into Tailwind v4's theme: status colours (`success`, `warning`, `danger`, `info`) and the band names (`nominal`, `critical`), the surface ladder, overlay scrim, HUD and glass colours, text roles, edge roles and focus ring (`--color-talos-*`); the type scale with line heights (`text-talos-2xs` to `-2xl`); the mono font; radius (`rounded-talos-sm/md/lg`); spacing (`p-talos-1` to `-8`, density-aware); shadow (`shadow-talos`, `shadow-talos-float`); z-index (`z-talos-sticky` to `-tooltip`); easing (`ease-talos-glass/liquid/out`) and duration (`duration-talos-fast/mid/slow`). `src/tailwind.test.ts` compiles every mapped utility with the Tailwind v4 CLI.
- Band cue (WCAG 1.4.1): warning and critical no longer change only colour. `emitBand` reflects `data-band="warning|critical"` on the host of every banded instrument (`markBand`, exported from bands.ts; removed for nominal and no data), and the shared `BAND_CUE_CSS` prefixes the readout of gauge, meter, readout, stat and trend with ▲ (warning) or ■ (critical) in the band colour. Spark shows the glyph in a right gutter; led changes shape (round nominal, triangle warning, square critical). Hide the glyph with `::part(readout)::before { display: none }`.
- Typings: every element is in `HTMLElementTagNameMap` (`document.createElement("talos-gauge")` is a `TalosGauge`). Template props per framework, generated from custom-elements.json into `dist/jsx/`: `@j_shelfwood/talos-ui/jsx/react` (React 19), `/jsx/preact`, `/jsx/vue`, `/jsx/svelte`, `/jsx/astro`.
- Editor data, generated with the manifest: `dist/vscode.html-custom-data.json`, `dist/vscode.css-custom-data.json` and `dist/web-types.json` (package.json `web-types` field), each exported.
- `./package.json` export, and a `default` condition next to every `import` condition.
- CI: `tsc --noEmit` (`bun run typecheck`), a plain-Node import of every built entry (`bun run test:ssr`), and a packed-consumer job (`bun run test:pack`: `npm pack`, install the tarball, import every export in Node, type-check the element map and each framework's typings).

### Fixed
- Forced colors (Windows High Contrast): `.talos-chip` and `.talos-window` were missing from the forced-colors override, so their corners stayed clipped; every chamfer-engine class now squares its box and shows a `Highlight` outline on focus, and `.talos-range` (whose focus ring is a box-shadow the mode removes) gets the outline too. A test pins the forced-colors lists to the engine registry.
- `--talos-danger` is `0 80% 65%` (was 62%): it measured 4.33:1 on surface-4, now clears AA 4.5:1 on every surface step. `css-contrast.test.ts` checks every text token, band token and `.talos-label` at 4.5:1 and the control edges at 3:1 on surface-0 to 4.
- An invalid checkbox or radio has a dashed border, not only a red one.
- Server rendering: importing any web-component entry without a DOM threw `HTMLElement is not defined`. Elements extend `elementBase()` (`src/wc/base.ts`), which is an empty class without a DOM, so Astro frontmatter and Next/Nuxt SSR can import them.
- Six type errors in tests (`tsc --noEmit` is clean).
- `<talos-gauge>`: the arc opens at the bottom and fills left to right across the top, as documented. It opened upward (a bowl): the start angle sat upper-left and the path swept through the bottom. The value arc, needle and hub follow the new geometry; the needle still starts outside the readout keep-out.
- `<talos-plane>`, `<talos-spacecraft>`, `<talos-groundtrack>`: a sat or part with no `band` reads idle (muted colour) and its option announces "no data"; it rendered and announced nominal.
- `<talos-histogram>`: NaN and other non-finite values are dropped instead of counted; a population of only non-finite values is no data. The bar tween runs only when motion is on (`static` and reduced motion turn it off); `static` and `duration` are observed.
- `<talos-compass>`: the needle, its tail and the hub start outside a keep-out circle measured from the readout, so the pointer no longer crosses the heading number.
- `<talos-trend>`: the aria-label names the band of the current value (`60, warning, trend rising`).
- Matrix, plane and spacecraft listboxes take Home and End.
- `<talos-popover trigger="hover">` opened by keyboard focus closes when focus leaves both the trigger and the popover.
- `<talos-popover>` observes `label` and `delay`, and `<talos-panel>` observes `animate`: a later change applies (a label change renames an open dialog; adding `animate` runs the stroke-draw).
- Counts are clamped to a named maximum: `<talos-matrix>` `cols`/`rows` (`MAX_COLS`/`MAX_ROWS`, 1024), `<talos-orbital>` `rings` (`MAX_RINGS`, 16), `<talos-groundtrack>` `tracks` (`MAX_TRACKS`, 64), `<talos-ticker>` `cap` (`MAX_CAP`, 256), `<talos-spark>` and `<talos-trend>` `cap` (`MAX_CAP`, 4096).

### Changed
- Numeric attributes in corner, notch, range, led, readout, flow, plane, compass and trend are read with `num()`: a non-numeric value reads the default (a non-numeric notch `width` now draws the default notch instead of none). Gauge, compass, trend and flow write SVG geometry through `coord()`. `clamp` and `esc` have one copy, in `src/util.ts`.

## [0.15.0] — 2026-12-12

### Changed
- Type reads 10% larger. A new token `--talos-type-scale` (1.1) multiplies every step of the type scale (`--talos-text-2xs` to `-2xl`, now `calc(<rem> * var(--talos-type-scale))`) and every size a component sets itself (buttons, labels, eyebrow, slug, legends, the marketing layer, the web components and the Astro components, which fall back to 1 without tokens.css). SVG labels sized in user units scale with their SVG and are unchanged. An app tunes all type at once by setting `--talos-type-scale` on `:root`. Every consumer's text grows by 10%: fleet-ui and moon had text at 12.8 to 14.4px for body copy.
- `body` font size is `--talos-text-base` (15.84px), in the base layer at zero specificity, so an app's reading text starts at base unless its own body rule says otherwise.

## [0.14.1] — 2026-12-06

### Fixed
- Canvas: zoomed far out, Chrome painted black blocks over the canvas and the page's header after a pan. The world (`will-change: transform`) kept the raster scale it had when its layer was made, so the tiles in view at a low zoom ran past the GPU budget. The canvas now makes the layer again at the new scale once a zoom settles (`ZOOM_SETTLE_MS`) and at once when the zoom drops under `RASTER_DROP` (0.5) of it: two frames without `will-change`, then the stylesheet's value. A pan at a held zoom keeps the layer.

## [0.14.0] — 2026-12-05

### Added
- Canvas paint mode: `CanvasOptions.paint = { below, node }`. Below the zoom `below` the canvas draws the nodes in view on one 2D `<canvas class="talos-graph__paint">` over the stage (backing store = pane size x devicePixelRatio) instead of mounting them, so no `.talos-graph__node` exists; above it, DOM as before. Crossing `below` swaps the two in one frame. `node(ctx, n, state)` draws in world coordinates (the canvas sets `ctx.setTransform(dpr*zoom, 0, 0, dpr*zoom, dpr*x, dpr*y)` and saves and restores around the call). `PaintState` (`zoom`, `selected`, `lit`, `tracing`, `hovered`) is exported. While painting, a click selects the topmost node whose box holds the point (null on empty space), a hover fires `hover` with that id, toggles `.is-pointing` on the root and traces `quiet` edges; select and hover changes repaint. Lanes, breaks and edges stay DOM/SVG; the paint layer sits above them as the node layer does. Without a 2D context (happy-dom) nothing is painted and hit testing still works. Without `paint` nothing changes. For WKWebView, which tiled the scaled world of a few hundred SVG boxes (17.8k elements) and flickered while panning.
- `bun run test:perf:canvas`: DOM vs paint frame cost at a fit of a 400-box world (Chromium and WebKit).

### Fixed
- `test:visual:canvas` checks the dot grid layer of 0.13.2 (it still read `--talos-graph-x` and the root's background size) and covers paint mode.

## [0.13.2] — 2026-12-05

### Fixed
- Canvas: panning and zooming no longer restyle every box each frame. The canvas wrote `--talos-graph-x/-y/-zoom` on its root per frame; custom properties are inherited, so each frame recalculated the style of the whole world (with 351 boxes in view zoomed out: frames of 50-150 ms, measured in Chrome). The dot grid is now its own layer (`.talos-graph__grid`, moved by a transform, resized on a zoom change), and `--talos-graph-zoom` is written once a zoom holds for `ZOOM_SETTLE_MS` (120 ms); until then counter-scaled strokes scale with the world. The canvas no longer writes `--talos-graph-x/-y`. Same scene after the change: p50 16.7 ms, p95 17 ms, no long tasks.

## [0.13.1] — 2026-12-03

### Fixed
- Missing input is `data-state="unknown"` (no band colour, aria "no data") on seven instruments that stayed `live`: `<talos-flow>` without `rate` (rate 0 stays idle and live), `<talos-led>` without `state` and `value` (reads idle; it was a default green `ok`), `<talos-orbital>` without nodes, `<talos-groundtrack>` and `<talos-plane>` without sats, `<talos-spacecraft>` without parts, and `<talos-ticker>` with an empty window (like spark, matrix and histogram, an empty collection cannot tell a quiet stream from an unconnected one; the first pushed or seeded event makes it live).
- `[data-talos-density="compact"]` on a container now shrinks the controls inside it: `--talos-control-h-*` is re-declared wherever `data-talos-density` is set, not only computed once at `:root`. Heights at `:root` are unchanged.

## [0.13.0] — 2026-12-03

Fixes from the 2026-12-03 audit (docs/audits/2026-12-03-component-audit.md), the instrument contract
(docs/specs/0.13-instrument-contract.md), new surfaces, a canvas module and machine-readable discovery.
Includes the unreleased PRs #11-#16 (listed under "Earlier in this release" below). Renamed attributes keep
working through 0.13 and log one console warning per element class.

### Breaking
- A missing or non-finite `value` renders `—`, parks at `min` and has no band colour on every scalar instrument (stat, gauge, meter, range, compass, delta, odometer, dots, readout, trend); it rendered `0` or blank.
- matrix, plane and spacecraft no longer put `role="img"`, `aria-label` or `tabindex` on the host: focus goes to a `role="listbox"` in the shadow root with `aria-activedescendant` (as orbital). Host-level a11y queries must change.
- `<talos-status>` with no reporting channel sets `data-state="unknown"` and reads NO DATA (it read NOMINAL).
- `<talos-ticker>`: an unknown `level` reads idle (muted), was nominal. A missing level stays nominal.
- Astro `Tag` renders `.talos-flag` (the DESIGN.md tag chip, needs `talos.css` only); `variant="badge"` keeps the old `.talos-badge` look.
- The marketing navbar sits at `--talos-z-sticky` (100, was 50); the drawer at `--talos-z-modal`.
- Plain numbers are formatted with `Intl` in the page locale and group from five digits (`12,345`).

### Added
- **Instrument contract.** On every instrument with numeric text: `format` (`number|compact|percent|bytes|duration|currency`), `precision`, `currency`, `locale`. On every instrument: `state` (`live|loading|stale|offline|unknown`), `updated-at`, `stale-after` with host `data-state`, `aria-busy` while loading and an age caption in `part="age"`; `static` (motion off per element). `duration` on gauge, meter, range, compass, percentile, ticker; `invert` on orbital and range (range: the window becomes a keep-out zone); a `value` property on stat, gauge, meter, range, odometer, delta, dots, trend, led, readout; `label` on dots, spark and flow, with a hidden `part="caption"` on led, delta, dots, spark, flow, histogram, matrix, groundtrack, spacecraft (show with `::part(caption)`).
- `talos:band` event `{from, to, value}`, composed and bubbling, on a band change (not on first render).
- Severity words `ok|warn|crit` and `nominal|warning|critical|idle` accepted by every state-word input, including the numeric `band` of groundtrack, plane and spacecraft. CSS status modifiers accept `--nominal/--warning/--critical` on meter, progress, badge, alert, toast, log row, status item and avatar status.
- Types `BandEventDetail`, `DataState`, `NumberFormat`.
- **`<talos-popover>`**: anchored detail popover on the native Popover API and CSS anchor positioning with a JS fallback; placements `bottom-start|bottom-end|top-start|top-end|start|end`; click or hover trigger; `talos:open` / `talos:close`; parts `panel`, `arrow`. `--talos-z-popover` token.
- **`talos-chip.css`**: `.talos-chip` entity chip (kind, title, meta, dot, icon; tones; `--solid`, `--sm`; link/button and `aria-pressed` states) and `.talos-chip-list`.
- **`talos-window.css`**: `.talos-window` window chrome (title bar, status dots, actions, tabs, body; `--inset`, `--flush`) and `.talos-tree`. **`talos-terminal.css`**: `.talos-terminal` transcript surface (`cmd` with a non-copied prompt glyph, `out`, `ok`, `warn`, `err`, `dim`, `hl`; cursor; `--wrap`) and `--talos-terminal-*` tokens. Astro `Window.astro`, `Terminal.astro`.
- **`@j_shelfwood/talos-ui/canvas`**: `createCanvas` / `Canvas`, a pannable, zoomable node/edge/lane graph with a sticky time axis, minimap and legend on the `.talos-graph` chrome (optional peer `@xyflow/system` ^1); `ticks(range, pxPerMs, { tz, locale })` and `timeScale()`; canvas classes in `talos-graph.css`.
- **Discovery for agents and tools**: `custom-elements.json` (Custom Elements Manifest, `customElements` field), `talos-classes.json` (every class block and token) and `llms.txt`, all exported; a generated per-component reference in the README. `bun run generate` regenerates them; `bun run build` includes it.
- `<talos-toggle>` is form-associated (`name`, form value, reset/restore, disabled fieldset).
- `upgradeProps()`, `watchReducedMotion()`, `watchMedia()`, `mediaMatches()` in `bands.ts`; every property API applies values set before `define()`.
- `MAX_BINS` (512), `MAX_DOTS` (256), `MAX_SLOTS` (512) clamp histogram, dots and plane counts.
- `initAmbientCursor()` returns a dispose function.
- `.talos-stat--compact`, `.talos-flag--sm`, `.talos-scrim`, `--talos-pulse-period`.

### Changed
- The `wc/talos-panel` entry also registers `<talos-corner>` and `<talos-notch>`.
- odometer announces through `role="img"` + `aria-label`, no longer `aria-live` on every change.
- stat and status caption node is `part="caption label"`.
- ambient requests frames only while the crosshair catches up; it parks under reduced motion.
- Buttons use `--talos-control-h-*` and follow `[data-talos-density]`. Raw greys, durations and page z-index go through tokens. One `talos-pulse` keyframes, in `talos.css`.
- `.talos-focus-ring` lives in a new `utilities.talos` layer after `components.talos`, so it wins over component `outline: none`.
- Astro Props are typed with `HTMLAttributes` from `astro/types`; `GlassPanel as="button"` defaults `type="button"`.

### Deprecated
- orbital `core-label` → `label`; plane `plane-label` → `label`; spark `points` → `data`; panel `animation-duration` → `duration`; trend `points` → `cap`.

### Removed
- `--talos-z-base` (no reader).

### Fixed
- Panel cursor sheen renders (`@property --talos-mx/--talos-my/--talos-sheen` inherit).
- TOC glyph sizing rule was dropped by browsers (Astro-only `:global()` in plain CSS).
- Placeholder contrast ≥4.68:1 on every surface (was 3.1:1). House focus ring on TOC button and links, footer links, timeline events, `.anim-replay`.
- Reduced motion: glass-panel focus pulse off; marketing transitions apply only under `no-preference`.
- Forced colors: chamfered surfaces draw a system-colour border; focus is a `Highlight` outline. Global `[hidden]` reset.
- `.talos-window` is cut by the chamfer engine without `.talos-chamfer`.
- panel renders without waiting for corner/notch, binds its listener once and drops pending work on disconnect; sheen goes dark when removed; PanelShapeBuilder clamps radii and notches.
- odometer: one pending settle per strip, `transitioncancel` handled, `duration=0` skips the wrap path.
- ticker prepends and trims instead of `replaceChildren` inside `role=log`.
- percentile updates marks in place (the slide runs); overlapping labels alternate rows.
- readout shows the real value at 10 Hz instead of restarting the scramble; with no value it announces "no data".
- matrix: no negative canvas size at zero width; histogram, matrix and compass use `bandOf`; compass moves one persistent needle and observes `invert`.
- stat observes and clamps `duration`; trend ignores `push(NaN)` and hides the end dot with no data; spark observes `cap` and trims its seed.
- status scan colour follows the band variable.
- Byte and duration values that round up to a unit boundary move to the next unit.
- Astro `Button` type error under `astro check`.

### Earlier in this release (PRs #11-#16)

#### Added
- `<talos-orbital>` rewritten as a stateful, interactive instrument: keyed nodes with enter/exit and ring tweens, rate-proportional flow particles, critical halo, hover/focus tooltip (`part="tooltip"`), selection by click, Enter/Space or the `selected` attribute/property, `talos:select` / `talos:hover` events, roving focus as an ARIA listbox. The loop runs only while something moves and the element is visible.
- `talos-delta` `from` attribute (Δ = value − from); `good`, `precision`, `eps` re-render live; role=img label with direction and magnitude.
- `talos-toggle` `disabled` attribute and property.
- `talos-trend` `cap` for the window size.
- Tokens `--talos-scrollbar-thumb/-thumb-hover/-track/-size`, `--talos-scroll-fade`, `--talos-font-mono`, `--talos-code-*` syntax palette; `.talos-scroll--hidden` / `--fade`.
- Table: `.talos-table--sticky`, empty and loading rows, sortable header as a `<button>` with `aria-sort` glyphs. Log: `.talos-log--tail` with arrival flash. Code: `[data-copied]`.
- Forms: `--sm/--md/--lg` control sizes, live select validation states, checkbox indeterminate, filled range track.
- Feedback: tooltip `--bottom/--start/--end` placement with viewport-safe anchor positioning; toast `[data-leaving]` exit; progress `--ok/--warn/--crit`; empty state `__actions` and `--compact`.
- Nav: stepper `--error`, `--blocked`, `--vertical`; menu `data-open` transition; Navbar Menu button below 640px.
- Console: `console-cell__head/__meta`, `console-cell--live`, `console-status__stat--live`.
- Astro `Button`: `type`, `disabled`, `loading` props.

#### Changed
- All banded instruments share one band-token block (`BAND_TOKENS_CSS`, `bandColorVar()`); `talos-stat` no longer redefines `--_nominal` as the foreground colour.
- `talos-led` accepts `nominal|warning|critical`; an unknown state reads idle with one console warning (it rendered green).
- `talos-orbital` `size` sets the intrinsic width `min(100%, size)`.
- Contrast: `--talos-text-tertiary` 0.4 → 0.5, `--talos-edge-default` 0.2 → 0.36, `--talos-edge-strong` 0.4 → 0.55; focus ring 2px; `color-scheme: dark`.
- The console folds by its own width (container query) instead of a 720px viewport query.
- Motion durations derive from `--talos-dur-*`.

#### Deprecated
- `talos-trend` `points` (use `cap`); it still works and logs one warning.

#### Fixed
- Gauge, meter, compass, range and flow stop their animation loops once settled; gauge and meter show out-of-range values and set `data-range`; meter `compact` no longer forces 200px; flow's reduced-motion chevrons render.
- `talos-readout` aria-label no longer lags one value behind and carries unit and band.
- `talos-toggle` updates segments in place, so focus and the colour transition survive a change.
- Breadcrumb separators leave the link's accessible name; tabs, toolbar and pagination no longer overflow; the collapsed sidebar keeps accessible names.
- `.talos-dl--inline` styled when pairs are wrapped in a `<div>`; table hover after zebra.
- Tooltip no longer widens the page; toast region capped to the viewport.
- Graph chrome re-docks below 640px container width; timeline lane heads level.

## [0.12.1] — 2026-11-16

### Fixed
- `Navbar.astro`: the TOC comment inside `{hasToc && (...)}` is now a JSX comment above the conditional; Astro 7's compiler rejected the HTML comment there (`Unexpected token`). Rendered markup is unchanged.

First npm release carrying the 0.12.0 changes.

## [0.12.0] — 2026-11-16

### Added
- `.talos-graph__panel--start`: the graph panel docked on the left edge (a second panel beside the right one).
- `.talos-graph__panel-head`: the panel's fold button row (slug, HUD title, count flag), previously styled by each consumer.

Never published on its own; shipped to npm as 0.12.1.

## [0.11.0] — 2026-11-15

### Added
- **`talos-graph.css`** (Tier 1, in `all.css`, export `./talos-graph.css`): the chrome of a pannable, zoomable
  node-graph canvas. `.talos-graph` (void + dot grid kept in world space by `--talos-graph-zoom/-x/-y`),
  `__stage`, `__toolbar`, `__zoom` + `__readout`, `__minimap`, `__scrubber` + `__time`, `__panel`
  (`[data-collapsed]`). The minimap, scrubber and panel ride the chamfer engine (registry and visual kit).
- `package-surface.test.ts` checks the graph module's classes.

## [0.10.0] — 2026-11-15

### Added
- **`talos-timeline.css`** (Tier 1, in `all.css`, export `./talos-timeline.css`): a swimlane timeline.
  Lanes are chamfered head + track pairs (`.talos-timeline__head`, `.talos-timeline__lane`) with hour
  rules drawn in the lane background; bars encode what started a run by fill pattern (`--solid`,
  `--outline`, `--hatched`, `--dotted`, `--muted` for a no-op) and its result by an end mark
  (`--merged`, `--opened`, `--decision`, `--failed`, `--posted`, `--live`); events are diamonds;
  `.talos-timeline__edges` is the SVG edge layer; `.is-tracing` / `.is-lit` dim all but one chain;
  `.talos-timeline__tip` is the multi-line tooltip on `.talos-tooltip` chrome.
- **`.talos-drawer`**: a chamfered side panel fixed to the right edge, opened with `.is-open` or `[data-open]`.
- **Toggle flags**: `<button class="talos-flag" aria-pressed>` reads as on / off (a legend that filters).
- `src/package-surface.test.ts`: every CSS module is in `files` and `exports`, and `all.css` imports every
  core module.
- The chamfer engine registry and `test/visual/kit.html` cover the timeline head, lane and drawer.

## [0.9.0] — 2026-09-30

### Removed
- **The content-shaped Astro panels** `HeroPanel`, `MissionPanel`,
  `ProfileHeroPanel`, `ProjectPanel`, `QuotePanel`, `ServicePanel`,
  `TitlePanel`, `ToolkitPanel` and their `FeatureItem` row. They encoded one
  site's content model (mission statement, service features, profile lockup),
  were imported by a single consumer and were not documented. They now live in
  that consumer; compose equivalents from `GlassPanel`. `GlassPanel`, `Button`,
  `Tag`, `BackButton`, `BentoGrid`, `LinkCard`, `BrandMark`, `Navbar` and
  `Footer` are unchanged.

## [0.8.0] — 2026-09-30

### Removed
- **`.chamfer-tr` and `.chamfer-br`** — bare clip-path cuts with no hairline, used
  by nothing. Use `.talos-chamfer--flag` / `.talos-chamfer--btn`, which draw the
  edge too.

### Added
- `test/visual/chamfer.ts` (`bun run test:visual`, CI job `visual`) — a real-browser
  contract for the chamfer engine: every declared corner is cut by its exact px
  at any width, other corners stay square, a hairline runs the whole diagonal,
  plus select/input height, `.talos-hud` and tab-underline checks.

### Changed
- `dist/` is no longer tracked in git; `publish.yml` builds it before publishing.

## [0.7.1] — 2026-09-30

### Added
- **`.talos-hud`** (+ `--tight`) — the HUD label voice (display face, weight 300,
  uppercase, wide tracking) as one class; size and colour stay the caller's.
- `src/chamfer-engine.test.ts` — fails when a selector sets a corner variable
  without being listed in the chamfer engine registry.

### Changed
- `.glass-panel > .glass-panel-content` is one rule (was declared twice).

### Fixed
- `.talos-tab` on an `<a>` no longer shows the browser underline.

## [0.7.0] — 2026-09-30

### Added
- **Chamfer engine + `.talos-chamfer`.** One shared mechanism for every cut
  corner: `border` + `clip-path` + a 1px gradient diagonal per cut (see
  DESIGN.md). Modifiers `--md`, `--sm`, `--btn`, `--flag`; per-corner cuts via
  `--_tl/--_tr/--_br/--_bl`. Specificity 0, so consumer classes win.
- **`.talos-flag`** — HUD tag/status chip (top-right cut) with `--active`,
  `--muted`, `--warning`, `--danger`.
- **Button:** `--xs` size, `--solid` variant, selected state for
  `aria-pressed` / `aria-current`.
- **Tabs:** `.talos-tab` shows its active state for `aria-current` (link
  navigation) as well as `aria-selected`; `.talos-tab__count` for a trailing
  count.

### Changed
- **Buttons, inputs, textareas, selects, input groups, panels, alerts, toasts,
  stats, readouts, avatars and the navbar TOC now draw their cut with the
  engine.** `.talos-button` no longer needs an SVG child (`Button.astro` drops
  it; bare `<a class="talos-button">` is now chamfered too). The cut is an exact
  px at any width; before, the SVG-stretched button and input cut drifted off
  45° as the element widened.
- **`.talos-select` and `.talos-input-group` are chamfered** like the input, per
  the corner policy (selects were square).
- Form controls reset `letter-spacing`/`text-transform` so they no longer
  inherit a HUD label's tracking and clip their own text.
- `.glass-panel` and the rest of the panel rules now sit inside the
  `components.talos` layer (they were unlayered, contrary to the 0.6.0 note).
  `.glass-panel::before` is gone (the fill is the host's own background);
  hover/focus brighten `--_edge` instead of the host background.
- `.talos-tabs--segmented` rides the chamfer engine (flag cut) and marks the
  active segment for `aria-current` too.
- Validation states rebind `--_edge`/`--_fill` (inputs, textareas, selects).

### Fixed
- `./tailwind.css` was listed in `exports` but missing from the published
  `files`, so it could not be imported from 0.6.0. It now ships.

### Removed
- `.talos-button__shape` and the `--_ch` fill/outline pseudo-element pattern on
  alert, toast, stat, readout and avatar.

## [0.6.0] — 2026-07-28

### Added
- **Tailwind v4 adapter (`tailwind.css`).** Optional `@theme inline` block
  mapping the talos token surface into Tailwind utilities
  (`bg-talos-accent`, `text-talos-muted-foreground`, `font-talos-display`,
  `tracking-talos-hud`, …). Values reference the runtime `--talos-*` custom
  properties, so re-theming on `:root` re-themes the utilities. Plain-CSS
  consumers are unaffected (the file does nothing without Tailwind).

### Changed
- **All stylesheets now live in cascade layers** — tokens in `base.talos`,
  component rules in `components.talos`. In a Tailwind v4 consumer these nest
  under Tailwind's own `base`/`components` slots, so **utilities can now
  override talos component declarations** (`class="talos-pad p-0"` works;
  previously the unlayered talos rules beat every layered utility). Plain-CSS
  consumers see no visual change; their own unlayered overrides now also win
  without specificity games. `@font-face`/`@property` registrations stay
  top-level (spec requirement).

## [0.5.7] — 2026-07-12

### Added
- **`ProjectPanel` media slot.** Pass an `<img slot="media">` to render a
  full-bleed screenshot banner above the card header. The banner bleeds through
  the `talos-pad` inset (tracking its 768px step), inherits the GlassPanel
  chamfer clip, ships desaturated/dimmed with a bottom scrim, and reveals to
  full color with a subtle scale on hover — monochrome-first, per the HUD
  language. Honors `prefers-reduced-motion`.

## [0.5.6] — 2026-07-12

### Fixed
- **`BackButton` card variant was unpadded and never spread its content.** The
  card was the only GlassPanel consumer that didn't add a `talos-pad` inset, so
  the arrow and label sat flush against the chamfered edge. Its
  `justify-content: space-between` also targeted the panel element, but
  GlassPanel interposes `.glass-panel-content`, so the spread never reached the
  arrow/body and tall cards showed dead space at the bottom. The card now ships
  with `talos-pad` (requires `talos-layout.css`) and the vertical spread lives
  on the content wrapper (`flex: 1` + `justify-content: space-between`).

## [0.5.5] — 2026-06-18

### Fixed
- **`LinkCard` title→list spacing.** The parent flex `gap` collapsed against the
  title's line-box, so the item ladder butted directly against the title (0px)
  while items sat ~1.1rem apart from each other — inverted hierarchy. Gave the
  items list an explicit `margin-top: 1.25rem` and matched the internal gap to
  MissionPanel (`1.1rem`), so the title now separates from the group slightly
  more than items separate from each other.

## [0.5.4] — 2026-06-17

### Changed
- **`LinkCard` itemized lists now use the indexed-hairline ladder** (the same
  `01 │ …` treatment as `MissionPanel` axes) instead of plain round bullet dots,
  so itemized content reads consistently across tiles. Items get a tabular
  zero-padded index, a vertical hairline rule, the display font, and slightly
  more breathing room (gap `0.5rem` → `0.7rem`, text `0.9rem`).

## [0.5.3] — 2026-06-17

### Changed
- **Centered navbar: constant height + text↔icon crossfade.** The `centered`
  variant now keeps a CONSTANT pill height across the expanded and compact
  states — only the width animates (expanded fits the text labels; compact hugs
  the icons), so the bar no longer jumps vertically on scroll. The flank
  affordances crossfade between a text label (expanded) and an icon (compact):
  e.g. "Home" ↔ back arrow, "Table of Contents" ↔ list icon.
- **`tocLabel` prop** on `Navbar` (default `"On this page"`) sets the TOC
  toggle's label.

### Fixed
- The default brand-left compact rules were leaking onto the `centered` variant
  (both matched `.talos-navbar[data-compact]`), overriding its padding and
  causing an 8px height jump. Scoped them `:not(.talos-navbar--centered)` so the
  two variants' compact behaviours are fully isolated.

### Internal
- Deduplicated the navbar CSS accumulated across iterations: collapsed the
  redundant `.talos-toc-glyph` state rules (now presentation-only; the centered
  variant owns the show/hide), merged the four crossfade pieces into one shared
  transition, removed an orphaned label margin hack.

## [0.5.2] — 2026-06-17

### Changed
- **Navbar compact state is now a symmetric, centered icon cluster.** On scroll
  the pill collapses to `[back] · [brand] · [toc]` on a `1fr·auto·1fr` grid, so
  the brand mark sits dead-centre with the two icon affordances equidistant on
  either side (previously the brand was left-aligned with dead space to the
  right). The pill takes a fixed compact width (`--talos-navbar-compact-w`,
  default `12rem`) so the grid has room to balance. Collapse animates via
  max-width / opacity only (no `display:none` / `order` swaps, which had killed
  the grow/shrink transition).
- **TOC toggle icon via slot.** The "On this page" button now renders a
  `toc-icon` slot (consumer-supplied, no icon dep; falls back to a `≡` glyph),
  which persists when the label collapses on scroll. Lets consumers use their
  own icon set (e.g. a lucide list icon) for the compact TOC affordance.

## [0.5.1] — 2026-06-17

### Fixed
- **Navbar TOC dead space on scroll** — the compact (scrolled) pill kept the
  width of the collapsed "On this page" panel, leaving a large empty region
  beside the brand. The TOC dropdown now lives outside the pill's flex row, so
  the compact pill hugs brand + back + a `§` toggle glyph (which keeps the TOC
  reachable while scrolled instead of leaving a gap).
- **Navbar TOC dropdown rendering** — the "On this page" panel was clipped by the
  pill's notch `clip-path` (and laid its entries out horizontally inside the
  pill). It now renders as a proper chamfered dropdown card centered below the
  pill — a child of the unclipped `.talos-navbar`, revealed via CSS max-height
  (the wrapper script no longer hand-sizes the pill).
- **Navbar content separation** — added a `backdrop-filter: blur()` to the pill
  so article content scrolling beneath the floating navbar reads cleanly up to
  the pill edge instead of colliding with it.

## [0.5.0] — 2026-06-17

This release finishes the panel extraction: the panel suite now carries the
a11y/animation polish that had drifted into shelfwood.co's local copies, so a
consumer can adopt the package panels without regressing. Adds a prose layer and
two new generic panels.

### Added
- **`talos-prose.css` (opt-in)** — article/long-form typography tinted to the
  talos palette. Built for `@tailwindcss/typography`: maps `--tw-prose-invert-*`
  onto talos channels (use with `class="prose prose-invert"`), and exposes
  `--talos-prose-*` aliases for no-plugin consumers. The core still ships no
  prose by design; this is opt-in. New export `@j_shelfwood/talos-ui/talos-prose.css`.
- **`ProfileHeroPanel.astro`** — profile lockup (avatar slot + name/headline/
  location); avatar via `<slot name="image">`, location glyph via
  `<slot name="location-icon">`. Generalized from a site panel.
- **`QuotePanel.astro`** — centered pull-quote with optional `<slot name="icon">`
  and attribution. Generalized from a site panel.

### Changed
- **Panel polish ported (no API break for these):** `HeroPanel` gains a pulsing
  status dot (with reduced-motion fallback), a gradient hairline rule, headline
  `text-wrap: balance`, and aria-hidden on decorative chrome. `MissionPanel`
  gains the gradient rule, semantic `<header>`/`<h3>`/`<footer>`, refined index
  alignment, and aria-hidden chrome. `FeatureItem` and `ProjectPanel` gain
  optional `<slot name="icon">` / `<slot name="arrow">` (with the prior glyphs as
  fallbacks) for icon-slot convention parity.
- **`Footer` nav prop aligned with `Navbar`:** new canonical `links` prop with
  `{ label, href }` items — the same shape `Navbar` takes — so one nav array
  feeds both. `nav` and the `title` field still work as deprecated aliases.

### Breaking
- **`ToolkitPanel` prop schema:** `groups: { level, items, emphasis? }[]`
  (was `{ level, emphasis, items }` with required `emphasis`). `emphasis` is now
  optional and derived (first group → "high", rest → "low") when omitted.
  Restores an optional leading `<slot name="icon">`.
- **`GlassPanel` `brackets` default:** now defaults to `true` for interactive
  panels (`as="a"`/`"button"`) and `false` otherwise, instead of always `false`.
  Pass an explicit boolean to override. (Brackets still require `talos-motion.css`.)

## [0.4.1] — 2026-06-17

### Fixed
- **`Footer.astro` doc contract** — the JSDoc + `@example` still advertised
  per-link `icon-<key>` nav slots removed in the `links`-slot refactor; a
  consumer copying the example got a silently-dropped icon. Docs now describe
  the real contract (text-only `nav` prop, or the `links` slot for per-link
  icons; contact rows keep `icon-email`/`icon-phone`/`icon-location`/`icon-calendar`).
- **Navbar sheen clip** — `.talos-navbar-pill::after` (cursor sheen) inherited
  the original chamfer clip and could paint past the notched top edge on hover;
  re-clipped to the notch polygon.

### Documentation
- README now shows `Tag` / `BackButton` usage and names their per-component CSS
  dependencies (`talos-feedback.css` / `talos.css`), which were previously
  listed in the wrapper inventory without an example or import cue.

## [0.4.0] — 2026-06-17

### Added
- **Decorative motion layer (opt-in)** — new `talos-motion.css` carrying the
  staggered grid entrance (`.bento-stagger` / `.cascade-in` / `@keyframes
  cascade-in`) and the HUD viewfinder corner brackets (`.hud-bracket`). Both
  were removed from the core on Principle 3 ("motion is telemetry, not
  transition"); they return as a quarantined opt-in module, surfaced via the new
  `stagger` prop on `BentoGrid.astro` and the new `brackets` prop on
  `GlassPanel.astro`. Not imported by `all.css`.
- **New Astro wrappers** — `astro/Tag.astro` (over `.talos-badge`),
  `astro/BackButton.astro` (card + ghost variants), `astro/BentoGrid.astro`
  (over `.talos-grid`), and `astro/LinkCard.astro` — one configurable link tile
  consolidating the former MiniProfileCard / NavigationCard / PreviewCard
  shapes. Icons stay consumer-side via slots (no icon dependency).
- New exports: `@j_shelfwood/talos-ui/talos-motion.css` plus the four wrappers
  via the existing `./astro/*` glob.

- **Marketing chrome layer (opt-in)** — new `talos-marketing.css` plus
  `astro/Navbar.astro` and `astro/Footer.astro` wrappers. The `Navbar` is a
  fixed, auto-width HUD pill (top-edge notch, brand · separator · links) that
  collapses to the brand mark on scroll, with an optional in-pill "On this page"
  table of contents driven by passed-in markdown headings. The `Footer` is a
  data-driven three-column lockup (links · brand · contact) over a GlassPanel.
  Both are config-driven; all visual knobs are CSS custom properties on the
  layer (`--talos-navbar-notch-w`, `--talos-navbar-compact-w`, …), and the layer
  publishes `--talos-nav-h` so layouts can offset content below the fixed pill.
- New exports: `@j_shelfwood/talos-ui/talos-marketing.css`,
  `@j_shelfwood/talos-ui/astro/Navbar.astro`,
  `@j_shelfwood/talos-ui/astro/Footer.astro`.

### Changed
- **Scope note clarified** — README/PHILOSOPHY now record marketing navbar +
  footer as a deliberately *quarantined* opt-in module (never in the core or
  `all.css`), distinct from prose styling, which stays out of scope.

## [0.3.0] — 2026-06-15

### Added
- **Accessibility + render helpers** — new shared `a11y.ts`, `render.ts`, and
  `parse.ts` utilities centralize semantic-role labelling, safe DOM text/SVG
  construction, and toggle/number-list parsing for the web-component layer.
- **Expanded web-component tests** — added focused tests around accessibility
  helpers, render helpers, guarded registration, and toggle keyboard/ARIA
  behavior.

### Changed
- **Telemetry components now expose role-appropriate semantics** — read-only
  instruments no longer default to `role="img"` across the board. Scalar
  telemetry surfaces now use `role="meter"` or `role="status"` with matching
  value text, while picture-like instruments continue to use `role="img"`.
- **DOM rendering paths were hardened** — several instruments now build SVG/text
  nodes with shared helpers instead of stitching strings into `innerHTML`,
  reducing escaping risk while keeping behavior unchanged.
- **Package side-effect declarations are now explicit** — `package.json`
  enumerates the concrete per-component `dist/wc/*.js` entries that register
  custom elements, improving bundler clarity for tree-shaken consumers.
- **Consumer docs were corrected** — the Laravel/Blade example now points at the
  shipped `dist/wc/index.js` entry and the copy instructions clarify that the
  full `dist/wc/` directory should be vendored, not a non-existent `wc.js`.

### Fixed
- **`<talos-toggle>` ARIA semantics and keyboarding** — the control now behaves
  as a proper `radiogroup`, uses `aria-checked`, and supports arrow/Home/End
  navigation plus Enter/Space activation.
- **Telemetry a11y attribute mismatches** — components that announce live values
  now avoid invalid role/ARIA combinations by applying semantics through the new
  shared helpers.

## [0.2.0] — 2026-06-14

### Added
- **Monitoring & telemetry instruments** — five new signal natures the core set
  didn't cover:
  - `<talos-range>` — value within a live min/max tolerance band + setpoint
    marker (the two-sided sibling of `<talos-meter>`).
  - `<talos-compass>` — 360°-wrap bearing/heading dial; the needle tweens the
    shortest way (350°→10° goes +20°, not −340°).
  - `<talos-percentile>` — p50/p90/p99 box-plot; the p99 marker is banded
    (`warn`/`crit`). Attributes or `.stats = { p50, p90, p99, … }`.
  - `<talos-ticker>` — live event log, newest on top, severity-coloured;
    `.push({ msg, level })`. `role="log"` + `aria-live` (announces new events).
  - `<talos-odometer>` — rolling-digit running total where digit motion encodes
    throughput (distinct from `<talos-stat>`'s one-shot count-up).
- **Per-component imports** — `import "@j_shelfwood/talos-ui/wc/talos-gauge"`
  registers only that element, so bundlers can tree-shake the rest. Idempotent
  with the barrel. Generated per-component entries under `dist/wc/talos-*.js`.
- **Exported input types** — `GroundSat`, `Gateway`, `TrackSat`, `Parts`,
  `PartState`, `ToggleOption`, `PercentileStats`, `TickerEvent` are now exported
  from the `./wc` barrel for TS consumers of the imperative setters.
- **Keyboard + screen-reader support** — `<talos-orbital>`, `<talos-spark>`,
  `<talos-dots>` gained `role="img"` + live `aria-label`; the interactive picks
  (`<talos-matrix>`, `<talos-plane>`, `<talos-spacecraft>`) are now focusable and
  arrow-key/Enter operable. Their `talos:*` events are now `composed` (cross
  shadow boundaries).
- **Orbital / fleet drill-down instruments** — five web components forming a
  fleet→spacecraft magnification chain, each the honest form for its scale:
  - `<talos-matrix>` — N×M banded-colour cell grid (the whole shell at a glance;
    `.cells = [...]`, `.highlight`).
  - `<talos-histogram>` — distribution *shape* of one value across many units
    (`.values = [...]`).
  - `<talos-groundtrack>` — equirectangular sub-satellite tracks + ground
    stations (`.sats`, `.gateways`).
  - `<talos-plane>` — one orbital plane as its N-satellite train along the shared
    track (`.sats = [...]`).
  - `<talos-spacecraft>` — a single satellite as its anatomy, each part an
    instrument (`.parts = {...}`).
- `<talos-status>` — system-mood rollup: many channels aggregated to one state
  (`.channels = [...]`).
- **`BrandMark.astro`** wrapper + `src/brand/talos-mark.svg` — the Talos mark as
  an inline-SVG component (fill inherits `currentColor`) plus the raw asset,
  both exported (`./astro/*`, `./brand/*`).

### Changed
- **Shared instrument primitives extracted to `bands.ts`** — `num()` (was
  copy-pasted into 17 components) and `prefersReducedMotion()` (9 copies) are now
  single functions; the band-token CSS fork (`--_ok/--_warn/--_crit` vs
  `--_nominal/--_warning/--_critical`) was unified to the `Band`-aligned
  `--_nominal/--_warning/--_critical` everywhere. New `bandColorVar()` +
  `BAND_TOKENS_CSS` helpers. No behaviour change; bundle shrank.
- **Series-seed attribute unified** — `<talos-spark>` now seeds from `data=`
  (matching `<talos-trend>`); `points=` still works as a deprecated alias. (It
  previously collided with `<talos-trend>`'s `points=` window-size meaning.)

### Fixed
- **`<talos-panel>` content clipped by notches.** Content padding now reserves
  the notch depth so children no longer collide with a notched edge.
- **`<talos-gauge>` / `<talos-meter>` `invert` reactivity** + stepper label
  collision in `talos-nav.css`.
- **`<talos-led>` was a 0×0 inline span** — the status dot didn't render until
  `display:block` was added.
- **`@property --talos-value` must `inherit`** — without it meters and progress
  rendered empty. Both declarations (data + feedback) are now `inherits: true`.
- **Build was broken** — the `talos-planering`→`talos-plane` rename left
  `src/wc/index.ts` registering an undefined `TalosPlanering` (TS2552, runtime
  `ReferenceError` on import), and `<talos-spacecraft>` was imported/exported but
  never registered. Both registrations corrected; a dead `H` constant in
  `talos-plane.ts` (TS6133) removed; `dist/` rebuilt.
- **`<talos-trend>`** now accepts a declarative `data=` series (spark parity).
- **`<talos-gauge>` readout/needle overlap.** The readout was placed at a fixed
  `bottom:18%` and the needle reached in to a fixed `r*0.52`, so at low values
  the marker and the arc shoulder crossed the number. The needle's inner radius
  is now clamped outside a keep-out circle computed from the rendered readout
  box (size/sweep-aware), and the hub anchors at the needle's inner end — so the
  number stays clear at every value, sweep, and size.

## [0.1.0] — 2026-06-07

First published release. The CSS layer, web-component instruments (incl. the
Tier-1 micro-instruments below), Astro wrappers, and the ambient export are all
shipped and built.

### Added
- **Tier-1 micro-instruments** — four web components, the honest forms the
  literature (Cleveland-McGill effectiveness, Mackinlay expressiveness) favours
  over gauges/bars for their respective signal natures:
  - `<talos-spark>` — inline sparkline (rate/shape; `.push()` stream API).
  - `<talos-dots>` — dot-matrix (discrete countable quantity; no fake ceiling).
  - `<talos-delta>` — direction + magnitude of change (`good="up|down"`).
  - `<talos-stat>` — labelled stat cell with count-up animation; the wall atom.
  All band-aware (share `bandOf`, honour `invert`) and reduced-motion honest.
- `talos-meter` **`compact`** variant — a bare inline micro-bar (real-ceiling
  replacement for hand-rolled mini progress bars).
- **Band model `invert`** (low = bad) on `bandOf` — fixes "low is dangerous"
  signals (frame rate, coolant, battery, signal) without reframing hacks;
  `talos-gauge` / `talos-meter` observe it. Backward-compatible.
- **`@j_shelfwood/talos-ui/ambient`** — opt-in cursor-tracking module
  (`initAmbientCursor()`) that drives the `.ambient-overlay` grid. Smooth-lerped,
  idempotent across view-transition swaps, and capability-honest (parked at
  centre under `prefers-reduced-motion` / touch).
- **`talos-layout.css`** — dedicated layout-utility stylesheet: `.talos-grid`
  (+ `.col-span-*`), `.talos-grid-auto`, `.talos-pad`/`-lg`, `.talos-stack`,
  `.talos-row`, `.talos-muted`, `.talos-eyebrow`, `.talos-dot`. Exported as
  `@j_shelfwood/talos-ui/talos-layout.css` and included in `all.css`.
- `.anim-replay` and `.noise-overlay-subtle` utilities (in `talos-layout.css`),
  tokenized so they retheme with the palette.
- Tokens: `--talos-glass-bg`, `--talos-glass-border` (translucent glass surface).
- Public prose tokens: `--talos-prose-{body,heading,muted,link,border,code-bg}`
  — prose can now be rethemed from `:root` independently of the global palette.
- `astro` declared as an **optional** `peerDependency` (`>=5`); only the
  `./astro/*` wrappers require it, the CSS and web-component layers do not.
- First unit tests: `bands.ts` threshold logic (`bun test`).

### Changed
- **`.activity-edge`** re-techniqued: the rate-bound border is now a thin
  traveling segment masked to the panel's perimeter (was a soft conic wedge
  bleeding from one corner). The sweep period is floored at `1.2s` so it can
  never strobe regardless of the `--talos-rate` a caller passes
  (photosensitivity-safe by construction).
- Layout utilities moved out of `talos.css` into `talos-layout.css`
  (`talos.css` is now components-only). `all.css` imports both, so the barrel
  import is unaffected; direct `talos.css`-only consumers should also import
  `talos-layout.css` for grid/spacing/eyebrow/dot.
- `GlassPanel.astro` wrapper now registers `astro:after-swap → repaintPanels()`
  to fix a stale Chromium clip-path paint cache after view-transition navigation.

### Notes
- **Layout is out of scope.** The pack provides HUD *chrome* and *instruments*;
  it ships only minimal layout utilities (above). Bring your own layout system
  (Tailwind, grid framework, or hand-rolled) for page structure.
