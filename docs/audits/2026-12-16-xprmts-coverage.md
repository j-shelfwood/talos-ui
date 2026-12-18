# talos-ui vs ui.xprmts.com: component coverage, 2026-12-16

Source: https://ui.xprmts.com/all, scraped 2026-12-16, 195 components (one page each; the
one-line purpose below is the page's own meta description). Talos side: main e81865e (v0.17.3),
read from `llms.txt`, `src/wc/`, `src/*.css`, `src/astro/`.

Covering a component means shipping its *function* in talos's own language (dark HUD, chamfer,
bands, the 0.13 instrument contract), not copying xprmts markup or look.

Legend: `[x]` covered, `[~]` partial (the gap is named), `[ ]` missing, `[-]` out of scope.

## Scope (Joris, 2026-12-16)

- Sounds: one opt-in WebAudio synth kit (`@j_shelfwood/talos-ui/sound`), off by default, one global on/off; covers the 19 cues and sound-kit. No audio assets.
- Marketing sections (CTA, pricing, testimonials, logo row, feature grid, article grid, contact, sign-in, 404, release notes, page heading): opt-in `talos-marketing.css` + Astro wrappers, outside `all.css`.
- Studies: arc picker, world clock, seat map, wheel picker, delivery tracker, crop selector only. Card stack, film strip, color-wash editor, print dots, turning page and tear-off ticket are `[-]`: decoration with no ops use.

## Totals

| group | rows | covered | partial | missing | out of scope |
|---|---|---|---|---|---|
| Core UI | 123 | 123 | 0 | 0 | 0 |
| Sounds | 19 | 19 | 0 | 0 | 0 |
| Media and lists | 5 | 5 | 0 | 0 | 0 |
| Charts | 36 | 36 | 0 | 0 | 0 |
| Studies | 12 | 6 | 0 | 0 | 6 |
| **all** | **195** | **189** | **0** | **0** | **6** |

## Core UI

| | xprmts | purpose | talos today / gap |
|---|---|---|---|
| [x] | picture-frame | Keep a picture's shape before it loads | `<talos-picture>` (ratio frame before load, hatched placeholder, fade in on load, alt fallback on error) |
| [x] | icon-set | One consistent set of icons | `@j_shelfwood/talos-ui/icons` (`iconSvg`, `iconSprite`, 40 glyphs) + `<talos-icon>` |
| [x] | film-grain | Film grain texture | `.noise-overlay-subtle` |
| [x] | call-to-action | Prompt one clear next step | `.talos-cta` (talos-marketing.css), `CallToAction.astro` |
| [x] | avatar | Show who someone is | `.talos-avatar`, `.talos-avatar-group` |
| [x] | date-picker | Pick a date | `<talos-date-picker>`, `<talos-calendar>` |
| [x] | date-range-picker | Pick a start and end date, drag either end | `<talos-calendar range>` |
| [x] | cursor-caption | Label what a press will do | `<talos-cursor-caption>` (`[data-caption]` or `caption` beside the pointer, also at :focus-visible) |
| [x] | accordion | Open one section at a time | `.talos-accordion` (native details, `name` group) |
| [x] | alert | Show an important notice | `.talos-alert` |
| [x] | ambient-light | Light a page from its picture | `glowFromImage(img)` (`/ambient`) + `.ambient-glow` |
| [x] | article-grid | Browse the latest articles | `.talos-articles`, `.talos-article-card` (talos-marketing.css), `ArticleGrid.astro` |
| [x] | audio-player | Play a sound or song | `<talos-audio>` (controls over a native `<audio>`: play/pause, scrubber, time, mute, volume, keys) |
| [x] | back-to-top | Jump back to the page top | `<talos-back-to-top>` |
| [x] | badge | Label something with a tag | `.talos-badge`, `Tag.astro` |
| [x] | before-and-after | Compare two pictures with a slider | `<talos-before-after>` (draggable divider, APG slider keys, form-associated position) |
| [x] | breadcrumb | See where I am | `.talos-breadcrumbs` |
| [x] | button | Press to do something | `.talos-button`, `Button.astro` |
| [x] | button-group | Related buttons together | `.talos-button-group` (joined, shared hairline, last keeps the cut) |
| [x] | card | Group content in a box | `.glass-panel`, `<talos-panel>` |
| [x] | carousel | Browse items sideways | `<talos-carousel>` (scroll-snap track, prev/next, position, APG carousel; autoplay only on request, pausable) |
| [x] | changing-label | Button's changing state | `<talos-action>` (idle/busy/done/failed label, live region) |
| [x] | checkbox | Tick options | `.talos-checkbox`, `.talos-check-row` |
| [x] | code-block | Show code to read or copy | `.talos-code` (copy button is styling only, see copy-button) |
| [x] | color-picker | Choose an exact color | `<talos-color-picker>` |
| [x] | command-menu | Run any command by typing | `<talos-command>` |
| [x] | contact-form-section | Write to the people behind a site | `.talos-contact` (talos-marketing.css), `ContactSection.astro` |
| [x] | copy-button | Copy text with one press | `<talos-copy>` (wires `.talos-code__copy`: clipboard write, "Copied" + `[data-copied]`, announced) |
| [x] | count-badge | Show an unread count | `<talos-count corner>` (99+ cap via `max`, full count spoken, hidden at 0) |
| [x] | delete-button | Delete with a way to undo | `<talos-delete>` (undo window counting down, pauses when the pointer returns or on keyboard focus, `talos:commit`) |
| [x] | dialog | Decide in a pop-up | `.talos-dialog` (native dialog) |
| [x] | divider | Split sections with a line | `.talos-rule` |
| [x] | download-button | Download and see progress | `<talos-download>` (fetch with byte progress fill + percent label, then save) |
| [x] | drawer | Panel from the edge | `.talos-drawer` + `.talos-scrim` (in talos-timeline.css) |
| [x] | edit-in-place | Rename without a form | `<talos-edit-in-place>` |
| [x] | empty-state | Page with nothing yet | `.talos-empty` |
| [x] | error-signal | Show an entry is wrong | `.talos-field--error`, `.talos-field__error` |
| [x] | expanding-picker | Open each option, then choose | `<talos-expanding-picker>` |
| [x] | feature-grid | List what a product does | `.talos-features`, `.talos-feature` (talos-marketing.css), `FeatureGrid.astro` |
| [x] | file-upload | Upload a file or picture | `<talos-file-upload>` |
| [x] | filter-toolbar | Narrow a list with filters | `<talos-filter-toolbar>` on `.talos-toolbar` + `.talos-chip` (counts, summary, clear-all, form value) |
| [x] | following-highlight | Slide a highlight between items | `<talos-highlight>` (box follows hover and focus, rests on the selected item) |
| [x] | form-field | Field with its error | `.talos-field` |
| [x] | hold-to-burn | Confirm by holding | `<talos-hold>` (pointer or Space/Enter hold, danger fill, `talos:confirm`; click alone only announces the hint) |
| [x] | input-group | Input paired with an action | `.talos-input-group`, `.talos-input-addon` |
| [x] | key-cap | Show a key to press | `.talos-kbd` |
| [x] | line-chart | Value over time | `<talos-chart>` (multi-series, axes, ticks); `<talos-trend>` the sparkline |
| [x] | list-row | One item in a list | `.talos-list-row` in `talos-list.css` (media, title, meta, trail, actions; `<li>`, `<a>`, `<button>`) |
| [x] | live-readout | One live number | `<talos-readout>`, `<talos-stat>` |
| [x] | load-more | Keep loading more items | `<talos-load-more>` (busy label, focus on the first new item, `auto` IntersectionObserver mode) |
| [x] | loading-placeholder | Hold space while loading | `.talos-skeleton` |
| [x] | logo-row | Companies that trust a product | `.talos-logos` (`--marquee`, reduced motion wraps; talos-marketing.css), `LogoRow.astro` |
| [x] | menu | Choose an action | `<talos-menu-button>`, `.talos-menu` |
| [x] | money-input | Enter an amount of money | `<talos-money-input>` |
| [x] | motion-switch | Stop all movement on the page | `data-talos-motion="off"`: `setMotion` (`/motion`), `<talos-motion-switch>`, `--talos-still` |
| [x] | navigation-menu | Go to a section of the site | `Navbar.astro`, `.talos-navbar` |
| [x] | number-field | Enter or nudge a number | `<talos-number-field>` |
| [x] | number-pad | Quantity keypad | `<talos-number-pad>` |
| [x] | one-time-code | Enter a code sent to me | `<talos-one-time-code>` |
| [x] | page-heading | Title a page | `.talos-page-heading` (talos-marketing.css), `PageHeading.astro` |
| [x] | page-not-found | Page is missing | `.talos-empty.talos-notfound` (talos-marketing.css), `NotFound.astro` |
| [x] | pagination | Pages of results | `.talos-pagination` |
| [x] | password-field | Type a password safely | `<talos-password-field>` |
| [x] | phone-number | Enter a phone number | `<talos-phone-number>` |
| [x] | picture-viewer | View a picture large | `<talos-picture-viewer>` (native modal dialog, zoom and pan, prev/next, Esc) |
| [x] | popover | Detail next to a control | `<talos-popover>` |
| [x] | preview-card | Peek at a person or link | `.talos-preview-card` in `<talos-popover>` (talos-marketing.css), `PreviewCard.astro` |
| [x] | pricing-card | Compare plans and prices | `.talos-pricing`, `.talos-plan` (`--featured`; talos-marketing.css), `PricingPlans.astro` |
| [x] | private-balance | Hide figures until held | `<talos-private>` + `.talos-private__value` (CSS mask, hold or toggle reveal) |
| [x] | progress | How far a task has got | `.talos-progress`, `<talos-meter>` |
| [x] | questions-and-answers | Common questions | `.talos-accordion` |
| [x] | radio-group | Pick exactly one | `.talos-radio` |
| [x] | range-slider | Pick a low and high value | `<talos-range-slider>` |
| [x] | rating | Give a star rating | `<talos-rating>` |
| [x] | refresh-button | Reload and see what changed | `<talos-action>` + `.talos-action__icon` (spins while busy, `done-label="Updated"`) |
| [x] | release-notes | What changed per release | `.talos-releases`, `.talos-release` (talos-marketing.css), `ReleaseNotes.astro` |
| [x] | reorderable-list | Change the order of items | `<talos-reorder-list>` (keyboard and drag, announced, `talos:change`, form value) |
| [x] | right-click-menu | Actions for what I pressed | `<talos-context-menu>` (contextmenu at the pointer, Shift+F10 / ContextMenu key; `.talos-menu` keys from `<talos-menu-button>`) |
| [x] | rolling-number | Watch a number change | `<talos-odometer>` |
| [x] | scroll-area | Scroll a box | `.talos-scroll` |
| [x] | scroll-reveal | Content appears as it scrolls | `.talos-reveal` (talos-motion.css, scroll-driven) |
| [x] | search-field | Search by typing | `.talos-search` |
| [x] | searchable-select | Find and pick from a long list | `<talos-combobox searchable>` |
| [x] | section-title | Introduce a section as it scrolls in | `.talos-section-title` (talos-layout.css; scroll-in in talos-motion.css) |
| [x] | segmented-switch | Two or three views | `<talos-toggle>`, `.talos-tabs--segmented` |
| [x] | select | Choose one from a list | `.talos-select`, `<talos-combobox>` |
| [x] | show-and-hide | Show or hide extra content | native details + `.talos-accordion` |
| [x] | sidebar | Move around an app | `.talos-sidebar`, `.talos-nav-item` |
| [x] | sign-in-form | Log in | `.talos-signin` + `<talos-password-field>` (talos-marketing.css), `SignInForm.astro` |
| [x] | signature-pad | Sign by hand | `<talos-signature-pad>` |
| [x] | footer | Links at the page end | `Footer.astro`, `.talos-footer` |
| [x] | header-and-phone-menu | Site nav on a phone | `.talos-navbar-menu` |
| [x] | slider | Pick a value by dragging | `.talos-range` |
| [x] | sliding-cover | Uncover content behind a cover | `<talos-cover>` |
| [x] | sound-kit | Turn all interface sounds on/off | `<talos-sound-toggle>`, `sound.enabled` / `sound.volume` from `@j_shelfwood/talos-ui/sound` (off by default, persisted) |
| [x] | speed-guard | Scale back effects on slow devices | `initSpeedGuard()` (`/speed`) → `data-talos-speed="low"` |
| [x] | split-button | Main action or alternatives | `.talos-split-button` + `<talos-menu-button>` (`.talos-split-button__toggle` trigger) |
| [x] | stat-card | Number and how it changed | `<talos-stat>`, `<talos-delta>`, `.talos-stat` |
| [x] | status-light | Is something working | `<talos-led>` |
| [x] | steady-phone-height | Stop a page jumping on phones | `dvh` in console, dialog, marketing |
| [x] | steps | Which step I am on | `.talos-steps` |
| [x] | switch | Setting on or off | `.talos-switch` |
| [x] | table | Rows and columns | `.talos-table` |
| [x] | table-of-contents | Jump to a section | `.talos-toc` |
| [x] | tabs | Switch panels | `.talos-tabs` (CSS; consumer wires roles) |
| [x] | tag-input | Add several short tags | `<talos-tag-input>` |
| [x] | task-list | Tick off things to do | `.talos-task-list` in `talos-list.css` (native checkboxes, done state, remaining count by CSS counters) |
| [x] | testimonials | What customers say | `.talos-testimonials`, `.talos-testimonial` (`--single`; talos-marketing.css), `Testimonials.astro` |
| [x] | text-area | Several lines | `.talos-textarea` |
| [x] | text-input | A short line | `.talos-input` |
| [x] | text-link | Link in text | `.talos-link` (talos-nav.css) |
| [x] | text-reveal | Text as it appears | `<talos-text-reveal>` |
| [x] | theme-toggle | Light and dark | `setScheme` / `SCHEME_BOOT` (`/scheme`) + `<talos-theme-toggle>` |
| [x] | time-picker | Pick a time of day | `<talos-time-picker>` |
| [x] | toast | Something just happened | `toast()` from `@j_shelfwood/talos-ui/toast` (queue, `max` on screen, auto-dismiss held on hover/focus, close + Esc, polite region, critical as alert) |
| [x] | toggle-button | Setting on or off | `aria-pressed` on `.talos-button` |
| [x] | toggle-group | Toggle several options | `<talos-toggle multiple>` |
| [x] | tooltip | Hint on hover | `.talos-tooltip`, `.talos-has-tooltip` |
| [x] | touch-gestures | Control the page by touch | `gestures(el)` (`/gestures`): `talos:swipe`, `talos:pinch`, `talos:longpress` |
| [x] | type-styles | Text styles for the site | type-scale tokens, `.prose` |
| [x] | viewfinder-frame | Frame what has attention | `.hud-bracket` |
| [x] | waiting-indicator | Work is running | `.talos-spinner`, `--indeterminate` progress |
| [x] | daylight-demo | Light a page by hour of day | `initDaylight()` (`/ambient`) |

## Sounds (19, all covered by `@j_shelfwood/talos-ui/sound`)

| | xprmts | purpose | talos |
|---|---|---|---|
| [x] | click-sound | Click on press | `@j_shelfwood/talos-ui/sound` `sound.play("click")` |
| [x] | notification-sound | Bell for something new | `@j_shelfwood/talos-ui/sound` `sound.play("notification")` |
| [x] | success-sound | A task worked | `@j_shelfwood/talos-ui/sound` `sound.play("success")` |
| [x] | reward-sound | Small reward | `@j_shelfwood/talos-ui/sound` `sound.play("reward")` |
| [x] | drag-and-drop-sound | Lift and set down | `@j_shelfwood/talos-ui/sound` `sound.play("lift")` / `"drop"`, `data-talos-sound="drag"` |
| [x] | error-sound | Something failed | `@j_shelfwood/talos-ui/sound` `sound.play("error")` |
| [x] | toggle-sound | Switch flip | `@j_shelfwood/talos-ui/sound` `sound.play("toggle-on")` / `"toggle-off"`, `data-talos-sound="toggle"` |
| [x] | page-change-sound | Page change | `@j_shelfwood/talos-ui/sound` `sound.play("page")` |
| [x] | send-sound | Message leaves | `@j_shelfwood/talos-ui/sound` `sound.play("send")` |
| [x] | select-sound | Each option as I move | `@j_shelfwood/talos-ui/sound` `sound.play("select", { index })`, pitch climbs per option |
| [x] | typing-sound | Keys as I type | `@j_shelfwood/talos-ui/sound` `sound.play("type")`, varied per key; `data-talos-sound="type"` |
| [x] | warning-sound | A caution | `@j_shelfwood/talos-ui/sound` `sound.play("warning")` |
| [x] | delete-sound | Something removed | `@j_shelfwood/talos-ui/sound` `sound.play("delete")` |
| [x] | camera-sound | Photo taken | `@j_shelfwood/talos-ui/sound` `sound.play("camera")` |
| [x] | paper-sounds | Paper slide and settle | `@j_shelfwood/talos-ui/sound` `sound.play("paper-slide")` / `"paper-settle"` |
| [x] | hold-sound | A hold builds and finishes | `@j_shelfwood/talos-ui/sound` `sound.hold()` → `progress(p)`, `finish()`, `cancel()` |
| [x] | open-sound | Something opens | `@j_shelfwood/talos-ui/sound` `sound.play("open")` |
| [x] | close-sound | Something closes | `@j_shelfwood/talos-ui/sound` `sound.play("close")` |
| [x] | tick-and-loading-sound | Each step of a wait | `@j_shelfwood/talos-ui/sound` `sound.play("tick", { index })`, `sound.loading()` → stop |

## Media and lists

| | xprmts | purpose | gap |
|---|---|---|---|
| [x] | color-palette | Colors in a picture | `<talos-palette>` (canvas sampling, median cut, swatches with hex and share, copy) |
| [x] | preview-rail | Jump along a rail with previews | `<talos-preview-rail>` (ticks or thumbnails, preview on hover/focus, jumps and follows `<talos-carousel>`) |
| [x] | image-gallery | Browse a set of pictures | `<talos-gallery>` (thumbnail grid, arrow keys, opens `<talos-picture-viewer>`) |
| [x] | pin-button | Pin an item to keep it | `<talos-pin>` (`aria-pressed`, `talos:change`, form value) |
| [x] | bulk-actions-bar | Act on many selected rows | `<talos-bulk-actions>` (count, actions, clear selection, select-all, announced) |

## Charts

| | xprmts | purpose | talos today / gap |
|---|---|---|---|
| [x] | bar-chart | Compare amounts with bars | `<talos-bars>` (`orientation` horizontal / vertical) |
| [x] | goal-rings | Progress against a goal | `<talos-rings>` with a `goal` per item |
| [x] | bulb-chart | Value from lit bulbs | `<talos-dots>` |
| [x] | dot-swarm | Every item as a dot | `<talos-swarm>` (beeswarm, groups by mark, median) |
| [x] | ridge-chart | Distributions across groups | `<talos-ridge>` (density ridges, chart-stats.ts `density`) |
| [x] | ring-chart-by-level | Hierarchy as rings (sunburst) | `<talos-sunburst>` (keyboard drill) |
| [x] | usage-forecast | When I will hit a limit | `<talos-chart limit forecast>` (projection, crossing x) |
| [x] | gauge | One value on a dial | `<talos-gauge>` |
| [x] | ribbon-chart | Ranking and total together | `<talos-ribbon>` |
| [x] | folded-line-chart | Many trends in little space (horizon) | `<talos-horizon>` (folds per `bands`, negatives hatched) |
| [x] | step-by-step-total | How steps reach a total (waterfall) | `<talos-waterfall>` |
| [x] | tiny-trend-line | Trend in a cell | `<talos-spark>` |
| [x] | number-that-opens-into-a-chart | Number opens into its trend | `<talos-stat-chart>` |
| [x] | replay-a-line-chart | Replay a trend as it happened | `<talos-chart replay>`, `replay()` |
| [x] | ranking-over-time | Ranks change over time (bump) | `<talos-slope rank>` (bump chart) |
| [x] | stream-chart | Layers drifting over time | `<talos-chart stacked="stream">` |
| [x] | area-chart | Volume under a trend line | `<talos-chart kind="area" stacked>` |
| [x] | bars-and-lines-together | Bars and a line | `<talos-chart>` bar + line series, `axis: "right"` |
| [x] | chart-reading-line | Exact values on hover | `<talos-chart>` / `<talos-multiples>` reading line (pointer + keyboard) |
| [x] | chart-point-marks | Lines apart without color | chart-marks.ts `MARK_SHAPES` + `DASHES` in `<talos-chart>` |
| [x] | chart-legend | Which color is which series | `<talos-chart>` legend toggles (chart-frame.ts `renderLegend`) |
| [x] | chart-range-selector | Zoom a chart to a range | `<talos-chart brush>`, `zoomTo()` |
| [x] | chart-patterns | Fill areas without color | chart-marks.ts `CHART_PATTERNS` / `patternDefs` (area and bar fills) |
| [x] | shares-over-time | Shares shift over time | `<talos-chart stacked="expand">` (100 % stacked area) |
| [x] | pie-and-donut-chart | Shares of a whole | `<talos-share shape="donut\|pie">` |
| [x] | tree-map | Parts by area | `<talos-treemap>` |
| [x] | hundred-square-chart | A share as tiles (waffle) | `<talos-share shape="waffle">` |
| [x] | single-split-bar | One total split into parts | `<talos-share shape="bar">` |
| [x] | radial-chart | Values as rings | `<talos-rings>` |
| [x] | grid-of-small-charts | Many charts at once | `<talos-multiples>` (shared scale) |
| [x] | heat-map | Hot and cold cells | `<talos-matrix>` |
| [x] | scatter-chart | Two measures relate | `<talos-scatter>` (size, series marks, fit, nearest-item reading) |
| [x] | compare-two-periods | This period vs last | `<talos-chart>` ghost series + period delta |
| [x] | before-and-after-lines | Names across two dates (slope) | `<talos-slope>` (two columns, ▲/▼ move) |
| [x] | rank-changes | Rank positions over time | `<talos-slope rank>` (▲ n / ▼ n place changes per column) |
| [x] | ranked-list-with-bars | Ranking with bars | `<talos-bars ranked>` |

## Studies

| | xprmts | purpose | talos today / gap |
|---|---|---|---|
| [x] | crop-selector | Crop a picture | `<talos-crop>` (eight handles, aspect lock, keyboard nudge and resize, rect in source pixels) |
| [-] | card-stack | Flip through a pile of cards | |
| [x] | arc-picker | Turn a dial to set a level | `<talos-arc-picker>` |
| [x] | world-clock | Local times across cities | `<talos-world-clock>` (Intl zones on one scale, shared cursor, 15 min / 1 h moves) |
| [-] | film-strip-with-color-barcode | Scrub a film strip | |
| [x] | seat-map | Choose seats | `<talos-seat-map>` (APG grid, taken/selected, aisles, pairs, max, form value) |
| [x] | wheel-picker | Roll through values | `<talos-wheel-picker>` |
| [x] | delivery-tracker | A parcel's journey | `<talos-journey>` (stages with timestamps, current position and leg progress, banded holds) |
| [-] | color-wash-editor | Blended color background | |
| [-] | print-dots | A shape in dots | |
| [-] | turning-page | Turn pages like a book | |
| [-] | tear-off-ticket | Tear a ticket to use it | |
