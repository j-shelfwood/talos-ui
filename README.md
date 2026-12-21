<p align="left">
  <img src="./src/brand/talos-mark.svg" alt="Talos UI" width="56" height="56" />
</p>

# @j_shelfwood/talos-ui

Dark-monochrome **HUD design system**. Chamfered hairline panels, Oxanium
uppercase type, a cursor-tracked ambient grid, and composable
notched-panel web components.

The brand mark — an inverted triangle with a notch cut from its lower-right
edge — ships as a static asset (`@j_shelfwood/talos-ui/brand/talos-mark.svg`)
and as an Astro lockup component (`@j_shelfwood/talos-ui/astro/BrandMark.astro`,
mark + Oxanium wordmark, `compact` prop for mark-only).

Framework-agnostic by design — three layers, take what you need:

| Layer | What | Needs |
|---|---|---|
| **CSS** | `talos.css` + `tokens.css` + fonts | nothing (just a `<link>`) |
| **Web components** | panel chrome, data-binding instruments, charts, form controls and overlays (every element is in the component reference below) | a `<script type="module">` |
| **Astro wrappers** | 24 components in `src/astro/` (GlassPanel, Button, Navbar, Window, Terminal, the marketing sections, …) | Astro |

No Tailwind, no build step required for the CSS layer. Works in Astro,
Laravel/Blade, or plain HTML.

> **Tailwind v4 interop.** The CSS ships in cascade layers (`base.talos`,
> `components.talos`, `utilities.talos`) that nest under Tailwind's
> `base`/`components`/`utilities` slots, so
> Tailwind utilities override talos component rules per instance
> (`class="talos-pad p-0"` works). Import `@j_shelfwood/talos-ui/tailwind.css`
> after `tailwindcss` to additionally get utilities for every token family:
> colours, status and band colours (`text-talos-danger`, `bg-talos-nominal`),
> surfaces (`bg-talos-surface-2`), text roles and edges, the type scale with
> line heights (`text-talos-sm`), fonts and tracking, radius
> (`rounded-talos-md`), spacing (`p-talos-4`), shadow, z-index
> (`z-talos-modal`), easing and duration (`ease-talos-out`,
> `duration-talos-fast`). If your
> app uses `source(none)`, remember to `@source` any templates that compose
> these classes.

> **Layout is out of scope.** Talos ships the HUD *chrome* and the *instruments*,
> plus a handful of layout utilities (`talos-layout.css`: `.talos-grid`,
> `.talos-pad`, `.talos-stack`/`.talos-row`, …). It is **not** a layout framework —
> bring your own (Tailwind, a grid system, or hand-rolled) for page structure.
>
> **Marketing chrome is opt-in.** The one concession to front-of-site needs:
> `talos-marketing.css` + the `Navbar.astro` / `Footer.astro` wrappers ship a
> fixed compact-on-scroll navbar pill (with an optional in-pill table of
> contents) and a data-driven footer, plus the page sections a marketing site
> is built from: page heading, call to action, feature grid, pricing,
> testimonials, logo row, article grid, contact, sign-in, 404, release notes
> and the preview card. Each section works from the CSS alone in plain HTML or
> Blade; its Astro wrapper renders the same markup from props. It is a separate
> import — **not** in the core or in `all.css` — so the rest of the pack stays
> free of page chrome.

## Install

```sh
bun add @j_shelfwood/talos-ui
```

## Use — CSS (any project)

```html
<link rel="stylesheet" href="/node_modules/@j_shelfwood/talos-ui/src/talos.css" />

<div class="glass-panel interactive-panel">
  <div class="glass-panel-content">…</div>
</div>

<a class="talos-button" href="#">Launch</a>
```

`talos.css` is the core (tokens, panels, buttons, flags, rules, focus); every
other module is one import (`@j_shelfwood/talos-ui/talos-forms.css`, …) and
`all.css` imports them all in dependency order except the three opt-in modules:
`talos-marketing.css`, `talos-motion.css` and `talos-prose.css`. `llms.txt`
lists every module with its classes.

### Chamfered surfaces

Every cut corner is drawn by one engine: a real 1px `border`, a `clip-path` that cuts the corners, and a line along each cut (see [`DESIGN.md`](./DESIGN.md)). Where `corner-shape: bevel` is supported (Chromium 139+) the border itself follows the cut; other browsers get a 1px gradient diagonal. The clip keeps children inside the cut on both paths. The cut is an exact pixel size at any element width. Use `.talos-chamfer` on your own markup (`--md`, `--sm`, `--btn`, `--flag` pick the shape), or a component that already carries it. State changes rebind two variables: `--_edge` (hairline colour) and `--_fill`.

| Class | Use |
|---|---|
| `.glass-panel` (+ `.interactive-panel`) | HUD panel, top-right and bottom-left cuts |
| `.talos-button` | bottom-right cut; `--xs` `--sm` `--lg`, `--secondary` `--ghost` `--solid`; `aria-pressed` / `aria-current` mark it selected |
| `.talos-flag` | tag / status chip, top-right cut; `--active` `--muted` `--warning` `--danger`; on a `<button>` with `aria-pressed` it is a toggle (a legend that filters) |
| `.talos-timeline__head` `.talos-timeline__lane` `.talos-drawer` | timeline lane (head cut bottom-left, track cut top-right) and the side drawer, see *Use — timeline* |
| `.talos-graph__minimap` `.talos-graph__scrubber` `.talos-graph__panel` | graph canvas chrome, see *Use — graph canvas* |
| `.talos-chamfer` | the engine on any element |
| `.talos-input` `.talos-textarea` `.talos-select` `.talos-input-group` | form controls, bottom-right cut |
| `.talos-alert` `.talos-toast` `.talos-stat` `.talos-readout` `.talos-avatar` | feedback and data surfaces |
| `.talos-tabs` (`--segmented`), `.talos-tab`, `.talos-tab__count` | tabs; active state for `aria-selected` and `aria-current` |
| `.talos-hud` (`--tight`) | HUD label voice: display face, uppercase, wide tracking (size and colour are yours) |
| `.talos-eyebrow` (`--tight`) | eyebrow / kicker label: HUD voice at a fixed small size, muted colour |

```html
<span class="talos-flag talos-flag--warning">Stale</span>
<div class="talos-chamfer talos-chamfer--md" style="--_fill: hsl(0 0% 6%)">…</div>
```

The ambient grid needs the cursor position written to two custom properties:

```html
<div class="ambient-overlay"></div>
<script>
  addEventListener("pointermove", (e) => {
    document.documentElement.style.setProperty("--talos-cursor-x", e.clientX + "px");
    document.documentElement.style.setProperty("--talos-cursor-y", e.clientY + "px");
  });
</script>
```

(`initAmbientCursor()` from `@j_shelfwood/talos-ui/ambient` does this with a lerp and parks under reduced
motion; `initDaylight()` tints the grid by the local hour and `glowFromImage(img)` lights `.ambient-glow` in a
picture's dominant colour.)

### Page behaviour: scheme, motion, slow devices

Every switch is an attribute on `<html>` that the CSS and the elements already read:

| Attribute | Set by | Effect |
|---|---|---|
| `data-talos-scheme="light"` | `setScheme()` (`/scheme`), `<talos-theme-toggle>` | the light token set; with no stored choice it follows `prefers-color-scheme` |
| `data-talos-motion="off"` | `setMotion()` (`/motion`), `<talos-motion-switch>` | every talos animation and transition stops (`--talos-still: none` reaches the shadow roots) |
| `data-talos-speed="low"` | `initSpeedGuard()` (`/speed`) | motion off plus no backdrop blur and no pointer crosshair |

Inline the boot strings in `<head>`, before the stylesheets, so the stored scheme and motion choice apply before
the first paint (no flash):

```js
import { SCHEME_BOOT } from "@j_shelfwood/talos-ui/scheme";
import { MOTION_BOOT } from "@j_shelfwood/talos-ui/motion";
// <script>${SCHEME_BOOT}${MOTION_BOOT}</script> in your layout's <head>
```

Classes: `.talos-link` (a text link outside `.prose`: underline, focus ring, visited and external cues),
`.talos-section-title` (heading with a rule), and in `talos-motion.css` `.talos-reveal` (rises in as it scrolls into
view, CSS scroll-driven). Elements: `<talos-back-to-top>`, `<talos-text-reveal>`, `<talos-cover>`. Touch:
`gestures(el)` from `/gestures` emits `talos:swipe`, `talos:pinch`, `talos:longpress`.

### Icons

`@j_shelfwood/talos-ui/icons` is the talos icon set: 40 glyphs on a 24 grid, 1.5 stroke in `currentColor`, framed
glyphs chamfered like the panels. `iconSvg("close", { label })` returns an inline `<svg>` string (no DOM, works in
server templates), `iconSprite()` a hidden sprite of `<symbol id="talos-icon-<name>">`, `ICON_NAMES` the list.
`<talos-icon name="download"></talos-icon>` renders one at text size.

## Use — Astro

```astro
---
import "@j_shelfwood/talos-ui/talos.css";
import GlassPanel from "@j_shelfwood/talos-ui/astro/GlassPanel.astro";
import Button from "@j_shelfwood/talos-ui/astro/Button.astro";
---
<GlassPanel as="a" href="/work">
  <h2>Projects</h2>
</GlassPanel>
<Button href="/contact">Get in touch</Button>
<Button type="submit" loading disabled>Saving</Button>
```

`Button` renders `<a>` with `href`, else `<button type="button">` (pass
`type="submit"` inside a form). `disabled` sets `disabled` on a button and drops
the `href` (plus `aria-disabled="true"`) on a link; `loading` adds `aria-busy`
and a spinner that keeps the button's width.

Astro wrappers: `GlassPanel`, `Button`, `BrandMark`, `Tag`, `BackButton`,
`BentoGrid`, `LinkCard`, `Window` and `Terminal` (`talos-window.css`,
`talos-terminal.css`), and the opt-in marketing layer: chrome (`Navbar`,
`Footer`) and sections (`Section`, `PageHeading`, `CallToAction`,
`FeatureGrid`, `PricingPlans`, `Testimonials`, `LogoRow`, `ArticleGrid`,
`ContactSection`, `SignInForm`, `NotFound`, `ReleaseNotes`, `PreviewCard`).
Content-shaped cards (hero, mission, service, project, title, toolkit, quote,
profile) belong in the consuming site: compose them from `GlassPanel`.

```astro
---
import "@j_shelfwood/talos-ui/talos.css";
import "@j_shelfwood/talos-ui/talos-layout.css";
import "@j_shelfwood/talos-ui/talos-motion.css"; // opt-in: stagger + brackets
import BentoGrid from "@j_shelfwood/talos-ui/astro/BentoGrid.astro";
import GlassPanel from "@j_shelfwood/talos-ui/astro/GlassPanel.astro";
import LinkCard from "@j_shelfwood/talos-ui/astro/LinkCard.astro";
---
<BentoGrid stagger>
  <GlassPanel brackets class="col-span-4 lg:col-span-6"><h2>HUD</h2></GlassPanel>
  <LinkCard href="/work" title="Projects" eyebrow="What we ship"
            class="col-span-4 lg:col-span-6" />
</BentoGrid>
```

`Tag` styles come from `talos-feedback.css`; `BackButton` from `talos.css`.
Icons are passed in by slot: use `<talos-icon>` or any icon component.

```astro
---
import "@j_shelfwood/talos-ui/talos.css";        // BackButton
import "@j_shelfwood/talos-ui/talos-feedback.css"; // Tag variant="badge" (.talos-badge); default Tag is .talos-flag from talos.css
import Tag from "@j_shelfwood/talos-ui/astro/Tag.astro";
import BackButton from "@j_shelfwood/talos-ui/astro/BackButton.astro";
---
<Tag size="sm">Astro</Tag>
<BackButton href="/work" text="Back to work">
  <Icon slot="arrow" name="lucide:arrow-left" />
</BackButton>
```

## Use — web components (notched panels)

```html
<script type="module">
  import "@j_shelfwood/talos-ui/wc";
</script>

<talos-panel panel-width="400" panel-height="220" animate>
  <talos-corner edge="top-right" radius="22"></talos-corner>
  <talos-corner edge="bottom-left" radius="22"></talos-corner>
  <talos-notch edge="top" width="80" depth="14"></talos-notch>
  <h3>Composable geometry</h3>
</talos-panel>
```

Decorators are declarative: add/remove `<talos-corner>` / `<talos-notch>`
children and the outline re-renders.

## Use — data-binding instruments

The instruments are the heart of the library. Each one binds a visual
property to live state — colour, size, motion all carry meaning, never
decoration (see [`PHILOSOPHY.md`](./PHILOSOPHY.md), *form encodes function*).
They degrade honestly: under `prefers-reduced-motion` the picture stays
readable with the animation removed.

```html
<script type="module">
  import "@j_shelfwood/talos-ui/wc";
</script>
```

| Element | Binds | Drive it by |
|---|---|---|
| `<talos-gauge>` | value → needle + health band | `value` / `warn` / `crit` attrs |
| `<talos-meter>` | value → filled bar + tick band | `value` / `warn` / `crit` attrs |
| `<talos-trend>` | series → sparkline (slope *is* the rate) | `value` attr, or `.push(n)` |
| `<talos-flow>` | rate → dash travel speed along a path | `rate` attr |
| `<talos-orbital>` | a system → radial mesh (ring/size/colour/orbit/flow; core = worst band); selectable | `.nodes = [...]`, `selected` |
| `<talos-readout>` | value → scramble-decode on change | `value` attr |
| `<talos-sheen>` | pointer → tracked specular highlight | `selector` attr |

**Compact data primitives** — small, inline, single-glance readings:

| Element | Binds | Drive it by |
|---|---|---|
| `<talos-spark>` | series → inline sparkline (small `<talos-trend>`) | `data` attr (+ `cap`), or `.push(n)` |
| `<talos-stat>` | value → labelled statistic cell (eyebrow + big number) | `value` / `label` / `unit` attrs |
| `<talos-delta>` | value → change glyph (▲/▼/▬) + magnitude | `value` / `good` attrs |
| `<talos-dots>` | count → filled-of-total dot matrix | `value` / `total` attrs |
| `<talos-led>` | state → single status light (optional pulse) | `state` or `value` attr |
| `<talos-toggle>` | selection → segmented control (active = current value) | `options` / `value` attrs, emits on change |
| `<talos-status>` | many channels → system-mood rollup | `channels` attr (comma-separated states) |

**Orbital / fleet drill-down** — the constellation family, fleet → spacecraft:

| Element | Binds | Drive it by |
|---|---|---|
| `<talos-matrix>` | N×M units → banded-colour cell grid (the whole shell) | `.cells = [...]` |
| `<talos-histogram>` | population → distribution shape across units | `.values = [...]` |
| `<talos-groundtrack>` | constellation → equirectangular sub-satellite tracks | `.sats = [...]`, `.gateways = [...]` |
| `<talos-plane>` | one orbital plane → its N-satellite train along the track | `.sats = [...]` |
| `<talos-spacecraft>` | one satellite → its anatomy, each part an instrument | `.parts = {...}` |

**Monitoring & telemetry** — signal natures the core set doesn't cover:

| Element | Binds | Drive it by |
|---|---|---|
| `<talos-range>` | value → position within a live min/max tolerance band + setpoint | `value` / `low` / `high` / `setpoint` attrs |
| `<talos-compass>` | heading → 360°-wrap bearing dial (shortest-path needle) | `heading` / `target` attrs |
| `<talos-percentile>` | distribution → p50/p90/p99 box-plot (p99 banded) | `p50`/`p90`/`p99` attrs, or `.stats = {...}` |
| `<talos-ticker>` | events → live severity-coloured event log (newest on top) | `.push({ msg, level })` |
| `<talos-odometer>` | running total → rolling digits (motion = throughput) | `value` attr |

```html
<!-- Attribute-driven: change value and colour/needle follow the bands. -->
<talos-gauge value="78" min="0" max="100" warn="70" crit="90"
             label="CPU" unit="%"></talos-gauge>

<talos-meter value="84" warn="70" crit="90" label="MEM" unit="%"></talos-meter>

<talos-flow rate="42" max="100" warn="70" crit="90"
            x1="0" y1="20" x2="200" y2="20"></talos-flow>
```

```html
<!-- Imperative: feed a live series or a whole system. -->
<talos-trend id="rx" min="0" max="100" label="RX" unit="MB/s"></talos-trend>
<talos-orbital id="mesh" rings="3" core-label="ATLAS"></talos-orbital>

<script type="module">
  import "@j_shelfwood/talos-ui/wc";
  setInterval(() => rx.push(20 + Math.round(40 * Math.random())), 1000);

  mesh.nodes = [
    // ring = subsystem, value = health, load = size, rate = orbit speed + flow
    { id: "auth", ring: 1, value: 22, load: 0.6, rate: 80, label: "auth" },
    { id: "db",   ring: 2, value: 71, load: 0.9, rate: 45, label: "db" },
    { id: "cdn",  ring: 3, value: 8,  load: 0.3, rate: 95, label: "cdn" },
  ];
  mesh.addEventListener("talos:select", (e) => console.log(e.detail.id));
</script>
```

Every instrument reads `warn` / `crit` thresholds the same way and snaps
through `--talos-success` → `--talos-warning` → `--talos-danger`. Re-read any
of them while a system runs and the value differs — they are instruments, not
illustrations.

### Import one instrument, not all of them

`import "@j_shelfwood/talos-ui/wc"` registers every element. To ship only the
ones you use (and let your bundler tree-shake the rest), import the
per-component entry — each registers exactly its own tag:

```js
import "@j_shelfwood/talos-ui/wc/talos-gauge";   // only <talos-gauge>
import "@j_shelfwood/talos-ui/wc/talos-ticker";  // only <talos-ticker>
```

Registration is idempotent — mixing the barrel and per-component imports is
safe. Every element class and its input and event-detail types are exported
from the barrel (`OrbitalNode`, `TickerEvent`, `Band`, `BandEventDetail`, …;
the full list is `src/wc/index.ts`).

### Server rendering

Every entry imports without a DOM (Node, Astro frontmatter, Next/Nuxt SSR):
the element classes extend an empty base class there and registration is a
no-op. The elements upgrade when the same module runs in the browser.

### TypeScript, JSX and editor data

Each element is in `HTMLElementTagNameMap`, so `document.createElement("talos-gauge")`
and `querySelector("talos-gauge")` return `TalosGauge`. Typed props for
templates ship per framework; import the one you use once, in any `.d.ts`:

```ts
import type {} from "@j_shelfwood/talos-ui/jsx/react";   // React 19 JSX.IntrinsicElements
import type {} from "@j_shelfwood/talos-ui/jsx/preact";  // Preact JSX.IntrinsicElements
import type {} from "@j_shelfwood/talos-ui/jsx/vue";     // Vue GlobalComponents
import type {} from "@j_shelfwood/talos-ui/jsx/svelte";  // svelte/elements SvelteHTMLElements
import type {} from "@j_shelfwood/talos-ui/jsx/astro";   // astroHTML.JSX.IntrinsicElements
```

Editor completion: VS Code reads `"html.customData": ["./node_modules/@j_shelfwood/talos-ui/dist/vscode.html-custom-data.json"]`
and `"css.customData": ["./node_modules/@j_shelfwood/talos-ui/dist/vscode.css-custom-data.json"]`;
JetBrains IDEs find `dist/web-types.json` through the package's `web-types` field.

### Interaction & events

The interactive instruments emit `composed`, bubbling `CustomEvent`s (they
cross shadow boundaries), and are keyboard-operable (focusable, arrow keys move
the selection, Enter/Space activate). Form controls fire native `input` and
`change` before `talos:change`, so `wire:model` and `x-model` see them. Every
instrument with a warn/crit band fires `talos:band` `{ from, to, value }` when
the band changes. The component reference below opens with every event and the
elements that dispatch it; each element's entry gives the `detail` type.

Read-only instruments expose the role that matches their semantics plus a live
`aria-label`: picture-like instruments use `role="img"`, scalar telemetry uses
`role="meter"` or `role="status"`, and `<talos-ticker>` is a `role="log"` with
`aria-live="polite"` so new events are announced.

### Component reference

Generated from the source by `bun run generate` (also the last step of
`bun run build`): every attribute with its type, default and description, the
public properties and methods, the `talos:*` events, CSS parts and slots. The
same data ships machine-readable as `custom-elements.json` (Custom Elements
Manifest, referenced by the `customElements` field of `package.json`), and the
CSS classes and tokens as `talos-classes.json`. `llms.txt` at the package root
indexes all of it for AI agents: check it before writing CSS or a component.

<!-- talos:reference:start (generated by `bun run generate`; do not edit by hand) -->

Events by name (each element's entry below gives the `detail` type):

| Event | Dispatched by |
|---|---|
| `change` | `<talos-arc-picker>` `<talos-before-after>` `<talos-calendar>` `<talos-color-picker>` `<talos-combobox>` `<talos-crop>` `<talos-date-picker>` `<talos-edit-in-place>` `<talos-expanding-picker>` `<talos-file-upload>` `<talos-filter-toolbar>` `<talos-number-field>` `<talos-number-pad>` `<talos-one-time-code>` `<talos-phone-number>` `<talos-pin>` `<talos-range-slider>` `<talos-rating>` `<talos-reorder-list>` `<talos-seat-map>` `<talos-signature-pad>` `<talos-tag-input>` `<talos-time-picker>` `<talos-toggle>` `<talos-wheel-picker>` |
| `input` | `<talos-arc-picker>` `<talos-before-after>` `<talos-calendar>` `<talos-color-picker>` `<talos-combobox>` `<talos-command>` `<talos-crop>` `<talos-date-picker>` `<talos-edit-in-place>` `<talos-expanding-picker>` `<talos-file-upload>` `<talos-filter-toolbar>` `<talos-number-field>` `<talos-number-pad>` `<talos-one-time-code>` `<talos-phone-number>` `<talos-pin>` `<talos-range-slider>` `<talos-rating>` `<talos-reorder-list>` `<talos-seat-map>` `<talos-signature-pad>` `<talos-tag-input>` `<talos-time-picker>` `<talos-toggle>` `<talos-wheel-picker>` |
| `talos:action` | `<talos-action>` |
| `talos:band` | `<talos-arc-picker>` `<talos-chart>` `<talos-compass>` `<talos-dots>` `<talos-flow>` `<talos-gauge>` `<talos-journey>` `<talos-led>` `<talos-meter>` `<talos-orbital>` `<talos-percentile>` `<talos-range>` `<talos-readout>` `<talos-share>` `<talos-spark>` `<talos-stat>` `<talos-stat-chart>` `<talos-trend>` `<talos-waterfall>` |
| `talos:cancel` | `<talos-hold>` |
| `talos:cell` | `<talos-matrix>` |
| `talos:change` | `<talos-arc-picker>` `<talos-audio>` `<talos-before-after>` `<talos-calendar>` `<talos-carousel>` `<talos-color-picker>` `<talos-combobox>` `<talos-crop>` `<talos-date-picker>` `<talos-edit-in-place>` `<talos-expanding-picker>` `<talos-file-upload>` `<talos-filter-toolbar>` `<talos-number-field>` `<talos-number-pad>` `<talos-one-time-code>` `<talos-password-field>` `<talos-phone-number>` `<talos-pin>` `<talos-private>` `<talos-range-slider>` `<talos-rating>` `<talos-reorder-list>` `<talos-seat-map>` `<talos-signature-pad>` `<talos-sound-toggle>` `<talos-tag-input>` `<talos-time-picker>` `<talos-toggle>` `<talos-wheel-picker>` `<talos-world-clock>` |
| `talos:close` | `<talos-combobox>` `<talos-cover>` `<talos-date-picker>` `<talos-menu-button>` `<talos-picture-viewer>` `<talos-popover>` `<talos-stat-chart>` |
| `talos:commit` | `<talos-delete>` |
| `talos:complete` | `<talos-one-time-code>` |
| `talos:confirm` | `<talos-hold>` |
| `talos:delete` | `<talos-delete>` |
| `talos:done` | `<talos-action>` `<talos-text-reveal>` |
| `talos:error` | `<talos-palette>` `<talos-picture>` |
| `talos:failed` | `<talos-action>` |
| `talos:hover` | `<talos-chart>` `<talos-horizon>` `<talos-multiples>` `<talos-orbital>` `<talos-preview-rail>` `<talos-ridge>` `<talos-scatter>` `<talos-slope>` `<talos-swarm>` |
| `talos:load` | `<talos-load-more>` `<talos-palette>` `<talos-picture>` |
| `talos:open` | `<talos-combobox>` `<talos-cover>` `<talos-date-picker>` `<talos-expanding-picker>` `<talos-menu-button>` `<talos-picture-viewer>` `<talos-popover>` `<talos-stat-chart>` |
| `talos:part` | `<talos-spacecraft>` |
| `talos:sat` | `<talos-plane>` |
| `talos:select` | `<talos-back-to-top>` `<talos-bulk-actions>` `<talos-calendar>` `<talos-chart>` `<talos-command>` `<talos-menu-button>` `<talos-orbital>` `<talos-palette>` `<talos-picture-viewer>` `<talos-preview-rail>` `<talos-scatter>` `<talos-sunburst>` `<talos-swarm>` |
| `talos:submit` | `<talos-number-pad>` |
| `talos:undo` | `<talos-delete>` |
| `talos:zoom` | `<talos-chart>` `<talos-picture-viewer>` |

<details>
<summary><code>&lt;talos-action&gt;</code> A button that reports its own run.</summary>

A button that reports its own run. The label moves idle → busy → done | failed, each change after idle is announced through a polite live region, a press while busy is ignored, and done or failed returns to idle on its own. Covers the changing-label and refresh-button patterns; <talos-copy> and <talos-download> extend it.

Import: `@j_shelfwood/talos-ui/wc/talos-action`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `state` | "idle" \| "busy" \| "done" \| "failed" | `idle` | the phase shown; reflects, set it to drive the element. |
| `busy-label` | string |  | label while busy; `{progress}` becomes the percent. Default: the idle label. |
| `done-label` | string | `Done` | label after success. |
| `failed-label` | string | `Failed` | label after failure. |
| `reset` | number (0..10000, step 250) | `2000` | ms before done or failed returns to idle; 0 keeps it. Read on render, not observed: set it before the element connects. |
| `static` | boolean |  | no spin or fill transition (as under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.state: ActionState`

Methods:

- `run(): void`: Run the action as a press would: dispatch talos:action and, unless a listener cancels it, the element's own work. Ignored while busy.

Events:

- `talos:action`: `CustomEvent<ActionDetail>`
- `talos:done`: `CustomEvent`
- `talos:failed`: `CustomEvent`

</details>

<details>
<summary><code>&lt;talos-arc-picker&gt;</code> Turn a dial to set a level.</summary>

Turn a dial to set a level: the interactive sibling of <talos-gauge>, drawn on the same arc (arc.ts), with the same warn/crit bands, as an APG slider and a form control.

Import: `@j_shelfwood/talos-ui/wc/talos-arc-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | the level, snapped to `step` (reflects); absent = not set: the readout shows —, the handle parks at min, no band. |
| `min` | number (-1000..1000, step 1) | `0` | domain. |
| `max` | number (-1000..1000, step 1) | `100` | domain. |
| `step` | number (0.1..50, step 0.1) | `1` | snap interval. |
| `warn` | number (min..max, step 1) |  | value at/after which the band is warning; absent: never warning. |
| `crit` | number (min..max, step 1) |  | value at/after which the band is critical; absent: never critical. |
| `invert` | boolean |  | low = bad: the band trips as the value falls. |
| `label` | string |  | caption and accessible name. |
| `unit` | string |  | unit text after the number, e.g. "%" or "ms". |
| `sweep` | number (180..300, step 10) | `240` | arc sweep in degrees. |
| `size` | number (48..320, step 8) | `160` | px square. |
| `disabled` | boolean |  | no interaction; out of the tab order. |
| `required` | boolean |  | no value is invalid (valueMissing) |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: number | null`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:band`: `CustomEvent<BandEventDetail>`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `caption`, `dial`, `handle`, `readout`, `svg`, `track`, `value-arc`

</details>

<details>
<summary><code>&lt;talos-audio&gt;</code> Play a sound or a recording.</summary>

Play a sound or a recording: a HUD control strip over a native <audio> element (play/pause, a scrubber, elapsed and total time, mute and volume), operable from the keyboard.

Import: `@j_shelfwood/talos-ui/wc/talos-audio`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `src` | string |  | audio URL (when there is no child <audio>) |
| `label` | string | `Audio` | accessible name of the player. |
| `preload` | "none" \| "metadata" \| "auto" | `metadata` | passed to the internal <audio>. |

Properties:

- `.audio: HTMLAudioElement` (read-only): The native <audio> this player drives.
- `.playing: boolean` (read-only)

Methods:

- `play(): Promise<void>`
- `pause(): void`
- `toggle(): void`
- `seek(seconds: number): void`: Jump to `seconds`, clamped to the known duration.
- `clock(s: number): string`: Seconds as m:ss (h:mm:ss past an hour); non-finite is no data.

Events:

- `talos:change`: `CustomEvent<{ playing, time, volume, muted }>`

Parts: `mute`, `play`, `player`, `scrubber`, `time`, `volume`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-back-to-top&gt;</code> A jump back to the top of the page.</summary>

A jump back to the top of the page. Hidden until the page has scrolled past `threshold`; a press scrolls to the top (instantly when motion is off) and moves focus to the top target, so keyboard and screen-reader users land where sighted users look.

Import: `@j_shelfwood/talos-ui/wc/talos-back-to-top`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `threshold` | number |  | scroll distance in px before it shows. Default: one viewport height. |
| `label` | string | `Back to top` | accessible name when there is no slotted text. |
| `target` | string |  | id of the element that receives focus. Read on render, not observed: set it before the element connects. |

Methods:

- `jump(): void`: Scroll to the top and move focus to the top target.

Events:

- `talos:select`: `CustomEvent<{ target }>`

Parts: `button`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-bars&gt;</code> Amounts per category as bars.</summary>

Amounts per category as bars: a bar chart, or with `ranked` a ranked list (rank, label, bar, value per row, largest first). Bar length is the value against a shared scale from zero; bar colour is that bar's band, and a warning or critical bar also leads its value with ▲ or ■, so the band reads without colour.

Import: `@j_shelfwood/talos-ui/wc/talos-bars`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `orientation` | "horizontal" \| "vertical" | `horizontal` | bar direction. |
| `ranked` | boolean |  | sort largest first and show the rank column. |
| `min` | number (0..5000, step 10) |  | scale ends; absent: the data range with 0. |
| `max` | number (0..5000, step 10) |  | scale ends; absent: the data range with 0. |
| `warn` | number (min..max, step 1) |  | per-bar band thresholds. |
| `crit` | number (min..max, step 1) |  | per-bar band thresholds. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | caption above the chart. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | bars jump to new lengths, no tween. |
| `duration` | number (0..2000, step 50) |  | bar tween in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown>`: The bars: `[{ label, value }]`.

Parts: `bar`, `caption`, `name`, `plot`, `rank`, `row`, `track`, `value`

</details>

<details>
<summary><code>&lt;talos-before-after&gt;</code> Compare two pictures with a divider.</summary>

Compare two pictures with a divider: the before picture on one side, the after picture on the other, the divider dragged across them or moved from the keyboard (an APG slider and a form control).

Import: `@j_shelfwood/talos-ui/wc/talos-before-after`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (0..100, step 1) | `50` | divider position, percent of the width from the left edge, snapped to `step` (reflects; default 50) |
| `step` | number (1..25, step 1) | `1` | key step in percent. |
| `ratio` | string |  | frame aspect ratio ("16/9"); default the before img's width/height attributes, else 16/9. |
| `before-label` | string | `Before` | the corner captions. |
| `after-label` | string | `After` | the corner captions. |
| `label` | string | `Before and after` | accessible name of the divider. |
| `disabled` | boolean |  | no interaction; out of the tab order. |
| `name` | string |  | form field name; submits the position. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: number`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `after`, `after-label`, `before`, `before-label`, `divider`, `frame`, `handle`

Slots: `after`, `before`

</details>

<details>
<summary><code>&lt;talos-bulk-actions&gt;</code> The bar a selection raises.</summary>

The bar a selection raises. It watches the row checkboxes of a `.talos-table` or list, shows while one or more is checked, states the count, holds the actions and clears the selection.

Import: `@j_shelfwood/talos-ui/wc/talos-bulk-actions`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `for` | string |  | id of the table or list holding the checkboxes. Default: the parent. |
| `select` | string | ``input[type="checkbox"]:not([data-select-all])`` | selector of the row checkboxes inside it. |
| `count-label` | string | `{count} selected` | count text, `{count}` filled. |
| `label` | string | `Bulk actions` | accessible name of the bar. |
| `cleared-label` | string | `Selection cleared` | announced on clear. Read on render, not observed: set it before the element connects. |

Properties:

- `.target: Element | null` (read-only): The element holding the checkboxes: the `for` target, else the parent.
- `.selected: HTMLInputElement[]` (read-only)
- `.values: string[]` (read-only)
- `.count: number` (read-only)

Methods:

- `clear(): void`: Uncheck every row, announce it, and keep focus in the table.
- `refresh(): void`: Recount after the selection changed without a change event.

Events:

- `talos:select`: `CustomEvent<{ count, values }>`

</details>

<details>
<summary><code>&lt;talos-calendar&gt;</code> An inline month grid that picks one calendar date.</summary>

An inline month grid that picks one calendar date: the WAI-ARIA APG Date Picker grid, form-associated, valued as `Y-m-d`.

Import: `@j_shelfwood/talos-ui/wc/talos-calendar`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the selected date, `Y-m-d`, or with `range` the interval `Y-m-d/Y-m-d` (reflects); absent = none. |
| `min` | string |  | `Y-m-d` bounds; days outside are disabled and unreachable. |
| `max` | string |  | `Y-m-d` bounds; days outside are disabled and unreachable. |
| `locale` | string |  | BCP 47 tag for month and weekday names and the first day of the week; else the nearest `lang`, else the browser's. |
| `weekdays-only` | boolean |  | Saturday and Sunday are disabled, focusable but not selectable. |
| `disabled` | boolean |  | no selection; nothing in the tab order. |
| `required` | boolean |  | an empty value is invalid (valueMissing) |
| `label` | string |  | accessible name of the calendar. |
| `prev-label` | string | `Previous month` | month button names. |
| `next-label` | string | `Next month` | month button names. |
| `range` | boolean |  | pick a start and an end date. |
| `span-unit` | "nights" \| "days" | `nights` | range caption unit: nights counts end − start, days counts inclusive. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |
| `static` | boolean |  | no colour transitions (as under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.start: string` (read-only): Range mode: the committed start, "" when none.
- `.end: string` (read-only): Range mode: the committed end, "" when none.
- `.min: string`
- `.max: string`
- `.activeDate: string`: The day that holds the roving focus (`Y-m-d`); setting it shows its month (clamped to min/max).

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`: Focus the active day (the one in the tab order).
- `dropPendingStart(): boolean`: Range mode: forget a start picked without its end. Returns whether there was one.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`
- `talos:select`: `CustomEvent<{ value }>`

Parts: `caption`, `day`, `grid`, `header`, `next`, `panel`, `prev`, `span`

</details>

<details>
<summary><code>&lt;talos-carousel&gt;</code> Browse items sideways.</summary>

Browse items sideways: a horizontal scroll-snap track of slides with previous / next buttons and a position indicator, on the WAI-ARIA APG carousel pattern. It never moves by itself unless `autoplay` is set, and then it has a rotation button, pauses while hovered or focused, and holds still under reduced motion or `static`.

Import: `@j_shelfwood/talos-ui/wc/talos-carousel`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `index` | number | `0` | the current slide, 0-based (reflects) |
| `label` | string | `Carousel` | accessible name of the carousel. |
| `per-view` | number (1..6, step 1) | `1` | slides visible at once; the index then stops at count − per-view, the last position the track can rest on. |
| `loop` | boolean |  | previous / next wrap at the ends. |
| `autoplay` | number (1000..15000, step 500) |  | rotate every N ms (bare attribute: 5000); wraps at the end. |
| `static` | boolean |  | no smooth scroll and no rotation (also under reduced motion and the page-wide motion switch) |

Properties:

- `.count: number` (read-only)
- `.index: number`
- `.playing: boolean` (read-only): Whether the carousel is rotating now (autoplay on, not paused, not suspended, motion allowed).

Methods:

- `goTo(i: number): void`
- `next(): void`
- `prev(): void`
- `play(): void`: Start rotation (with `autoplay` set and motion allowed).
- `pause(): void`: Stop rotation until play() or the rotation button.

Events:

- `talos:change`: `CustomEvent<{ index }>`

Parts: `carousel`, `controls`, `next`, `position`, `prev`, `rotation`, `ticks`, `track`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-chart&gt;</code> A multi-series time-series chart on the shared chart modules.</summary>

A multi-series time-series chart on the shared chart modules (chart-series, chart-scale, chart-paths, chart-marks, chart-reading, chart-stats, and chart-frame for the DOM): lines, filled or stacked areas and bars on one x axis, with a second y axis for a series of another unit. Where <talos-trend> is one live sparkline, this is the reading instrument: axes, a reading line that names every series' exact value at one x, a legend that switches series off, a brush that zooms to a range, a ghost series for the previous period, and a forecast to a limit.

Import: `@j_shelfwood/talos-ui/wc/talos-chart`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `data` | string |  | one series, comma/space separated (when `.series` is unset) |
| `kind` | "line" \| "area" \| "bar" | `line` | default series kind. |
| `stacked` | "on" \| "expand" \| "stream" |  | stack the area series: on stacks from 0 (also the bare attribute or any other value), expand shows shares of the whole (0-100 %), stream centres the layers (no y scale) |
| `x-type` | "number" \| "time" | `number` | x as numbers, or as epoch ms or dates. |
| `min` | number (0..100, step 1) |  | left y domain. Default: auto, nice. |
| `max` | number (0..100, step 1) |  | left y domain. Default: auto, nice. |
| `warn` | number (min..max, step 1) |  | band thresholds on the primary series' current reading; drawn as rules. |
| `crit` | number (min..max, step 1) |  | band thresholds on the primary series' current reading; drawn as rules. |
| `invert` | boolean |  | low = bad. |
| `limit` | number |  | a ceiling (or floor) drawn as a rule. |
| `forecast` | number |  | project the primary series to `limit`; a number fits only the last N readings. |
| `marks` | "auto" \| "on" \| "off" | `auto` | point marks; auto: on up to 60 points per series. |
| `legend` | "auto" \| "on" \| "off" | `auto` | series legend; auto: on with two or more series. |
| `brush` | boolean |  | drag to zoom. |
| `replay` | boolean |  | draw the series in time order on connect. |
| `duration` | number (0..10000, step 100) | `2400` | replay length in ms. |
| `static` | boolean |  | no replay animation. |
| `width` | number (120..1200, step 20) | `480` | viewBox size in px; the chart scales to its box. |
| `height` | number (120..1200, step 20) | `220` | viewBox size in px; the chart scales to its box. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to the readout. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ChartSeriesInput[] | null`: The series; each `{ id, label, values | points, kind, axis, mark, pattern, ghost, hidden }`.
- `.x: ArrayLike<unknown> | undefined`: Shared x for `values` series: numbers, Dates or ISO strings.
- `.zoom: [number, number] | null` (read-only): The zoomed x range, or null when showing everything.

Methods:

- `zoomTo(from: number, to: number): void`: Zoom to the x range [from, to] and fire `talos:zoom`.
- `resetZoom(): void`: Show the whole x range again.
- `replay(): void`: Draw the series again in x order over `duration`; immediate when motion is off.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`
- `talos:hover`: `CustomEvent`
- `talos:select`: `CustomEvent`
- `talos:zoom`: `CustomEvent`

Parts: `axis`, `brush`, `caption`, `delta`, `forecast`, `grid`, `legend`, `plot`, `reading-line`, `readout`, `reset`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-color-picker&gt;</code> Choose an exact colour.</summary>

Choose an exact colour: a saturation/brightness area, a hue strip and a hex field, all bound to one `#rrggbb` value; form-associated.

Import: `@j_shelfwood/talos-ui/wc/talos-color-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | `#rrggbb` (reflects, lowercase); absent = no colour (the controls show white, nothing is submitted) |
| `label` | string |  | accessible name of the group. |
| `disabled` | boolean |  | no input; out of the tab order. |
| `required` | boolean |  | no colour is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `area`, `area-thumb`, `hex`, `hue`, `hue-thumb`, `panel`, `swatch`

</details>

<details>
<summary><code>&lt;talos-combobox&gt;</code> A form-associated select with a listbox popup (WAI-ARIA APG Combobox).</summary>

A form-associated select with a listbox popup (WAI-ARIA APG Combobox). Options are light-DOM `<option value>` children, optionally grouped in `<optgroup label>`, so a server-rendered list (and a Livewire morph of it) is the source of truth; the shadow listbox is rebuilt whenever they change.

Import: `@j_shelfwood/talos-ui/wc/talos-combobox`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `name` | string |  | form field name. |
| `value` | string |  | the selected value; in multiple mode a comma-separated list. Absent: the `<option selected>` children. (reflects) |
| `placeholder` | string |  | text shown while nothing is selected. |
| `disabled` | boolean |  | not focusable, not submitted. |
| `required` | boolean |  | an empty selection is invalid (valueMissing) |
| `multiple` | boolean |  | select any number of options. |
| `searchable` | boolean |  | the field is an editable filter input. |
| `label` | string |  | accessible name of the field and the listbox. |
| `empty-label` | string | `No matches` | text when the filter matches nothing. |
| `remove-label` | string | `Remove {label}` | chip remove button name; `{label}` is the option. |
| `required-message` | string | `Select an option.` | validation message when required and empty. |
| `aria-invalid` | "true" \| "false" |  | "true" draws the danger edge (server-side validation) |

Properties:

- `.value: string | string[]`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.multiple: boolean`
- `.required: boolean`
- `.open: boolean` (read-only): Whether the listbox is shown.
- `.optionList: readonly ComboboxOption[]` (read-only): The options as read from the light DOM.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`
- `talos:close`: `CustomEvent<{ value }>`
- `talos:open`: `CustomEvent<{ value }>`

Parts: `chevron`, `chip`, `chip-remove`, `chips`, `control`, `field`, `listbox`

</details>

<details>
<summary><code>&lt;talos-command&gt;</code> A command palette (WAI-ARIA APG Combobox in a modal Dialog).</summary>

A command palette (WAI-ARIA APG Combobox in a modal Dialog). It sits inside a light-DOM `<dialog class="talos-dialog">`, so the browser keeps the top layer, the inert page, the focus trap and Esc, and the dialog opener (`data-talos-dialog-open`, `commandfor`) opens it too. The items are light-DOM `<option value>` and `<a href>` children, optionally grouped by `<optgroup label>` or `data-group`, so a server-rendered list (and a Livewire morph of it) is the source of truth; the shadow listbox is rebuilt from them.

Import: `@j_shelfwood/talos-ui/wc/talos-command`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `placeholder` | string |  | the search field's placeholder. |
| `label` | string | `the placeholder, else "Search"` | accessible name of the field and the listbox. |
| `empty-label` | string | `No results` | text when a query matches nothing. |
| `server` | boolean |  | the server filters: no client filtering; each keystroke fires `input` for `wire:model.live` and the server re-renders the items. |
| `hotkey` | string | `none` | opens the palette from anywhere, e.g. `mod+k` (mod = ⌘ on Apple platforms, Ctrl elsewhere; one without mod/ctrl/alt is ignored in a text field; see hotkey.ts) |

Properties:

- `.query: string`: The search text.
- `.value: string`: The search text, under the name `wire:model` reads and writes.
- `.itemList: readonly CommandItem[]` (read-only): The items as read from the light DOM.

Methods:

- `open(): void`: Open the palette's dialog (modal) and focus the search field.
- `close(): void`: Close the palette's dialog.

Events:

- `input`: `CustomEvent`
- `talos:select`: `CustomEvent<CommandSelectDetail>`

Parts: `glyph`, `input`, `listbox`, `search`

</details>

<details>
<summary><code>&lt;talos-compass&gt;</code> A 360°-wrapping bearing indicator that renders a DIRECTION, not a number that happens to be an angle.</summary>

Import: `@j_shelfwood/talos-ui/wc/talos-compass`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `heading` | number (0..360, step 1) |  | current bearing in degrees, 0..360, wraps; missing reads "—" (no data), needle parked north, no band. |
| `target` | number (0..360, step 1) |  | optional target/desired bearing marker. |
| `warn` | number (0..180, step 1) |  | \|heading-target\| at/after which band=warning. |
| `crit` | number (0..180, step 1) |  | \|heading-target\| at/after which band=critical. |
| `invert` | boolean |  | low = bad: the band trips as the error FALLS. |
| `label` | string |  | caption under the readout. |
| `size` | number (48..320, step 8) | `160` | px square. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) | `320` | tween time in ms; 0 snaps. |

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `cardinals`, `dial`, `hub`, `needle`, `readout`, `ring`, `svg`, `target`, `ticks`

</details>

<details>
<summary><code>&lt;talos-context-menu&gt;</code> Actions for what was pressed.</summary>

Actions for what was pressed: a right-click (or long press, where the platform maps it to contextmenu) on the target opens a `.talos-menu` at the pointer; Shift+F10 or the ContextMenu key on the focused target opens it at the target's corner. The menu is <talos-menu-button>'s: the same items, roles, keys, type-ahead, checkbox and radio items, events and light dismiss.

Import: `@j_shelfwood/talos-ui/wc/talos-context-menu`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `open` | boolean |  | present while shown (reflects); setting it opens at the target's corner. |
| `static` | boolean |  | no open/close transition. Read on render, not observed: set it before the element connects. |

Properties:

- `.open: boolean`
- `.trigger: HTMLElement | null` (read-only): The trigger button, or null before the markup has one.
- `.menu: HTMLElement | null` (read-only): The menu element, or null before the markup has one.

Methods:

- `openAt(x?: number, y?: number): void`: Open at a viewport point, or at the target's start corner without one.

</details>

<details>
<summary><code>&lt;talos-copy&gt;</code> A copy button.</summary>

A copy button: a press writes text to the clipboard, the label turns to "Copied" (announced) and the button carries [data-copied] until the label resets. Wires the `.talos-code__copy` button of a `.talos-code` block.

Import: `@j_shelfwood/talos-ui/wc/talos-copy`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `state` | "idle" \| "busy" \| "done" \| "failed" | `idle` | the phase shown; reflects, set it to drive the element. |
| `busy-label` | string |  | label while busy; `{progress}` becomes the percent. Default: the idle label. |
| `done-label` | string | `Copied` | label after a copy. |
| `failed-label` | string | `Copy failed` | label when the clipboard refuses. |
| `value` | string |  | the text to copy. |
| `for` | string |  | id of the element whose value or text to copy. |
| `reset` | number (0..10000, step 250) | `2000` | ms before the label returns. Read on render, not observed: set it before the element connects. |

Properties:

- `.state: ActionState`
- `.text: string | null` (read-only): The text a press copies now; null when there is none.

Methods:

- `run(): void`: Run the action as a press would: dispatch talos:action and, unless a listener cancels it, the element's own work. Ignored while busy.

</details>

<details>
<summary><code>&lt;talos-corner&gt;</code> Declarative chamfer decorator.</summary>

Declarative chamfer decorator. Pure data carrier — renders nothing itself; its parent <talos-panel> reads toSegment() to build the outline.

Import: `@j_shelfwood/talos-ui/wc/talos-corner`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `edge` | "top-left" \| "top-right" \| "bottom-right" \| "bottom-left" |  | the corner cut; any other value draws no corner. |
| `radius` | number (0..64, step 2) | `16` | chamfer size in px; 0 or less draws none. |

Methods:

- `toSegment(): Segment | null`

</details>

<details>
<summary><code>&lt;talos-count&gt;</code> A count badge.</summary>

A count badge: the number of unread, pending or failing things, capped at `max` ("99+"), anchored on the corner of an icon or button with `corner`. Zero and no data hide it; the full count and its noun are in the accessible text, the capped figure is what shows.

Import: `@j_shelfwood/talos-ui/wc/talos-count`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the count; missing or non-finite is no data (hidden) |
| `max` | number (1..9999, step 1) | `99` | the highest figure shown before "max+", clamped to MAX_CAP. |
| `label` | string |  | the noun read after the full count ("unread" → "128 unread") |
| `show-zero` | boolean |  | show 0 instead of hiding. |
| `tone` | "nominal" \| "warning" \| "critical" \| "idle" \| "ok" \| "warn" \| "crit" \| "0" \| "1" \| "2" |  | the severity word; absent: neutral, unknown: idle. |
| `locale` | string |  | number locale. |
| `corner` | string |  | anchor on the parent's top-right corner (the parent becomes the positioning box) Read on render, not observed: set it before the element connects. |

Properties:

- `.value: number | null`

</details>

<details>
<summary><code>&lt;talos-cover&gt;</code> A cover that slides off to uncover the content behind it.</summary>

A cover that slides off to uncover the content behind it (a spoiler, a sealed result, a credential under a shutter). The cover is a button: a click, Enter or Space slides it away and moves focus into the content; Escape inside the content slides it back and returns focus to the cover. While covered the content is inert, so nothing behind the shutter can be tabbed to or read out.

Import: `@j_shelfwood/talos-ui/wc/talos-cover`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `open` | boolean |  | uncovered (flag; reflected) |
| `from` | "right" \| "left" \| "up" \| "down" | `right` | the edge the cover slides to. |
| `label` | string |  | the cover's accessible name when the cover slot has no text. |

Properties:

- `.open: boolean`

Events:

- `talos:close`: `CustomEvent`
- `talos:open`: `CustomEvent`

Parts: `content`, `cover`

Slots: `(default)`, `cover`

</details>

<details>
<summary><code>&lt;talos-crop&gt;</code> Crop a picture.</summary>

Crop a picture: a box over the image, dragged to move, resized by its eight handles, optionally locked to an aspect ratio, nudged from the keyboard; its value is the crop rectangle in the image's own pixels.

Import: `@j_shelfwood/talos-ui/wc/talos-crop`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | "x y width height" in source pixels (reflects); absent = the centred default box (80 % of the image, at `aspect`) |
| `aspect` | string |  | lock the box's ratio ("1", "16/9", "4:3") |
| `min-size` | number (4..256, step 4) | `16` | smallest box side in source pixels. |
| `width` | number (16..4000, step 1) |  | source size; absent: the image's natural size. |
| `height` | number (16..4000, step 1) |  | source size; absent: the image's natural size. |
| `label` | string | `Crop` | accessible name. |
| `disabled` | boolean |  | no interaction; out of the tab order. |
| `required` | boolean |  | an absent box is invalid (valueMissing) |
| `name` | string |  | form field name; submits the box. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string | null`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.rect: CropRect | null` (read-only): The crop rectangle in source pixels; null until the source size is known.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent`

Parts: `box`, `frame`, `grid`, `readout`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-cursor-caption&gt;</code> A caption that follows the pointer and says what a press will do here ("Open run", "Drag to pan").</summary>

A caption that follows the pointer and says what a press will do here ("Open run", "Drag to pan"). The text comes from the nearest [data-caption] under the pointer, else the element's `caption`; with neither the caption hides. Keyboard focus that lands visibly (:focus-visible) on a [data-caption] element shows the same caption at that element.

Import: `@j_shelfwood/talos-ui/wc/talos-cursor-caption`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `caption` | string |  | the text for the whole region when no [data-caption] is nearer. |
| `offset` | number (0..48, step 2) | `14` | px between the pointer and the caption. |

Methods:

- `captionFor(node: EventTarget | null): string`: The caption for a node: its nearest [data-caption] inside this element, else `caption`.

</details>

<details>
<summary><code>&lt;talos-date-picker&gt;</code> A date text field with a button that opens a &lt;talos-calendar&gt; in an anchored popover.</summary>

A date text field with a button that opens a <talos-calendar> in an anchored popover: the WAI-ARIA APG Date Picker Dialog, form-associated, valued as `Y-m-d`.

Import: `@j_shelfwood/talos-ui/wc/talos-date-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the date, `Y-m-d`, or with `range` the interval `Y-m-d/Y-m-d` (reflects); absent = none. |
| `disabled` | boolean |  | input and button disabled. |
| `required` | boolean |  | an empty value is invalid (valueMissing) |
| `label` | string |  | accessible name of the input (when it has no label of its own) and of the calendar dialog. |
| `button-label` | string | `Choose date` | name of the calendar button; with `range` "Choose dates". |
| `placeholder` | string | `YYYY-MM-DD` | input placeholder; with `range` "YYYY-MM-DD/YYYY-MM-DD". |
| `placement` | "bottom-start" \| "bottom-end" \| "top-start" \| "top-end" \| "start" \| "end" | `bottom-start` | where the calendar opens. |
| `open` | boolean |  | present while the calendar is shown; set or remove it (reflects) |
| `min` | string |  | `Y-m-d` bounds, passed to the calendar; also validate the typed value. |
| `max` | string |  | `Y-m-d` bounds, passed to the calendar; also validate the typed value. |
| `weekdays-only` | boolean |  | passed to the calendar (see <talos-calendar>); also validate the typed value. |
| `locale` | string |  | passed to the calendar (see <talos-calendar>); also validate the typed value. |
| `prev-label` | string |  | passed to the calendar (see <talos-calendar>); also validate the typed value. |
| `next-label` | string |  | passed to the calendar (see <talos-calendar>); also validate the typed value. |
| `range` | boolean |  | pick a start and an end date. |
| `span-unit` | "nights" \| "days" | `nights` | passed to the calendar (see <talos-calendar>); also validate the typed value. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.open: boolean`
- `.input: HTMLInputElement | null` (read-only): The text field: the first light-DOM <input> child.

Methods:

- `formResetCallback(): void`: A reset also drops typed text that was no date, even when the value attribute does not change.
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent`
- `talos:close`: `CustomEvent<{ trigger }>`
- `talos:open`: `CustomEvent<{ trigger }>`

Parts: `button`, `calendar`, `field`, `popover`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-delete&gt;</code> Delete with a way back.</summary>

Delete with a way back. A press does not delete: it opens an undo window, the button turns into "Undo 5s" counting down, and only when the window runs out does the element fire talos:commit, the moment to delete for real. A second press inside the window undoes. The countdown holds while a pointer comes back over the button or keyboard focus is on it (WCAG 2.2.1).

Import: `@j_shelfwood/talos-ui/wc/talos-delete`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `window` | number (1000..30000, step 500) | `5000` | undo window in ms. |
| `undo-label` | string | `Undo {seconds}s` | the button label during the window; {seconds} is the time left. |
| `done-label` | string | `Deleted` | label and announcement after the commit. |
| `pending-label` | string | `Deleted. Press undo to restore.` | announced when the window opens. Read on render, not observed: set it before the element connects. |
| `restored-label` | string | `Restored` | announced on undo. Read on render, not observed: set it before the element connects. |
| `locale` | string |  | number locale for {seconds}. Read on render, not observed: set it before the element connects. |

Properties:

- `.state: DeleteState` (read-only)

Methods:

- `undo(): void`: Close the window without deleting. No-op unless pending.
- `commit(): void`: End the window now and fire talos:commit. No-op unless pending.

Events:

- `talos:commit`: `CustomEvent<{  }>`
- `talos:delete`: `CustomEvent<{  }>`
- `talos:undo`: `CustomEvent<{  }>`

</details>

<details>
<summary><code>&lt;talos-delta&gt;</code> The CHANGE in a value: direction (▲ up / ▼ down / ▬ flat) plus the magnitude of the step.</summary>

The CHANGE in a value: direction (▲ up / ▼ down / ▬ flat) plus the magnitude of the step. Encodes a dimension no single gauge/bar/number can: "which way, and by how much." Pair it with a number to turn a static reading into a monitorable one.

Import: `@j_shelfwood/talos-ui/wc/talos-delta`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number |  | current value; set it each tick and Δ is computed vs the last. |
| `from` | number |  | previous value; when set, Δ = value − from (static use, SSR) |
| `good` | "up" \| "down" | `up` | which direction is the healthy one. |
| `eps` | number | `0` | dead-zone; \|Δ\| below this reads as flat. |
| `label` | string |  | names the metric in the accessible label. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) | `0` | decimal places for the magnitude. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Methods:

- `update(value: number): void`: Imperative equivalent of setting `value`.

Parts: `arrow`, `mag`

</details>

<details>
<summary><code>&lt;talos-dots&gt;</code> A dot-matrix: a discrete COUNT shown as filled-of-total marks.</summary>

A dot-matrix: a discrete COUNT shown as filled-of-total marks. The honest form for small countable quantities (active jobs, stalls, retries, errors, depth) where a bar would imply a continuous magnitude against a fake ceiling. Here the ceiling is real and small, and each mark is one unit — you can literally count them (countable marks, not estimated length).

Import: `@j_shelfwood/talos-ui/wc/talos-dots`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (0..total, step 1) | `0` | number of lit dots. |
| `total` | number (1..64, step 1) | `8` | number of dots, 0..MAX_DOTS. |
| `warn` | number (0..total, step 1) |  | band thresholds on `value`. |
| `crit` | number (0..total, step 1) |  | band thresholds on `value`. |
| `invert` | boolean |  | low = bad. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `label` | string |  | accessible name, part="caption" (hidden) |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `cue`, `wrap`

</details>

<details>
<summary><code>&lt;talos-download&gt;</code> A download button that shows its progress.</summary>

A download button that shows its progress: a press fetches `href`, fills the button as the bytes arrive (the percent in the label when the server sends Content-Length), then saves the file under `filename`.

Import: `@j_shelfwood/talos-ui/wc/talos-download`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `state` | "idle" \| "busy" \| "done" \| "failed" | `idle` | the phase shown; reflects, set it to drive the element. |
| `busy-label` | string | `Downloading {progress}` | label while downloading; {progress} is the percent. |
| `done-label` | string | `Downloaded` | label after the save. |
| `failed-label` | string | `Download failed` | label on a network or HTTP error. |
| `href` | string |  | the file URL. |
| `filename` | string |  | the saved name. Default: the last path segment of href. |

Properties:

- `.state: ActionState`

Methods:

- `run(): void`: Run the action as a press would: dispatch talos:action and, unless a listener cancels it, the element's own work. Ignored while busy.

</details>

<details>
<summary><code>&lt;talos-edit-in-place&gt;</code> Text that becomes an input when activated, to rename something without a form.</summary>

Text that becomes an input when activated, to rename something without a form. At rest it is a button showing the value; a click, Enter or Space swaps in a text field with the value selected. Enter or blur commits, Esc reverts; either way focus returns to the button.

Import: `@j_shelfwood/talos-ui/wc/talos-edit-in-place`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the text (reflects) |
| `label` | string |  | what is being edited; names the field and the button. |
| `placeholder` | string | `Untitled` | shown when the value is empty. |
| `edit-label` | string | `Edit` | the button's action word. |
| `maxlength` | number |  | longest text accepted. |
| `disabled` | boolean |  | not editable; not submitted. |
| `required` | boolean |  | a blank commit reverts. |
| `editing` | boolean |  | the field is open; set it to open, remove it to cancel (reflects) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.editing: boolean`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `edit(): void`: Open the field with the text selected.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, previous }>`

Parts: `display`, `field`, `input`, `text`

</details>

<details>
<summary><code>&lt;talos-expanding-picker&gt;</code> Options that open to a preview, then one is chosen.</summary>

Options that open to a preview, then one is chosen: an accordion of options where each panel holds the option's preview and a choose button; form-associated.

Import: `@j_shelfwood/talos-ui/wc/talos-expanding-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the chosen option's value (reflects); absent = none chosen. |
| `label` | string |  | accessible name of the group. |
| `choose-label` | string | `Choose` | the choose button text. |
| `disabled` | boolean |  | headers still open (preview), nothing can be chosen. |
| `required` | boolean |  | no choice is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |
| `static` | boolean |  | panels open without the height transition (as under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.open: string`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`
- `talos:open`: `CustomEvent<{ value }>`

Parts: `choose`, `group`, `header`, `mark`, `option`, `panel`

</details>

<details>
<summary><code>&lt;talos-file-upload&gt;</code> Upload files or pictures.</summary>

Upload files or pictures: a drop zone with a browse button, and the chosen files listed with their size and a remove button; form-associated, so the files submit with the form.

Import: `@j_shelfwood/talos-ui/wc/talos-file-upload`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `accept` | string |  | as on <input type=file>: `.ext`, `type/*`, `type/subtype`, comma-separated. |
| `multiple` | boolean |  | keep several files. |
| `max-size` | number |  | largest file in bytes. |
| `label` | string |  | accessible name of the zone and the button text's context. |
| `button-label` | string | `Browse` | the button text. |
| `disabled` | boolean |  | no drop, no browse, no remove. |
| `required` | boolean |  | no file is invalid (valueMissing) |
| `name` | string |  | form field name; one entry per file. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string[]`: Only clearing is possible: a script cannot choose files for the user.
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.files: File[]` (read-only): The chosen files, in the order they were added.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `clear(): void`: Remove every file (no change event: not a user action).

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ files, rejected }>`

Parts: `button`, `file`, `file-name`, `file-size`, `list`, `prompt`, `remove`, `status`, `zone`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-filter-toolbar&gt;</code> Narrow a list with filters.</summary>

Narrow a list with filters. It wires server-rendered markup: a `.talos-toolbar` of `.talos-chip` filter toggles (each with its count in `__meta`), a summary of the active filters and a clear-all button.

Import: `@j_shelfwood/talos-ui/wc/talos-filter-toolbar`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the active filters, comma-separated in markup order (reflects); absent at first connect = the chips marked aria-pressed="true". |
| `label` | string | `Filters` | accessible name of the group. |
| `summary` | string | `{count} active: {filters}` | summary template; `{count}` and `{filters}` are filled. |
| `empty-label` | string | `No filters` | summary with no filter on. |
| `disabled` | boolean |  | filters and clear do nothing. |
| `name` | string |  | form field name: one `name=filter` entry per active filter. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.values: string[]`: The active filters in markup order; unknown names in `value` are dropped.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `clear(): void`: Release every filter, announce it and move focus to the first filter.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, values }>`

</details>

<details>
<summary><code>&lt;talos-flow&gt;</code> An edge/connection that shows THROUGHPUT as motion.</summary>

An edge/connection that shows THROUGHPUT as motion. A dashed stroke travels along the path; its speed is bound to `rate`, so the animation is the flow, not a decorative shimmer (PHILOSOPHY.md principle 3). Zero rate = no motion = nothing flowing. This is the link primitive for pipeline diagrams.

Import: `@j_shelfwood/talos-ui/wc/talos-flow`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `rate` | number (0..max, step 1) | `0` | throughput; 0 = idle (no motion) |
| `max` | number (1..1000, step 1) | `100` | rate at which speed saturates. |
| `warn` | number (0..max, step 1) |  | band thresholds on rate. |
| `crit` | number (0..max, step 1) |  | band thresholds on rate. |
| `invert` | boolean |  | low = bad (band trips as rate FALLS) |
| `x1` | number | `4` | endpoints in viewBox units. Default: a horizontal line. |
| `y1` | number |  | endpoints in viewBox units. Default: a horizontal line. |
| `x2` | number |  | endpoints in viewBox units. Default: a horizontal line. |
| `y2` | number |  | endpoints in viewBox units. Default: a horizontal line. |
| `curve` | number (-100..100, step 5) | `0` | bow height for a curved path, px. |
| `reverse` | boolean |  | reverse travel direction. |
| `width` | number (20..800, step 10) | `200` | viewBox px. |
| `height` | number (20..800, step 10) | `40` | viewBox px. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `label` | string |  | accessible name. |

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `base`, `chevrons`, `cue`, `dash`, `svg`

</details>

<details>
<summary><code>&lt;talos-gallery&gt;</code> Browse a set of pictures.</summary>

Browse a set of pictures: a grid of thumbnails, each opening the set in <talos-picture-viewer> at that picture, with the arrow keys moving between pictures in the grid and in the viewer.

Import: `@j_shelfwood/talos-ui/wc/talos-gallery`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string |  | accessible name of the grid. |
| `min` | string | `9rem` | minimum thumbnail width, a CSS length. |
| `ratio` | string | `1` | thumbnail aspect ratio. |
| `max-zoom` | number (1..10, step 0.5) | `4` | zoom ceiling, passed to the viewer. |

Properties:

- `.pictures: ViewerItem[]` (read-only): What the viewer shows, one entry per thumbnail.

Methods:

- `open(index: number): void`
- `close(): void`

Parts: `grid`, `viewer`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-gauge&gt;</code> A radial gauge that renders a VALUE'S MEANING, not a value.</summary>

Import: `@j_shelfwood/talos-ui/wc/talos-gauge`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | current value; missing or non-numeric reads "—" (no data), needle parked at min, no band. |
| `min` | number (-1000..1000, step 1) | `0` | domain range. |
| `max` | number (-1000..1000, step 1) | `100` | domain range. |
| `warn` | number (min..max, step 1) |  | value at/after which band = warning. |
| `crit` | number (min..max, step 1) |  | value at/after which band = critical. |
| `invert` | boolean |  | low = bad: the band trips as the value falls. |
| `label` | string |  | caption under the readout. |
| `unit` | string |  | appended to the readout (e.g. "%") |
| `sweep` | number (180..300, step 10) | `240` | arc sweep in degrees. |
| `size` | number (48..320, step 8) | `160` | px square. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) | `320` | tween time in ms; 0 snaps. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `dial`, `hub`, `needle`, `readout`, `svg`, `track`, `value-arc`

</details>

<details>
<summary><code>&lt;talos-groundtrack&gt;</code> An equirectangular world strip showing where a constellation IS.</summary>

An equirectangular world strip showing where a constellation IS: sub-satellite points (the spot directly beneath each sat), the sinusoidal ground tracks an inclined orbit traces, and ground-station gateways that brighten when a satellite is in view. Position is bound to each satellite's orbital state, so the map is a live instrument, not a backdrop — watch the dots march west-to-east and the gateways light as the fleet passes over (PHILOSOPHY.md — motion is telemetry; a frozen frame loses the pass).

Import: `@j_shelfwood/talos-ui/wc/talos-groundtrack`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `inclination` | number (0..90, step 1) | `53` | orbit inclination in degrees for the track lines. |
| `tracks` | number (0..24, step 1) | `6` | number of reference track sinusoids, 0..MAX_TRACKS. |
| `label` | string |  | accessible label. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.sats: GroundSat[]`
- `.gateways: Gateway[]`

Parts: `canvas`

</details>

<details>
<summary><code>&lt;talos-highlight&gt;</code> One highlight box that slides between the items of a list or tab row.</summary>

One highlight box that slides between the items of a list or tab row: to the item under the pointer or with focus, and back to the selected item when both leave. Wrap the row; the items stay as they are.

Import: `@j_shelfwood/talos-ui/wc/talos-highlight`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `items` | string |  | CSS selector for the items (scoped to the element) |
| `static` | boolean |  | no slide: the box jumps to each item. Read on render, not observed: set it before the element connects. |

</details>

<details>
<summary><code>&lt;talos-histogram&gt;</code> The DISTRIBUTION of one value across many units.</summary>

The DISTRIBUTION of one value across many units. Where a gauge shows one aggregate and a matrix shows every unit's identity, a histogram shows the *shape* of the population: how battery state-of-charge is spread across a whole shell, how latency is distributed across gateways, where the mass sits and where the tail is. Bar height = how many units fall in that bucket; bar colour = the health band of that bucket's value range. So a cohort of satellites sliding into eclipse appears as a bump migrating toward the red end — the motion of the distribution IS the telemetry (PHILOSOPHY.md).

Import: `@j_shelfwood/talos-ui/wc/talos-histogram`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `bins` | number (4..128, step 1) | `24` | number of buckets, 1..MAX_BINS. |
| `min` | number (-1000..1000, step 1) | `0` | value range to bucket across. |
| `max` | number (-1000..1000, step 1) | `100` | value range to bucket across. |
| `warn` | number (min..max, step 1) |  | band thresholds for bar colour. |
| `crit` | number (min..max, step 1) |  | band thresholds for bar colour. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | accessible label. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | bars jump to new heights, no tween. |
| `duration` | number (0..2000, step 50) |  | bar tween in ms. Default: --talos-dur-mid. |

Properties:

- `.values: ArrayLike<number>`

Parts: `bars`, `svg`

</details>

<details>
<summary><code>&lt;talos-hold&gt;</code> Confirm a serious action by holding the button down.</summary>

Confirm a serious action by holding the button down. Pressing starts a fill across the button; holding for `duration` fires talos:confirm, letting go earlier cancels and the fill drops back. Space or Enter held down does the same from the keyboard. A plain click or tap does nothing but announce the hint, and the button's native activation (a form submit) is suppressed, so the action can only happen through the hold.

Import: `@j_shelfwood/talos-ui/wc/talos-hold`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `duration` | number (200..5000, step 100) | `1500` | ms to hold. |
| `hint` | string | `Press and hold to confirm` | announced on a click without a hold, and the description. |
| `done-label` | string | `Confirmed` | label and announcement after the hold. |
| `reset` | number (0..10000, step 250) | `2000` | ms before done returns to idle; 0 keeps it. Read on render, not observed: set it before the element connects. |

Properties:

- `.state: HoldState` (read-only)

Events:

- `talos:cancel`: `CustomEvent<{ progress }>`
- `talos:confirm`: `CustomEvent<{ duration }>`

</details>

<details>
<summary><code>&lt;talos-horizon&gt;</code> Many trends in little space (a horizon chart).</summary>

Many trends in little space (a horizon chart). Each series is one short row; its area is cut into `bands` equal slices of the value range and the slices are folded on top of each other, so a row a fifth the height of a line chart keeps the full resolution. Darker means higher: each folded slice adds a layer of ink.

Import: `@j_shelfwood/talos-ui/wc/talos-horizon`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `bands` | number (1..6, step 1) | `3` | folds per sign. |
| `max` | number (1..1000, step 1) |  | the value one full stack of folds reaches. Default: auto. |
| `row-height` | number (12..96, step 2) | `24` | px per row. |
| `x-type` | "number" \| "time" | `number` | x as numbers, or as epoch ms or dates. |
| `width` | number (120..1200, step 20) | `480` | viewBox width in px. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to values. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ChartSeriesInput[] | null`: One row per series.
- `.x: ArrayLike<unknown> | undefined`: Shared x for `values` series.

Events:

- `talos:hover`: `CustomEvent<{ index, x, values }>`

Parts: `axis`, `caption`, `plot`, `reading-line`, `rows`, `scale`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-icon&gt;</code> One glyph of the talos icon set (`@j_shelfwood/talos-ui/icons`) in a shadow root.</summary>

One glyph of the talos icon set (`@j_shelfwood/talos-ui/icons`) in a shadow root. It sizes with the text (1em) and paints in `currentColor`, so it sits in a button or a heading without styling.

Import: `@j_shelfwood/talos-ui/wc/talos-icon`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `name` | "close" \| "check" \| "plus" \| "minus" \| "chevron-up" \| "chevron-down" \| "chevron-left" \| "chevron-right" \| "arrow-up" \| "arrow-down" \| "arrow-left" \| "arrow-right" \| "menu" \| "more" \| "search" \| "filter" \| "copy" \| "download" \| "upload" \| "external" \| "link" \| "info" \| "warning" \| "alert" \| "trash" \| "edit" \| "refresh" \| "settings" \| "eye" \| "eye-off" \| "lock" \| "user" \| "home" \| "bell" \| "calendar" \| "clock" \| "play" \| "pause" \| "sun" \| "moon" |  | an icon of the set (ICON_NAMES); an unknown name renders nothing. |
| `label` | string |  | accessible name; without one the icon is decorative (aria-hidden) |
| `size` | string | `1em` | edge as a CSS length or px number. |

Parts: `svg`

</details>

<details>
<summary><code>&lt;talos-journey&gt;</code> A shipment's journey.</summary>

A shipment's journey: its stages in order with the time each was reached (or is planned), where it is now, and how far along the current leg it has come. The stepper vocabulary of `.talos-steps` (done, current, pending; a held stage in its band) with timestamps and a position marker, horizontal or as a vertical timeline.

Import: `@j_shelfwood/talos-ui/wc/talos-journey`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `current` | number | `0` | index of the stage reached, 0-based. Default: the last stage with a past `at`, else 0. |
| `progress` | number (0..1, step 0.05) | `0` | 0..1 along the current leg. |
| `orientation` | "horizontal" \| "vertical" | `horizontal` | stage direction. |
| `label` | string |  | caption and accessible name. |
| `locale` | string |  | date and time formatting. |
| `time-zone` | string | `the viewer's` | IANA zone the times are shown in. |
| `static` | boolean |  | no pulse on the current stage (also under reduced motion) |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.stages: JourneyStage[]`
- `.current: number` (read-only): The stage reached: `current`, else the last stage whose time has passed, else the first.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `label`, `leg`, `list`, `marker`, `node`, `note`, `place`, `stage`, `time`

</details>

<details>
<summary><code>&lt;talos-led&gt;</code> A single status light.</summary>

A single status light. The smallest instrument: one dot whose COLOUR is a state and whose PULSE means "live". The honest replacement for a hand-coloured `<span>` status dot — here the colour is bound, not decorative.

Import: `@j_shelfwood/talos-ui/wc/talos-led`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (0..100, step 1) |  | numeric reading; banded by warn/crit. |
| `warn` | number (0..100, step 1) |  | band thresholds on `value`. |
| `crit` | number (0..100, step 1) |  | band thresholds on `value`. |
| `invert` | boolean |  | low = bad (band trips as value FALLS) |
| `live` | boolean |  | pulse to signal an actively-reporting channel. |
| `label` | string |  | accessible label / state caption. |
| `size` | number (4..48, step 1) | `10` | px diameter. |
| `state` | "ok" \| "warn" \| "crit" \| "idle" \| "nominal" \| "warning" \| "critical" \| "0" \| "1" \| "2" \| "live" \| "loading" \| "stale" \| "offline" \| "unknown" |  | the severity word, or a data state (state.ts); with no `state` and no `value` the light reads idle, data-state unknown. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `dot`

</details>

<details>
<summary><code>&lt;talos-load-more&gt;</code> A button that loads the next page of a list.</summary>

A button that loads the next page of a list. A press dispatches `talos:action`; the listener appends the items and hands the promise to `detail.waitUntil`. While it runs the button reads busy-label ("Loading"); when it settles focus moves to the first new item and the number of new items is announced. Built on <talos-action>.

Import: `@j_shelfwood/talos-ui/wc/talos-load-more`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `state` | "idle" \| "busy" \| "done" \| "failed" | `idle` | the phase shown; reflects, set it to drive the element. |
| `busy-label` | string | `Loading` | label while loading. |
| `done-label` | string | `Done` | label after the last page loads. Default: the idle label. |
| `failed-label` | string | `Failed` | label after a failed load. |
| `auto` | boolean |  | load on scroll into view. |
| `complete` | boolean |  | nothing more to load. |
| `margin` | string |  | auto mode: how far before the viewport edge it loads (rootMargin, default "200px") |
| `for` | string |  | id of the list the items are appended to. Default: the previous sibling. Read on render, not observed: set it before the element connects. |
| `added-label` | string | `{count} more loaded` | announced after a load, `{count}` filled. Read on render, not observed: set it before the element connects. |
| `reset` | number (0..10000, step 250) | `2000` | as <talos-action>. Read on render, not observed: set it before the element connects. |
| `static` | boolean |  | no spin or fill transition. Read on render, not observed: set it before the element connects. |

Properties:

- `.state: ActionState`
- `.list: Element | null` (read-only): The list new items are appended to.
- `.complete: boolean`

Methods:

- `run(): void`

Events:

- `talos:load`: `CustomEvent<{ count, first }>`

</details>

<details>
<summary><code>&lt;talos-matrix&gt;</code> A dense N×M cell grid where each cell's COLOUR is a banded value.</summary>

A dense N×M cell grid where each cell's COLOUR is a banded value. The honest form for "the health of many homogeneous units at a glance": a satellite shell (planes × slots), a disk array, a rack of nodes, a sensor wall. Each cell is one unit; its colour is that unit's band (nominal / warning / critical), so the whole field reads as one picture — where the trouble is, and how much of it (PHILOSOPHY.md, principle 4: density is a feature, the colour does semantic work).

Import: `@j_shelfwood/talos-ui/wc/talos-matrix`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `cols` | number (1..128, step 1) | `72` | grid dimensions, 1..MAX_COLS / MAX_ROWS. |
| `rows` | number (1..128, step 1) | `22` | grid dimensions, 1..MAX_COLS / MAX_ROWS. |
| `warn` | number (0..100, step 1) | `70` | band thresholds on each cell value. |
| `crit` | number (0..100, step 1) | `90` | band thresholds on each cell value. |
| `invert` | boolean |  | low = bad. |
| `terminator` | number (0..1, step 0.01) | `0` | shadow-band centre, 0..1. |
| `terminator-width` | number (0.05..1, step 0.05) | `0.35` | shadow-band width fraction. |
| `gap` | number (0..8, step 1) | `1` | px gap between cells. |
| `label` | string |  | accessible label. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |

Properties:

- `.cells: ArrayLike<number>`: Imperative data API — set the cell values (row-major, length cols×rows).
- `.highlight: { col?: number; index?: number } | null`: Highlight a plane (a whole column, `{col}`) or a single cell (`{index}`), drawn as an outline over the grid — the selection an operator drilled into. Set null to clear. Selection is state (PHILOSOPHY.md), so the outline is bound to a real choice, not decoration.

Events:

- `talos:cell`: `CustomEvent<{ col, row, index }>`

Parts: `canvas`

</details>

<details>
<summary><code>&lt;talos-menu-button&gt;</code> A WAI-ARIA APG Menu Button over server-rendered light DOM: a trigger button and a `.talos-menu` of items.</summary>

A WAI-ARIA APG Menu Button over server-rendered light DOM: a trigger button and a `.talos-menu` of items. Works from Blade, Livewire and plain HTML; the element only adds roles, keys and placement.

Import: `@j_shelfwood/talos-ui/wc/talos-menu-button`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `open` | boolean |  | present while shown; set or remove it to show or hide (reflects) |
| `placement` | "bottom-start" \| "bottom-end" \| "top-start" \| "top-end" \| "start" \| "end" | `bottom-start` | where the menu opens. |
| `static` | boolean |  | no open/close transition (as under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.open: boolean`
- `.trigger: HTMLElement | null` (read-only): The trigger button, or null before the markup has one.
- `.menu: HTMLElement | null` (read-only): The menu element, or null before the markup has one.

Events:

- `talos:close`: `CustomEvent<{ trigger }>`
- `talos:open`: `CustomEvent<{ trigger }>`
- `talos:select`: `CustomEvent<MenuSelectDetail>`

</details>

<details>
<summary><code>&lt;talos-meter&gt;</code> A linear level/threshold meter.</summary>

A linear level/threshold meter. The horizontal analog of <talos-gauge>: fill length is the value, fill colour is the band, and tick marks sit at the warn/crit boundaries so the thresholds are visible on the scale itself (form encodes function — the breakpoints are part of the instrument, not hidden in config).

Import: `@j_shelfwood/talos-ui/wc/talos-meter`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | current value; missing or non-numeric reads "—" (no data), bar empty at min, no band. |
| `min` | number (-1000..1000, step 1) | `0` | domain. |
| `max` | number (-1000..1000, step 1) | `100` | domain. |
| `warn` | number (min..max, step 1) |  | band thresholds; also drawn as ticks. |
| `crit` | number (min..max, step 1) |  | band thresholds; also drawn as ticks. |
| `invert` | boolean |  | low = bad: the band trips as the value falls. |
| `label` | string |  | caption above the bar. |
| `unit` | string |  | appended to the readout. |
| `width` | number (60..600, step 10) | `200` | px; height tracks via --_h; ignored with `compact`, which fills its container or --talos-meter-w. |
| `ticks` | boolean \| "off" |  | warn/crit tick marks: on when warn/crit are set; ticks="off" suppresses them. |
| `compact` | boolean |  | bare micro-bar, no caption/readout chrome. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) | `320` | tween time in ms; 0 snaps. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `fill`, `rail`, `readout`, `ticks`

</details>

<details>
<summary><code>&lt;talos-money-input&gt;</code> An amount of money.</summary>

An amount of money. The field shows the amount grouped and to the currency's minor unit in the element's locale ("1,234.50"), with the currency symbol on the side the locale writes it; the form submits the raw number ("1234.5"). Typing, committing and the keyboard are those of <talos-number-field>: Up / Down nudge by `step` (default 1), Enter commits, Esc reverts; the stepper buttons show only when `step` is set.

Import: `@j_shelfwood/talos-ui/wc/talos-money-input`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | the number, a plain decimal ("12.5"); absent or blank is no value (reflects) |
| `min` | number (-100000..100000, step 1) |  | bounds; absent is unbounded. |
| `max` | number (-100000..100000, step 1) |  | bounds; absent is unbounded. |
| `step` | number (0.01..1000, step 0.01) | `1` | nudge size, > 0; set, it shows the stepper buttons. |
| `precision` | number (0..6, step 1) |  | fraction digits. Default: the currency's minor unit. |
| `locale` | string |  | BCP 47 tag for display, symbol side and typed text. Default: nearest lang. |
| `currency` | string | `EUR` | ISO 4217 code. |
| `label` | string |  | accessible name of the input. |
| `placeholder` | string |  | text shown while empty. |
| `disabled` | boolean |  | no typing or stepping; not submitted. |
| `readonly` | boolean |  | shown and submitted, not editable. |
| `required` | boolean |  | an empty value is invalid (valueMissing) |
| `decrement-label` | string | `Decrease` | decrement button name. |
| `increment-label` | string | `Increase` | increment button name. |
| `required-message` | string | `Enter a number.` | validation message when required and empty. |
| `aria-invalid` | string |  | "true" draws the danger edge (server-side validation) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.valueAsNumber: number`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `stepUp(n?): void`
- `stepDown(n?): void`

</details>

<details>
<summary><code>&lt;talos-motion-switch&gt;</code> The page-wide motion switch.</summary>

The page-wide motion switch. Off sets `data-talos-motion="off"` on <html> through `@j_shelfwood/talos-ui/motion`, which stills every talos element, the light-DOM CSS motion and the ambient cursor; the choice persists. While the system asks for reduced motion, or the speed guard holds a slow device still, the switch shows Off and is disabled, with the reason as its title.

Import: `@j_shelfwood/talos-ui/wc/talos-motion-switch`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string | `Motion` | visible label and accessible name. Read on render, not observed: set it before the element connects. |

Properties:

- `.checked: boolean` (read-only): Whether the switch shows the setting as on.

</details>

<details>
<summary><code>&lt;talos-multiples&gt;</code> A grid of small charts, one per series, on one shared scale.</summary>

A grid of small charts, one per series, on one shared scale. Small multiples answer "which of these is different?": because every cell uses the same y domain and the same x range, a taller line is a bigger number and a later rise is a later time, read across the grid at a glance. One reading line moves through every cell at once.

Import: `@j_shelfwood/talos-ui/wc/talos-multiples`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `columns` | number (1..8, step 1) |  | cells per row. Default: auto-fill. |
| `scale` | "shared" \| "independent" | `shared` | one y domain for every cell, or one per cell. |
| `min` | number (0..100, step 1) |  | the shared y domain. Default: auto, nice. |
| `max` | number (0..100, step 1) |  | the shared y domain. Default: auto, nice. |
| `kind` | "line" \| "area" | `line` | chart kind of each cell. |
| `warn` | number (min..max, step 1) |  | band thresholds on each cell's current reading. |
| `crit` | number (min..max, step 1) |  | band thresholds on each cell's current reading. |
| `invert` | boolean |  | low = bad. |
| `x-type` | "number" \| "time" | `number` | x as numbers, or as epoch ms or dates. |
| `height` | number (24..200, step 4) | `48` | cell chart height in px. |
| `label` | string |  | caption of the whole grid. |
| `unit` | string |  | appended to each reading. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ChartSeriesInput[] | null`: One cell per series.
- `.x: ArrayLike<unknown> | undefined`: Shared x for `values` series.

Events:

- `talos:hover`: `CustomEvent<{ index, x, values }>`

Parts: `caption`, `cell`, `cell-value`, `grid`, `scale`

</details>

<details>
<summary><code>&lt;talos-notch&gt;</code> Declarative edge cut-out.</summary>

Declarative edge cut-out. Pure data carrier — its parent <talos-panel> reads toSegment() to build the outline.

Import: `@j_shelfwood/talos-ui/wc/talos-notch`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `edge` | "top" \| "right" \| "bottom" \| "left" |  | the edge cut; any other value draws no notch. |
| `width` | number (8..200, step 4) | `60` | notch length along the edge in px; 0 or less draws none. |
| `depth` | number (2..64, step 2) | `20` | notch depth into the panel in px; 0 or less draws none. |

Methods:

- `toSegment(): Segment | null`

</details>

<details>
<summary><code>&lt;talos-number-field&gt;</code> A number you type or nudge (WAI-ARIA APG Spinbutton).</summary>

A number you type or nudge (WAI-ARIA APG Spinbutton). A text input with a decrement and an increment button on either side; the buttons step once on press and repeat while held. The typed text is read in the element's locale and committed on Enter or blur, clamped to [min, max]; a nudge also snaps to the step grid that starts at `min` (else 0).

Import: `@j_shelfwood/talos-ui/wc/talos-number-field`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | the number, a plain decimal ("12.5"); absent or blank is no value (reflects) |
| `min` | number (-1000..1000, step 1) |  | bounds; absent is unbounded. |
| `max` | number (-1000..1000, step 1) |  | bounds; absent is unbounded. |
| `step` | number (0.01..100, step 0.01) | `1` | nudge size, > 0. |
| `precision` | number (0..6, step 1) |  | fraction digits shown and kept. Default: the step's digits. |
| `locale` | string |  | BCP 47 tag for display and typed text. Default: nearest lang. |
| `label` | string |  | accessible name of the input. |
| `placeholder` | string |  | text shown while empty. |
| `disabled` | boolean |  | no typing or stepping; not submitted. |
| `readonly` | boolean |  | shown and submitted, not editable. |
| `required` | boolean |  | an empty value is invalid (valueMissing) |
| `decrement-label` | string | `Decrease` | decrement button name. |
| `increment-label` | string | `Increase` | increment button name. |
| `required-message` | string | `Enter a number.` | validation message when required and empty. |
| `aria-invalid` | "true" \| "false" |  | "true" draws the danger edge (server-side validation) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.valueAsNumber: number`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `stepUp(n?): void`
- `stepDown(n?): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `affix`, `decrement`, `field`, `increment`, `input`

</details>

<details>
<summary><code>&lt;talos-number-pad&gt;</code> A keypad for entering a quantity by touch: digits 0-9, clear and enter, under a readout of the number so far.</summary>

A keypad for entering a quantity by touch: digits 0-9, clear and enter, under a readout of the number so far. Each key press changes the value; Enter announces it as done with `talos:submit`.

Import: `@j_shelfwood/talos-ui/wc/talos-number-pad`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the number entered, a whole number ≥ 0 (reflects) |
| `max` | number (1..999999, step 1) |  | largest number accepted. |
| `max-length` | number (1..15, step 1) | `6` | most digits, 1-15. |
| `label` | string | `Number pad` | accessible name of the pad. |
| `placeholder` | string | `0` | readout text while empty. |
| `locale` | string |  | BCP 47 tag for the readout's grouping. Default: nearest lang. |
| `clear-label` | string | `Clear` | clear key name. |
| `enter-label` | string | `Enter` | enter key name. |
| `disabled` | boolean |  | no input; not submitted. |
| `required` | boolean |  | empty is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.valueAsNumber: number`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`
- `talos:submit`: `CustomEvent<{ value }>`

Parts: `key`, `keys`, `readout`

</details>

<details>
<summary><code>&lt;talos-odometer&gt;</code> A rolling big-number total where the DIGIT MOTION is the throughput.</summary>

A rolling big-number total where the DIGIT MOTION is the throughput. A large running counter that ticks up: requests served, bytes transferred, uptime seconds, events processed.

Import: `@j_shelfwood/talos-ui/wc/talos-odometer`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number |  | current total; missing or non-numeric reads "—" (no data) |
| `digits` | number (0..12, step 1) | `0` | minimum digit count, zero-padded; else natural. |
| `group` | boolean |  | if present, insert thousands separators. |
| `label` | string |  | caption above the counter. |
| `unit` | string |  | suffix after the number. |
| `duration` | number (0..2000, step 50) | `400` | roll duration in ms. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Methods:

- `set(value: number): void`: Imperative setter.

Parts: `caption`, `readout`, `unit`

</details>

<details>
<summary><code>&lt;talos-one-time-code&gt;</code> A code sent to the user (SMS, mail, authenticator), entered in N single-character cells.</summary>

A code sent to the user (SMS, mail, authenticator), entered in N single-character cells. Typing a character fills the cell and moves on; a paste, or the platform's one-time-code autofill, fills every cell from the focused one; Backspace clears and steps back. The first cell carries `autocomplete="one-time-code"`, so iOS and Android offer the code.

Import: `@j_shelfwood/talos-ui/wc/talos-one-time-code`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the code typed so far (reflects) |
| `length` | number (1..12, step 1) | `6` | number of cells, 1-12. |
| `mode` | "numeric" \| "alphanumeric" | `numeric` | accepted characters; alphanumeric is upper-cased. |
| `label` | string | `One-time code` | accessible name of the group. |
| `cell-label` | string | `Character {n} of {total}` | each cell's name; {n} and {total}. |
| `disabled` | boolean |  | no input; not submitted. |
| `required` | boolean |  | an incomplete code is invalid. |
| `required-message` | string | `Enter the full code.` | validation message when required and incomplete. |
| `aria-invalid` | "true" \| "false" |  | "true" marks every cell invalid (a wrong code from the server) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.length: number` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`: Focus the first empty cell, or the last one when the code is full.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, complete }>`
- `talos:complete`: `CustomEvent<{ value }>`

Parts: `cell`, `cells`

</details>

<details>
<summary><code>&lt;talos-orbital&gt;</code> A radial system instrument.</summary>

A radial system instrument. A central core with nodes on concentric rings. Every visual property and every motion is bound to live state (PHILOSOPHY.md — form encodes function):

Import: `@j_shelfwood/talos-ui/wc/talos-orbital`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `rings` | number (1..8, step 1) | `3` | number of concentric rings, 1..MAX_RINGS. |
| `warn` | number (0..100, step 1) | `70` | band thresholds on node.value. |
| `crit` | number (0..100, step 1) | `90` | band thresholds on node.value. |
| `size` | number (200..960, step 20) | `520` | intrinsic size in px; host width is min(100%, size), square; CSS width overrides. |
| ~~`core-label`~~ | string |  | deprecated alias of `label` (warns once) |
| `core-sub` | string |  | sub-line in the core. Default: counts. |
| `selected` | string |  | id of the selected node. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `label` | string | `CORE` | text in the core, part="caption". |
| `invert` | boolean |  | low = bad: bands trip as value FALLS to warn/crit. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |

Properties:

- `.nodes: OrbitalNode[]`: Set the live node set. Nodes are keyed by `id`: a persisting node keeps its element, angle and transitions; new nodes enter, missing nodes exit.
- `.selected: string | null`: The selected node id, or null. Reflects the `selected` attribute.
- `.running: boolean` (read-only): Whether the animation loop is currently scheduled (for diagnostics/tests).

Methods:

- `update(): void`: Re-read node fields after mutating them in place.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`
- `talos:hover`: `CustomEvent<OrbitalEventDetail>`
- `talos:select`: `CustomEvent<OrbitalEventDetail>`

Parts: `tooltip`

</details>

<details>
<summary><code>&lt;talos-palette&gt;</code> The colours in a picture.</summary>

The colours in a picture: samples the image on a small canvas, finds its dominant colours (median cut, palette.ts) and lists them as swatches with their hex value and share; a press on a swatch copies its hex to the clipboard.

Import: `@j_shelfwood/talos-ui/wc/talos-palette`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `src` | string |  | image URL. |
| `for` | string |  | id of an <img> to read. |
| `count` | number (1..12, step 1) | `5` | colours to find, 1..MAX_COLORS. |
| `label` | string | `Palette` | accessible name of the list. |
| `format` | "hex" \| "rgb" | `hex` | swatch text. |
| `locale` | string |  | share percentages (format.ts) |

Properties:

- `.colors: PaletteColor[]`

Methods:

- `analyze(img: CanvasImageSource & { width: number; height: number }): PaletteColor[]`: Read the colours of a decoded image now (the element's own loader calls this).

Events:

- `talos:error`: `CustomEvent<{ message }>`
- `talos:load`: `CustomEvent<{ colors }>`
- `talos:select`: `CustomEvent<{ hex }>`

Parts: `bar`, `chip`, `hex`, `list`, `live`, `share`, `status`, `swatch`

</details>

<details>
<summary><code>&lt;talos-panel&gt;</code> Chamfered/notched panel rendered as an SVG outline, with slotted content on top.</summary>

Chamfered/notched panel rendered as an SVG outline, with slotted content on top. Monochrome: hairline white-on-black border, dark fill. No glow, no neon. Shape composes from child <talos-corner> / <talos-notch> decorators.

Import: `@j_shelfwood/talos-ui/wc/talos-panel`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `panel-width` | number (40..1200, step 10) | `400` | viewBox dimensions. |
| `panel-height` | number (40..1200, step 10) | `200` | viewBox dimensions. |
| `fill` | string | `var(--talos-hud-fill)` | panel fill color. |
| `edge` | string | `var(--talos-hud-edge)` | border color. |
| `stroke-width` | number (0..6, step 0.5) | `1` | border width px. |
| `animate` | boolean |  | if present, stroke-draws the outline once: on first render, or when the attribute is added later. |
| `static` | boolean |  | no stroke-draw (the outline is drawn at once) |
| `duration` | number (0..2000, step 50) | `800` | stroke-draw ms; `animation-duration` is the deprecated alias (warns once) |
| ~~`animation-duration`~~ | string |  | Deprecated alias of `duration`. |

Parts: `outline`, `svg`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-password-field&gt;</code> A password input with a reveal toggle, a Caps Lock hint and an optional strength meter.</summary>

A password input with a reveal toggle, a Caps Lock hint and an optional strength meter. The input stays a light-DOM native `<input type="password">` (styled by `.talos-input`), so password managers, autofill and the form see a plain field: the element adds controls around it and holds no value of its own. Without a child input it creates one, copying `name`, `autocomplete`, `required`, `minlength` and `placeholder`.

Import: `@j_shelfwood/talos-ui/wc/talos-password-field`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `strength` | boolean |  | show the strength meter under the input. |
| `show-label` | string | `Show password` | reveal button name while hidden. |
| `hide-label` | string | `Hide password` | reveal button name while shown. |
| `caps-label` | string | `Caps Lock is on` | Caps Lock hint text. |
| `strength-labels` | string | `Very weak,Weak,Fair,Good,Strong` | comma list of five words for scores 0-4. |

Properties:

- `.input: HTMLInputElement | null` (read-only)
- `.revealed: boolean`
- `.score: number` (read-only)

Events:

- `talos:change`: `CustomEvent<{ revealed }>`

Parts: `bar`, `caps`, `reveal`, `strength`, `word`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-percentile&gt;</code> The canonical ops summary of a value's SPREAD across a population or time-window.</summary>

The canonical ops summary of a value's SPREAD across a population or time-window. Where <talos-histogram> draws the distribution's full SHAPE, this draws what latency dashboards actually live on: the five- number summary as markers on a horizontal scale. p50/p90/p99 (and optionally p25/p75/p05) of a live metric, read at a glance. It is a box-plot in HUD clothing — the box is the body of the distribution (p25→p75), the whiskers reach toward the percentile tail, and the labelled percentile lines are the ones an SRE quotes in an incident.

Import: `@j_shelfwood/talos-ui/wc/talos-percentile`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `p05` | number (min..max, step 1) |  | low whisker end. |
| `p25` | number (min..max, step 1) |  | interquartile box bounds. |
| `p50` | number (min..max, step 1) |  | the canonical percentiles (median, tail, far tail) |
| `p75` | number (min..max, step 1) |  | interquartile box bounds. |
| `p90` | number (min..max, step 1) |  | the canonical percentiles (median, tail, far tail) |
| `p99` | number (min..max, step 1) |  | the canonical percentiles (median, tail, far tail) |
| `min` | number (0..1000, step 1) |  | scale domain; auto-fit to percentiles when absent. |
| `max` | number (0..1000, step 1) |  | scale domain; auto-fit to percentiles when absent. |
| `warn` | number (min..max, step 1) |  | band thresholds, applied to p99 by default. |
| `crit` | number (min..max, step 1) |  | band thresholds, applied to p99 by default. |
| `invert` | boolean |  | low = bad: the band trips as the value falls. |
| `label` | string |  | caption above the rail. |
| `unit` | string |  | appended to the percentile labels. |
| `width` | number (120..800, step 10) | `240` | px. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) |  | marker tween in ms; absent: the shared ease. |

Properties:

- `.stats: PercentileStats | null`

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `box`, `caption`, `marks`, `rail`, `svg`, `whiskers`

</details>

<details>
<summary><code>&lt;talos-phone-number&gt;</code> A phone number as a country.</summary>

A phone number as a country (with its calling code) and a national number, submitted in E.164 form ("+31612345678"). The country is a native select, listed by name in the element's locale; the national number is typed freely. Typing or pasting an international number ("+44 20 7946 0000", "0044...") switches the country to match.

Import: `@j_shelfwood/talos-ui/wc/talos-phone-number`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the number in E.164 form; sets the country too (reflects) |
| `country` | string |  | ISO 3166-1 alpha-2 of the selected country (reflects) Default: the locale's region, else US. |
| `countries` | string |  | comma list of ISO codes to offer, in that order. Default: all. |
| `locale` | string |  | BCP 47 tag for the country names. Default: nearest lang. |
| `label` | string |  | accessible name of the number field. |
| `country-label` | string | `Country` | accessible name of the country select. |
| `placeholder` | string |  | text shown while the number is empty. |
| `disabled` | boolean |  | no editing; not submitted. |
| `required` | boolean |  | an empty number is invalid (valueMissing) |
| `required-message` | string | `Enter a phone number.` | validation message when required and empty. |
| `invalid-message` | string | `Enter a valid phone number.` | validation message for a number too short or too long, or from a country not in `countries`. |
| `aria-invalid` | "true" \| "false" |  | "true" draws the danger edge (server-side validation) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.country: string`
- `.national: string` (read-only): The national digits of the current value.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, country }>`

Parts: `country`, `field`, `input`

</details>

<details>
<summary><code>&lt;talos-picture&gt;</code> Keep a picture's shape before it loads.</summary>

Keep a picture's shape before it loads: a frame at the picture's aspect ratio holding a hatched placeholder, with the image fading in over it once it has loaded, so nothing on the page moves.

Import: `@j_shelfwood/talos-ui/wc/talos-picture`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `ratio` | string |  | aspect ratio of the frame. |
| `fit` | "cover" \| "contain" | `cover` | how the image fills the frame. |
| `static` | boolean |  | no fade: the image appears at once (also under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.loaded: boolean` (read-only): Whether the image has loaded.

Methods:

- `ratio(): number`: The frame's ratio: the attribute, else the img's own width/height, else square.

Events:

- `talos:error`: `CustomEvent`
- `talos:load`: `CustomEvent`

Parts: `fallback`, `frame`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-picture-viewer&gt;</code> View a picture large.</summary>

View a picture large: a lightbox on a native modal <dialog> (top layer, focus trap, Escape closes) with zoom and pan, and previous / next through a set of pictures.

Import: `@j_shelfwood/talos-ui/wc/talos-picture-viewer`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `src` | string |  | a single picture (when `.items` is not set) |
| `alt` | string |  | a single picture (when `.items` is not set) |
| `caption` | string |  | a single picture (when `.items` is not set) |
| `index` | number | `0` | the picture shown, 0-based (reflects) |
| `max-zoom` | number (1..10, step 0.5) | `4` | the zoom ceiling. |
| `label` | string |  | the dialog's accessible name. Default: the picture's alt. |
| `static` | boolean |  | zoom and pan jump instead of easing (also under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.items: ViewerItem[]`: The pictures to step through; null falls back to `src`/`alt`/`caption`.
- `.index: number`
- `.open: boolean` (read-only)
- `.zoom: number` (read-only)

Methods:

- `show(index?: number): void`: Open the viewer, on picture `index` when given. Nothing to show: stays closed.
- `close(): void`
- `next(): void`
- `prev(): void`
- `zoomTo(level: number, cx?, cy?): void`: Zoom to `level` (1 = fit, up to `max-zoom`), about the stage centre or the point (cx, cy) in stage px from its centre.

Events:

- `talos:close`: `CustomEvent`
- `talos:open`: `CustomEvent<{ index }>`
- `talos:select`: `CustomEvent<{ index }>`
- `talos:zoom`: `CustomEvent<{ zoom }>`

Parts: `bar`, `caption`, `close`, `counter`, `dialog`, `image`, `live`, `next`, `prev`, `stage`, `zoom-in`, `zoom-out`, `zoom-reset`

</details>

<details>
<summary><code>&lt;talos-pin&gt;</code> Pin an item to keep it.</summary>

Pin an item to keep it. A toggle button (`aria-pressed`) with a pin mark: hollow and tilted when loose, filled and upright when pinned. The state reads in a static frame (fill + edge), so nothing is lost under reduced motion.

Import: `@j_shelfwood/talos-ui/wc/talos-pin`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `pinned` | boolean |  | the item is pinned (flag, reflects) |
| `label` | string |  | accessible name of the button; without it the slot text names it, and with neither the name is "Pin". |
| `disabled` | boolean |  | no toggling. |
| `value` | string | `on` | submitted while pinned, as a checkbox does. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |
| `static` | boolean |  | no colour or tilt transition (as under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.pinned: boolean`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `toggle(): void`: Flip the pin as a user press does, and announce it.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ pinned, value }>`

Parts: `button`, `mark`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-plane&gt;</code> One orbital PLANE as the train it actually is.</summary>

One orbital PLANE as the train it actually is: the N satellites of a single plane spaced along their shared orbit track, each following the one ahead (the "constellation train"). This is the middle magnification between the whole-shell matrix and a single spacecraft — drill from a plane-column in the fleet grid into the satellites that column represents, seen as a line on their orbit, not an abstraction.

Import: `@j_shelfwood/talos-ui/wc/talos-plane`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `slots` | number (3..64, step 1) | `22` | satellites in the plane, 3..MAX_SLOTS. |
| `eclipse-from` | number (0..1, step 0.01) |  | shadow span start, 0..1. |
| `eclipse-to` | number (0..1, step 0.01) |  | shadow span end, 0..1. |
| ~~`plane-label`~~ | string |  | deprecated alias of `label` (warns once) |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `label` | string |  | short text label, part="caption". |

Properties:

- `.sats: TrackSat[]`

Events:

- `talos:sat`: `CustomEvent<{ slot }>`

Parts: `caption`, `svg`

</details>

<details>
<summary><code>&lt;talos-popover&gt;</code> An anchored detail panel: the inspector for whatever its trigger names (a chip, a row, a node).</summary>

An anchored detail panel: the inspector for whatever its trigger names (a chip, a row, a node). Content is light DOM, shown in a chamfered panel next to the trigger.

Import: `@j_shelfwood/talos-ui/wc/talos-popover`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `open` | boolean |  | present while shown; set or remove it to show or hide (reflects) |
| `anchor` | string |  | id of the trigger element. Default: previous element sibling. |
| `placement` | "bottom-start" \| "bottom-end" \| "top-start" \| "top-end" \| "start" \| "end" | `bottom-start` | where the popover opens. |
| `trigger` | "click" \| "hover" | `click` | what opens it. |
| `label` | string |  | accessible name when the content has no heading. |
| `delay` | number (0..2000, step 50) | `300` | hover open/close delay in ms; read at each hover. |
| `popover` | string |  | Read on render, not observed: set it before the element connects. |

Properties:

- `.open: boolean`
- `.trigger: HTMLElement | null` (read-only): The element this popover is anchored to, or null.

Events:

- `talos:close`: `CustomEvent<{ trigger }>`
- `talos:open`: `CustomEvent<{ trigger }>`

Parts: `arrow`, `panel`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-preview-rail&gt;</code> Jump along a rail with previews.</summary>

Jump along a rail with previews: a row of ticks (or thumbnails), one per item of a target view, that shows a preview of the item under the pointer or the keyboard focus and jumps the view to it on a press. Pairs with <talos-carousel> (and follows it), or drives any scroll container whose children are the items.

Import: `@j_shelfwood/talos-ui/wc/talos-preview-rail`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `for` | string |  | id of the target view. |
| `current` | number | `0` | the item the view shows, 0-based (reflects; follows the target's talos:change) |
| `label` | string | `Preview rail` | accessible name of the rail. |
| `thumbs` | boolean |  | draw thumbnails instead of ticks (items with a picture) |
| `static` | boolean |  | the jump scrolls instantly (also under reduced motion) Read on render, not observed: set it before the element connects. |

Properties:

- `.items: RailItem[]`
- `.current: number`

Methods:

- `jump(index: number): void`: Jump the target view to item `index` and make it current.

Events:

- `talos:hover`: `CustomEvent<{ index }>`
- `talos:select`: `CustomEvent<{ index }>`

Parts: `preview`, `preview-image`, `preview-label`, `rail`, `tick`

</details>

<details>
<summary><code>&lt;talos-private&gt;</code> Figures masked until the user asks: balances, keys, salaries on a screen others can see.</summary>

Figures masked until the user asks: balances, keys, salaries on a screen others can see. Every `.talos-private__value` inside shows a mask of dots until revealed; the reveal button shows them while held (`mode="hold"`, default) or toggles them (`mode="toggle"`). The mask is CSS: the value keeps its box (no layout shift), is hidden from assistive tech, and reads "hidden". It is a guard against looking, not a secret: the value is in the DOM.

Import: `@j_shelfwood/talos-ui/wc/talos-private`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `revealed` | boolean |  | present while the figures show (reflects; set it to reveal from code) |
| `mode` | "hold" \| "toggle" | `hold` | reveal while held, or toggle on press. |

Properties:

- `.revealed: boolean`

Events:

- `talos:change`: `CustomEvent<{ revealed }>`

</details>

<details>
<summary><code>&lt;talos-range&gt;</code> A min–max-current tolerance-band meter.</summary>

A min–max-current tolerance-band meter. Where <talos-meter> fills FROM min TO value (a level), this answers a different question: *where does the current value sit inside a live operating band?* A reading between a safe LOW and HIGH, a sample inside p5–p95, a pressure within tolerance. The band is the contract and the marker is the present — both are domain state, so both are drawn (form encodes function — the safe window is part of the instrument, not buried in config).

Import: `@j_shelfwood/talos-ui/wc/talos-range`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (min..max, step 1) |  | current value; missing or non-numeric reads "—" (no data), marker parked at min, no band. |
| `min` | number (-1000..1000, step 1) | `0` | domain. |
| `max` | number (-1000..1000, step 1) | `100` | domain. |
| `low` | number (min..max, step 1) |  | tolerance-band bounds; no band if absent. |
| `high` | number (min..max, step 1) |  | tolerance-band bounds; no band if absent. |
| `setpoint` | number (min..max, step 1) |  | target marker tick. |
| `warn` | number (min..max, step 1) |  | outer escalation thresholds. |
| `crit` | number (min..max, step 1) |  | outer escalation thresholds. |
| `label` | string |  | caption above the rail. |
| `unit` | string |  | appended to the readout. |
| `width` | number (60..600, step 10) | `200` | px. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) | `320` | tween time in ms; 0 snaps. |
| `invert` | boolean |  | the window is a keep-out zone: inside reads warning, outside nominal (off the rail stays critical) |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `band`, `caption`, `marker`, `rail`, `readout`, `setpoint`

</details>

<details>
<summary><code>&lt;talos-range-slider&gt;</code> Pick a low and a high value on one track: two thumbs, the APG multi-thumb slider pattern, form-associated.</summary>

Import: `@j_shelfwood/talos-ui/wc/talos-range-slider`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | `low,high` (reflects); absent = `min,max`. |
| `min` | number (-1000..1000, step 1) | `0` | domain. |
| `max` | number (-1000..1000, step 1) | `100` | domain. |
| `step` | number (0.1..50, step 0.1) | `1` | snap interval. |
| `label` | string |  | accessible name of the group. |
| `low-label` | string | `Minimum` | thumb names. |
| `high-label` | string | `Maximum` | thumb names. |
| `unit` | string |  | unit text after the number, e.g. "%" or "ms". |
| `disabled` | boolean |  | no interaction; thumbs out of the tab order. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.low: number`
- `.high: number`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ low, high, value }>`

Parts: `fill`, `group`, `high`, `low`, `readout`, `thumb`, `track`

</details>

<details>
<summary><code>&lt;talos-rating&gt;</code> Give a score out of N marks.</summary>

Give a score out of N marks: a row of chamfered marks that fill to the value, the APG slider pattern, form-associated.

Import: `@j_shelfwood/talos-ui/wc/talos-rating`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number (0..max, step 0.5) |  | the score, 0..max, snapped to `step`; absent = not rated (reflects) |
| `max` | number (1..10, step 1) | `5` | number of marks, at most 10. |
| `step` | number (0.5..1, step 0.5) | `1` | 1 or 0.5. |
| `label` | string |  | accessible name. |
| `locale` | string |  | number formatting of the readout and announced value. |
| `disabled` | boolean |  | no interaction; out of the tab order. |
| `readonly` | boolean |  | shows the score, focusable, not changeable. |
| `required` | boolean |  | not rated, or zero, is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: number | null`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `mark`, `marks`, `readout`

</details>

<details>
<summary><code>&lt;talos-readout&gt;</code> A text value that DECODES when it changes.</summary>

Import: `@j_shelfwood/talos-ui/wc/talos-readout`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the value to display (string or number); missing reads "—". |
| `warn` | number (0..100, step 1) |  | numeric value at/after which band = warning. |
| `crit` | number (0..100, step 1) |  | numeric value at/after which band = critical. |
| `invert` | boolean |  | low = bad (band trips as value FALLS) |
| `unit` | string |  | appended after the resolved value (e.g. "%") |
| `label` | string |  | uppercase caption above the readout. |
| `duration` | number (0..2000, step 50) | `420` | scramble length in ms. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |

Properties:

- `.value: string | null`: The displayed value (string or number); mirrors the `value` attribute.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `readout`

</details>

<details>
<summary><code>&lt;talos-reorder-list&gt;</code> Change the order of items by dragging or from the keyboard.</summary>

Change the order of items by dragging or from the keyboard. It wires a server-rendered list; each item with a `data-value` is one entry, in DOM order, and the element moves the items themselves.

Import: `@j_shelfwood/talos-ui/wc/talos-reorder-list`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | the order, comma-separated `data-value`s (reflects); setting it reorders the items (unknown values are ignored, unlisted items keep their relative order after the listed ones) |
| `label` | string | `Reorder list` | accessible name of the group. |
| `instructions` | string | `Press Space to pick up. Arrow keys move, Space drops, Escape cancels.` | the key help. |
| `disabled` | boolean |  | no moving. |
| `orientation` | "vertical" \| "horizontal" | `vertical` | list direction and arrow keys. |
| `name` | string |  | form field name: one `name=value` entry per item, in order. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.values: string[]`

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, values, item, from, to }>`

</details>

<details>
<summary><code>&lt;talos-ribbon&gt;</code> Ranking and total together.</summary>

Ranking and total together. Each category is a column stacked from its parts, largest on top, so the column height is the total and the stacking order is the ranking. A ribbon joins each series from one column to the next: where ribbons cross, the ranking changed. Series carry a fill pattern as well as a tone, the key names them, and every column states its total, so nothing rides on hue.

Import: `@j_shelfwood/talos-ui/wc/talos-ribbon`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string |  | caption above the chart. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | segments jump, no tween. |
| `duration` | number (0..2000, step 50) |  | tween in ms. Default: --talos-dur-mid. |

Properties:

- `.categories: ArrayLike<string>`: The column labels.
- `.series: ArrayLike<RibbonSeries>`: The series: `[{ label, values }]`, one value per category.

Parts: `caption`, `key`, `ribbon`, `segment`, `svg`, `total`, `totals`

</details>

<details>
<summary><code>&lt;talos-ridge&gt;</code> The distribution of a measure in each of several groups, as stacked, overlapping density curves on one shared value axis.</summary>

The distribution of a measure in each of several groups, as stacked, overlapping density curves on one shared value axis (a ridgeline chart). It answers "how does the spread shift from group to group?": a peak further right is a higher typical value, a wider ridge is more spread.

Import: `@j_shelfwood/talos-ui/wc/talos-ridge`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `min` | number (-1000..1000, step 1) |  | value axis domain. Default: auto, nice. |
| `max` | number (-1000..1000, step 1) |  | value axis domain. Default: auto, nice. |
| `overlap` | number (0.5..4, step 0.1) | `1.6` | ridge height in rows. |
| `row-height` | number (12..96, step 2) | `26` | px per group. |
| `width` | number (120..1200, step 20) | `480` | viewBox width in px. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to values. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.groups: RidgeGroupInput[] | null`: The groups; each `{ id, label, values }`.

Events:

- `talos:hover`: `CustomEvent<{ index, id, label, n, median, q1, q3 }>`

Parts: `axis`, `caption`, `plot`, `ridges`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-rings&gt;</code> Values as concentric rings, outermost first.</summary>

Values as concentric rings, outermost first: a radial bar chart, or with a `goal` per item, progress rings against goals. Each ring's arc runs clockwise from 12 o'clock for value / goal (or value / max) of a full turn; past its goal the ring closes and the key states the true percentage. Rings are told apart by position, series fill and the key (label, value, goal, percent), never by hue alone; a ring whose value crosses warn/crit takes the band colour and its key row leads with ▲ / ■.

Import: `@j_shelfwood/talos-ui/wc/talos-rings`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `max` | number (1..1000, step 1) | `100` | full turn for items without a goal. |
| `warn` | number (0..max, step 1) |  | band thresholds on each ring's value. |
| `crit` | number (0..max, step 1) |  | band thresholds on each ring's value. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | caption above the rings. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | arcs jump to new lengths, no tween. |
| `duration` | number (0..2000, step 50) |  | tween in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown>`: The rings, outermost first: `[{ label, value, goal? }]`.

Parts: `caption`, `key`, `ring`, `svg`

</details>

<details>
<summary><code>&lt;talos-scatter&gt;</code> Two measures against each other, one mark per item, on the shared chart frame.</summary>

Two measures against each other, one mark per item, on the shared chart frame. It answers "do these two move together, and which items sit apart?": x and y are the two measures, an optional third measure sizes the mark (area, not radius, grows with it), and series split the items into groups that differ by mark shape, never by colour alone.

Import: `@j_shelfwood/talos-ui/wc/talos-scatter`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `x-label` | string |  | axis titles (also name the values in the reading) |
| `y-label` | string |  | axis titles (also name the values in the reading) |
| `x-type` | "number" \| "time" | `number` | x as numbers, or as epoch ms or dates. |
| `min` | number (-1000..1000, step 1) |  | y domain. Default: auto, nice. |
| `max` | number (-1000..1000, step 1) |  | y domain. Default: auto, nice. |
| `x-min` | number |  | x domain. Default: auto, nice. |
| `x-max` | number |  | x domain. Default: auto, nice. |
| `size-max` | number (2..30, step 1) | `9` | radius in px of the largest size. |
| `fit` | boolean |  | draw the least-squares line. |
| `legend` | "auto" \| "on" \| "off" | `auto` | series legend; auto: on with two or more series. |
| `width` | number (120..1200, step 20) | `480` | viewBox size in px. |
| `height` | number (120..1200, step 20) | `260` | viewBox size in px. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to y values. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ScatterSeriesInput[] | null`: The item groups; each `{ id, label, mark, points: [{ x, y, size, label }] }`.

Events:

- `talos:hover`: `CustomEvent`
- `talos:select`: `CustomEvent<{ id, visible }>`

Parts: `axis`, `caption`, `fit`, `grid`, `legend`, `marks`, `plot`, `reading-line`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-seat-map&gt;</code> Choose seats.</summary>

Choose seats: a grid of seats (rows A, B, … and numbered columns, with aisles) where each seat is available, taken or selected, on the WAI-ARIA APG grid pattern, as a form control whose value is the selected seats.

Import: `@j_shelfwood/talos-ui/wc/talos-seat-map`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `rows` | number (1..26, step 1) | `6` | grid size, 1..MAX_ROWS by 1..MAX_COLS. |
| `cols` | number (1..26, step 1) | `8` | grid size, 1..MAX_ROWS by 1..MAX_COLS. |
| `aisles` | string |  | column numbers an aisle follows ("3 7") |
| `taken` | string |  | seats that cannot be chosen, space separated. |
| `value` | string |  | the selected seats, space separated (reflects) |
| `max` | number (1..20, step 1) |  | most seats selectable at once. |
| `pairs` | boolean |  | select seats two at a time. |
| `label` | string |  | caption and accessible name. |
| `front` | string |  | the caption at the front of the room ("Screen", "Stage") |
| `disabled` | boolean |  | no selection; out of the tab order. |
| `required` | boolean |  | no seat selected is invalid (valueMissing) |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `name` | string |  | form field name; submits the selected seats. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string[]`: The selected seats, in grid order; taken or missing seats are never selected.
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, seat, selected }>`

Parts: `caption`, `col-label`, `front`, `grid`, `row-label`, `seat`, `summary`

</details>

<details>
<summary><code>&lt;talos-share&gt;</code> Parts of one whole.</summary>

Parts of one whole. The same data draws as a donut, a pie, a single split bar or a 10 × 10 waffle (one tile per percent), chosen by `shape`. Each part gets a series fill that differs in pattern as well as tone, and the key names every part with its value and share, so the parts read apart without colour.

Import: `@j_shelfwood/talos-ui/wc/talos-share`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `shape` | "donut" \| "pie" \| "bar" \| "waffle" | `donut` | chart form. |
| `value` | number (0..max, step 1) |  | the one share, when there are no items. |
| `max` | number (1..1000, step 1) | `100` | the whole the value is a share of. |
| `warn` | number (0..max, step 1) |  | band thresholds for the one share. |
| `crit` | number (0..max, step 1) |  | band thresholds for the one share. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | caption above the chart. |
| `unit` | string |  | appended to the readout. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | parts jump to new sizes, no tween. |
| `duration` | number (0..2000, step 50) |  | tween in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown> | null`: The parts: `[{ label, value }]`. Null or empty uses `value` of `max` instead.
- `.value: number | null`: The one share, mirroring the `value` attribute.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `figure`, `key`, `part`, `readout`, `svg`, `tile`

</details>

<details>
<summary><code>&lt;talos-sheen&gt;</code> Activates the dormant pointer sheen on .glass-panel chrome.</summary>

Import: `@j_shelfwood/talos-ui/wc/talos-sheen`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `selector` | string | `.glass-panel` | which descendants to track. |
| `radius` | number (0..600, step 10) |  | sheen ramp-down, px (informational; CSS owns the size) Read on render, not observed: set it before the element connects. |

</details>

<details>
<summary><code>&lt;talos-signature-pad&gt;</code> Sign by hand.</summary>

Sign by hand: draw with a pointer (mouse, pen, touch) on a chamfered pad; the drawing is the form value, a PNG data URL.

Import: `@j_shelfwood/talos-ui/wc/talos-signature-pad`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string | `Signature` | accessible name. |
| `ink` | string | `the text colour` | CSS colour of the strokes. |
| `stroke-width` | number (0.5..12, step 0.5) | `2` | line width in CSS px, 0.5–12. |
| `clear-label` | string | `Clear` | the clear button text. |
| `disabled` | boolean |  | no drawing, no clearing. |
| `required` | boolean |  | an empty pad is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`: Only clearing: a drawing comes from the user.
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.empty: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `clear(): void`: Wipe the pad (no change event: not a user action).

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `baseline`, `canvas`, `clear`, `pad`

</details>

<details>
<summary><code>&lt;talos-slope&gt;</code> Named items across a few ordered columns.</summary>

Named items across a few ordered columns (dates, periods): one line per item from column to column, labelled at both ends. With two columns it is a before-and-after (slope) chart: which rose, which fell, which crossed. With `rank` it plots positions instead of values (a bump chart): who leads at each step and how places changed.

Import: `@j_shelfwood/talos-ui/wc/talos-slope`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `rank` | boolean \| "desc" \| "asc" |  | plot places, not values; the bare attribute or any other value ranks desc. |
| `x-type` | "number" \| "time" | `number` | x as numbers, or as epoch ms or dates. |
| `min` | number (-1000..1000, step 1) |  | value domain in value mode. Default: auto, nice. |
| `max` | number (-1000..1000, step 1) |  | value domain in value mode. Default: auto, nice. |
| `width` | number (120..1200, step 20) | `480` | viewBox size in px. |
| `height` | number (120..1200, step 20) | `260` | viewBox size in px. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to values. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ChartSeriesInput[] | null`: One series per item.
- `.x: ArrayLike<unknown> | undefined`: The columns (shared x for `values` series).

Events:

- `talos:hover`: `CustomEvent<{ id, label, index, x, value, rank, change }>`

Parts: `axis`, `caption`, `labels`, `lines`, `plot`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-sound-toggle&gt;</code> The one on/off switch for talos interface sounds (`@j_shelfwood/talos-ui/sound`).</summary>

The one on/off switch for talos interface sounds (`@j_shelfwood/talos-ui/sound`). A toggle button (`aria-pressed`) bound to the page's sound kit: pressing it turns every cue on or off, the choice persists, and every toggle on the page follows a change made anywhere. Turning sound on plays toggle-on, so the press itself confirms that audio works; the press is also the user gesture that unlocks audio.

Import: `@j_shelfwood/talos-ui/wc/talos-sound-toggle`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string | `Sound` | visible label and accessible name. |
| `disabled` | boolean |  | no toggling; dimmed. |

Properties:

- `.enabled: boolean`: The kit's global on/off.

Events:

- `talos:change`: `CustomEvent<{ enabled }>`

Parts: `button`, `glyph`, `label`, `state`

</details>

<details>
<summary><code>&lt;talos-spacecraft&gt;</code> A single satellite drawn as its physical anatomy, where each part IS an instrument.</summary>

A single satellite drawn as its physical anatomy, where each part IS an instrument. The deepest magnification of the drill-down: after the fleet, a plane, and one satellite's neighbourhood, this is the spacecraft itself — central bus, GPU/compute payload, two solar wings, two radiator panels, a downlink antenna — each a selectable hotspot whose COLOUR is that subsystem's health band and whose selection surfaces its live stats. This is the thesis at its purest (PHILOSOPHY.md): the form of the object is the readout, every part bound to a real signal, nothing decorative.

Import: `@j_shelfwood/talos-ui/wc/talos-spacecraft`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `selected` | "bus" \| "gpu" \| "solarL" \| "solarR" \| "radL" \| "radR" \| "antenna" |  | the highlighted part id. |
| `eclipse` | boolean |  | solar wings dark (no sun) |
| `label` | string |  | accessible label. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |

Properties:

- `.parts: Parts`

Events:

- `talos:part`: `CustomEvent<{ part }>`

Parts: `svg`

</details>

<details>
<summary><code>&lt;talos-spark&gt;</code> A compact inline sparkline.</summary>

A compact inline sparkline. The small sibling of <talos-trend>: a value stream rendered as a polyline where POSITION/LENGTH carry the shape and slope (the most perceptually-accurate channels — Cleveland & McGill). Use it inside a stat cell or a dense readout where a full trend would be too large.

Import: `@j_shelfwood/talos-ui/wc/talos-spark`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `data` | string |  | initial series, comma/space separated (`points` is a deprecated alias; warns once) |
| ~~`points`~~ | string |  | Deprecated alias of `data`. |
| `cap` | number (2..256, step 1) | `32` | max samples retained, 1..MAX_CAP. |
| `min` | number (-1000..1000, step 1) | `0` | domain for the y-scale. |
| `max` | number (-1000..1000, step 1) | `100` | domain for the y-scale. |
| `warn` | number (min..max, step 1) |  | band thresholds on the current value. |
| `crit` | number (min..max, step 1) |  | band thresholds on the current value. |
| `invert` | boolean |  | low = bad (flips band direction) |
| `fill` | boolean |  | if present, fill under the line. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `label` | string |  | accessible name, part="caption" (hidden) |

Methods:

- `push(value: number): void`: Append a sample and re-render (the streaming entry point).

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `area`, `line`, `svg`

</details>

<details>
<summary><code>&lt;talos-stat&gt;</code> A labelled statistic cell.</summary>

A labelled statistic cell: an eyebrow label, a big number, an optional unit, and a default slot for supporting instruments (a <talos-spark>, <talos-delta>, <talos-dots>). The atom of a console wall — many of these in a grid IS the dashboard, each one doing semantic work.

Import: `@j_shelfwood/talos-ui/wc/talos-stat`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | number |  | the figure; missing or non-numeric reads "—" (no data) |
| `label` | string |  | eyebrow caption. |
| `unit` | string |  | appended after the number. |
| `warn` | number (0..1000, step 1) |  | band thresholds. |
| `crit` | number (0..1000, step 1) |  | band thresholds. |
| `invert` | boolean |  | low = bad. |
| `duration` | number (1..2000, step 50) | `500` | count animation ms, at least 1. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) | `0` | decimals for the displayed value. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Methods:

- `set(value: number): void`: Imperative setter; alias of the `value` property.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `caption`, `label`, `num`, `support`, `unit`

Slots: `(default)`

</details>

<details>
<summary><code>&lt;talos-stat-chart&gt;</code> A number that opens into its chart.</summary>

A number that opens into its chart. At rest it is a stat: caption, the current reading of a series, its unit and band. Activate it (click, Enter or Space) and it expands into the full <talos-chart> of that series, replaying the line so the number is seen arriving at its value; activate again to fold it back. The number is the summary, the chart is its evidence.

Import: `@j_shelfwood/talos-ui/wc/talos-stat-chart`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `open` | boolean |  | the chart is shown. |
| `data` | string |  | one series, comma/space separated (when `.series` is unset) |
| `label` | string |  | caption. |
| `unit` | string |  | appended to the number. |
| `warn` | number (min..max, step 1) |  | band thresholds on the current reading. |
| `crit` | number (min..max, step 1) |  | band thresholds on the current reading. |
| `invert` | boolean |  | low = bad. |
| `min` | number (0..2500, step 10) |  | the chart's y domain; absent: auto, nice. |
| `max` | number (0..2500, step 10) |  | the chart's y domain; absent: auto, nice. |
| `x-type` | "number" \| "time" | `number` | number \| time, passed to the chart. |
| `duration` | number (0..10000, step 100) |  | replay length in ms, passed to the chart. |
| `static` | boolean |  | no fold or replay animation. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.series: ChartSeriesInput[] | null`: The series, as on <talos-chart>; the number is the last reading of the first plain one.
- `.x: ArrayLike<unknown> | undefined`: Shared x for `values` series.
- `.open: boolean`: Whether the chart is shown; mirrors the `open` attribute.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`
- `talos:close`: `CustomEvent`
- `talos:open`: `CustomEvent`

Parts: `caption`, `chart`, `panel`, `readout`, `toggle`

</details>

<details>
<summary><code>&lt;talos-status&gt;</code> The system-mood rollup.</summary>

The system-mood rollup. The aggregate of many channels shown as ONE posture: nominal / degraded / alarmed. This is principle 5 made concrete (PHILOSOPHY.md — "the system has a state, and it shows"): individual instruments each report their own channel, but nothing else rolls them up into the single answer an operator reads first — "is the system OK right now?".

Import: `@j_shelfwood/talos-ui/wc/talos-status`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `channels` | string |  | comma-separated channel states (required for a rollup) |
| `label` | string | `SYSTEM` | system name shown before the posture. |
| `scan` | boolean |  | sweep while monitoring; speed scales w/ severity. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |

Parts: `bar`, `caption`, `counts`, `label`, `word`

</details>

<details>
<summary><code>&lt;talos-sunburst&gt;</code> A hierarchy as rings: each level is a ring, each node a sector whose angle is its share of its parent.</summary>

A hierarchy as rings: each level is a ring, each node a sector whose angle is its share of its parent. Focus a node to make it the centre and see its descendants; the centre names the focus and its total. The focused node's children are a keyboard listbox: arrows move between them, Enter or Space drills into one (or selects a leaf), Escape or Backspace goes up a level. Each top child carries a series fill that its descendants inherit, so a branch reads as one pattern without hue, and the key lists the children with value and share.

Import: `@j_shelfwood/talos-ui/wc/talos-sunburst`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string | `All` | name of the top level, centre and caption. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | no ring transition on drill. |
| `duration` | number (0..2000, step 50) |  | transition in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown>`: The top-level nodes: `[{ label, value?, children? }]`.
- `.path: string[]` (read-only): Labels from the top level down to the focused node.

Methods:

- `up(): void`: Go up one level; the node we came from becomes the active option.

Events:

- `talos:select`: `CustomEvent<{ path, value, leaf }>`

Parts: `centre`, `key`, `readout`, `svg`

</details>

<details>
<summary><code>&lt;talos-swarm&gt;</code> Every item as one dot along a value axis (a beeswarm).</summary>

Every item as one dot along a value axis (a beeswarm). Where <talos-histogram> counts items into bins, the swarm keeps each one: a dense stretch piles dots up and down from the centre line, a lone outlier sits by itself, and every dot can be read.

Import: `@j_shelfwood/talos-ui/wc/talos-swarm`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `data` | string |  | values, comma/space separated (when `.items` is unset) |
| `min` | number (-1000..1000, step 1) |  | axis domain. Default: auto, nice. |
| `max` | number (-1000..1000, step 1) |  | axis domain. Default: auto, nice. |
| `radius` | number (1..10, step 0.5) | `3.5` | dot radius in px. |
| `legend` | "auto" \| "on" \| "off" | `auto` | group legend; auto: on with two or more groups. |
| `width` | number (80..1200, step 20) | `480` | viewBox size in px; height grows to fit. |
| `height` | number (80..1200, step 20) | `120` | viewBox size in px; height grows to fit. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to values. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.items: SwarmItemInput[] | null`: The items; each `{ value, label, group }`.

Events:

- `talos:hover`: `CustomEvent<{ index, value, label, group }>`
- `talos:select`: `CustomEvent<{ id, visible }>`

Parts: `axis`, `caption`, `dots`, `legend`, `median`, `plot`, `reading-line`, `svg`, `values`

</details>

<details>
<summary><code>&lt;talos-tag-input&gt;</code> Free-entry tags.</summary>

Free-entry tags. Text typed into the field becomes a tag on Enter, a comma or blur; a paste splits on commas and new lines. Tags show as chips before the text; a repeated tag is ignored.

Import: `@j_shelfwood/talos-ui/wc/talos-tag-input`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `name` | string |  | form field name. |
| `value` | string |  | the tags, a comma-separated list (reflects) |
| `label` | string |  | accessible name of the field. |
| `placeholder` | string |  | text shown while the field is empty. |
| `max` | number (1..100, step 1) | `100` | most tags allowed, 1-100. |
| `disabled` | boolean |  | no editing; not submitted. |
| `required` | boolean |  | no tags is invalid (valueMissing) |
| `remove-label` | string | `Remove {tag}` | chip remove button name; {tag} is the tag. |
| `required-message` | string | `Add at least one tag.` | validation message when required and empty. |
| `aria-invalid` | "true" \| "false" |  | "true" draws the danger edge (server-side validation) |
| `added-label` | string | `{tag} added` | announcement after an add; {tag}. Read on render, not observed: set it before the element connects. |
| `removed-label` | string | `{tag} removed` | announcement after a removal; {tag}. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string[]`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.max: number` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `addTag(tag: string): boolean`: Add a tag (no events). False when blank, repeated or over `max`.
- `removeTag(tag: string): boolean`: Remove a tag (no events). False when it is not there.

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, added }>`

Parts: `field`, `input`, `remove`, `tag`

</details>

<details>
<summary><code>&lt;talos-text-reveal&gt;</code> Prose that appears word by word or line by line as it enters the viewport.</summary>

Prose that appears word by word or line by line as it enters the viewport. Unlike <talos-readout>'s decode (a value changing), this is an entrance for a sentence: each unit fades and rises in on a stagger.

Import: `@j_shelfwood/talos-ui/wc/talos-text-reveal`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `by` | "word" \| "line" | `word` | the unit revealed in turn. |
| `step` | number (0..500, step 10) |  | ms between units; absent: 40 by word, 120 by line. |
| `duration` | number (0..2000, step 50) | `600` | ms each unit takes. Default: --talos-dur-slow. |
| `trigger` | "view" \| "load" | `view` | start on entering the viewport, or at once. |

Methods:

- `reveal(): void`: Show the text now (the stagger still plays unless motion is off).

Events:

- `talos:done`: `CustomEvent`

Parts: `sr`, `text`, `unit`

</details>

<details>
<summary><code>&lt;talos-theme-toggle&gt;</code> The dark/light switch.</summary>

The dark/light switch. On means the light scheme. It drives `@j_shelfwood/talos-ui/scheme`: a press stores the choice and sets `data-talos-scheme` on <html>; any change to that attribute, from this toggle, another one or the system preference, is shown at once.

Import: `@j_shelfwood/talos-ui/wc/talos-theme-toggle`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `label` | string | `Light` | visible label and accessible name. Read on render, not observed: set it before the element connects. |

Properties:

- `.checked: boolean` (read-only): Whether the switch shows the setting as on.

</details>

<details>
<summary><code>&lt;talos-ticker&gt;</code> A live event stream.</summary>

A live event stream. Where <talos-trend> is a moving window over a CONTINUOUS value, this is the discrete sibling: a scrolling log of timestamped events where SEVERITY is the colour and ARRIVAL is the motion (PHILOSOPHY.md, principle 3 — "motion is telemetry, not transition"). A new row sliding in IS an event happening; the scroll is the data advancing, not a decorative reveal. The CSS `.talos-log` is the static markup for this signal; <talos-ticker> is its live instrument — you push() events and the newest arrives at the top while the oldest falls off a fixed window.

Import: `@j_shelfwood/talos-ui/wc/talos-ticker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `cap` | number (1..32, step 1) | `8` | max rows retained/shown, 1..MAX_CAP. |
| `label` | string |  | caption. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | holds this element still: no tween, scramble, roll or orbit. |
| `duration` | number (0..2000, step 50) |  | row slide-in ms; absent: the shared ease. |

Properties:

- `.events: TickerEvent[]`: Seed or replace the whole window at once (declarative-ish convenience).

Methods:

- `push(event: TickerEvent): void`: Append one event and scroll the window. Preferred entry for streams.

Parts: `caption`, `dot`, `list`, `msg`, `row`, `time`

</details>

<details>
<summary><code>&lt;talos-time-picker&gt;</code> A time of day typed or stepped in segments.</summary>

A time of day typed or stepped in segments (hour, minute, and AM/PM where the locale counts 12 hours), each an APG spinbutton. Valued as 24-hour `HH:MM` whatever it shows; form-associated.

Import: `@j_shelfwood/talos-ui/wc/talos-time-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `value` | string |  | `HH:MM`, 24-hour (reflects); absent = no time. |
| `step` | number (1..60, step 1) | `1` | minutes per minute step, 1–60. |
| `min` | string |  | `HH:MM` bounds; outside is invalid (rangeUnderflow / rangeOverflow) |
| `max` | string |  | `HH:MM` bounds; outside is invalid (rangeUnderflow / rangeOverflow) |
| `hour-cycle` | "h12" \| "h23" \| "h11" \| "h24" |  | 12- or 24-hour display; absent: the locale's. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang`, else the browser's. |
| `label` | string |  | accessible name of the group. |
| `disabled` | boolean |  | no input; segments out of the tab order. |
| `required` | boolean |  | no time is invalid (valueMissing) |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `field`, `hour`, `minute`, `period`, `separator`

</details>

<details>
<summary><code>&lt;talos-toggle&gt;</code> A segmented control where the SELECTION is state.</summary>

A segmented control where the SELECTION is state. A row of mutually-exclusive options; the active segment is the current value of a live setting (mode, range, channel), not a decorative tab. Changing it emits a `talos:change` event and reflects `value`, so it both shows and drives state.

Import: `@j_shelfwood/talos-ui/wc/talos-toggle`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `options` | string |  | comma-separated list; each "value" or "value:Label". |
| `value` | string |  | the selected option value; with `multiple`, a comma-separated list (default: none) Default: first option. |
| `label` | string |  | accessible group label. |
| `disabled` | boolean |  | no selection by click or keyboard; segments dimmed. |
| `multiple` | boolean |  | toggle group: any number of options on. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)
- `.multiple: boolean`
- `.values: string[]`: The pressed options in option order (multiple), or the one selected value.

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value, values }>`

Parts: `group`, `segment`

</details>

<details>
<summary><code>&lt;talos-treemap&gt;</code> Parts by area.</summary>

Parts by area. Each item is a tile whose area is its value, laid out squarified so tiles stay close to square and comparable; the largest sits top-left. Every tile carries its label, value and share as text, so identity never rides on colour. A tile whose value crosses warn/crit gets a band outline and leads its value with ▲ or ■.

Import: `@j_shelfwood/talos-ui/wc/talos-treemap`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `ratio` | number (0.5..3, step 0.1) | `1.6` | width / height of the map. |
| `warn` | number (0..1000, step 1) |  | per-tile band thresholds. |
| `crit` | number (0..1000, step 1) |  | per-tile band thresholds. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | caption above the map. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | tiles jump to new places, no tween. |
| `duration` | number (0..2000, step 50) |  | tween in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown>`: The tiles: `[{ label, value }]`.

Parts: `caption`, `map`, `name`, `tile`, `value`

</details>

<details>
<summary><code>&lt;talos-trend&gt;</code> A live trend line / sparkline.</summary>

A live trend line / sparkline. The clearest demonstration of "motion is telemetry, not transition" (PHILOSOPHY.md, principle 3): the line is a moving window over a value stream, so its *shape and slope are the rate*. Push a value and the window scrolls; the motion is the data advancing, not a decorative transition.

Import: `@j_shelfwood/talos-ui/wc/talos-trend`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `data` | string |  | initial series, comma/space separated. |
| `value` | string | `0` | push this as the newest sample when it changes. |
| `cap` | number (2..256, step 1) | `48` | max samples kept in the window, 2..MAX_CAP. |
| ~~`points`~~ | string |  | deprecated alias of `cap` (warns once); in <talos-spark> `points` is the data series, so `cap` is the shared name. |
| `min` | number \| "auto" (0..100, step 1) | `auto` | vertical domain; auto tracks the buffer. |
| `max` | number \| "auto" (0..100, step 1) | `auto` | vertical domain; auto tracks the buffer. |
| `warn` | number (min..max, step 1) |  | band thresholds on the CURRENT value. |
| `crit` | number (min..max, step 1) |  | band thresholds on the CURRENT value. |
| `invert` | boolean |  | low = bad (band trips as value FALLS) |
| `width` | number (40..800, step 10) | `220` | px. |
| `height` | number (40..800, step 10) | `60` | px. |
| `fill` | boolean |  | if present, fills under the curve. |
| `label` | string |  | caption. |
| `unit` | string |  | appended to the inline readout. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |

Properties:

- `.value: number | null`: The current reading; mirrors the `value` attribute (null = no data).

Methods:

- `push(value: number): void`: Append a sample and scroll the window. Preferred entry for streams.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `area`, `baseline`, `caption`, `dot`, `line`, `readout`, `svg`

</details>

<details>
<summary><code>&lt;talos-waterfall&gt;</code> How steps add up to a total.</summary>

How steps add up to a total. Each step floats from the running total before it to the one after; increases are solid, decreases hatched, totals outlined from zero, so direction reads without colour. A thin level line carries each running total across to the next column.

Import: `@j_shelfwood/talos-ui/wc/talos-waterfall`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `total-label` | string | `Total` | label of the closing column. |
| `min` | number (0..20000, step 100) |  | scale ends. Default: levels with 0. |
| `max` | number (0..20000, step 100) |  | scale ends. Default: levels with 0. |
| `warn` | number (min..max, step 1) |  | band thresholds for the total. |
| `crit` | number (min..max, step 1) |  | band thresholds for the total. |
| `invert` | boolean |  | low = bad. |
| `label` | string |  | caption above the chart. |
| `unit` | string |  | appended to each value. |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | data state of the reading. |
| `updated-at` | string |  | when the reading was taken: ISO 8601 or epoch ms. |
| `stale-after` | number (0..3600, step 5) |  | seconds after `updated-at` at which the reading turns stale. |
| `static` | boolean |  | columns jump, no tween. |
| `duration` | number (0..2000, step 50) |  | tween in ms. Default: --talos-dur-mid. |

Properties:

- `.items: ArrayLike<unknown>`: The steps: `[{ label, value }]`, `{ label, total: true }` for a subtotal.

Events:

- `talos:band`: `CustomEvent<BandEventDetail>`

Parts: `bar`, `caption`, `column`, `name`, `plot`, `readout`, `value`

</details>

<details>
<summary><code>&lt;talos-wheel-picker&gt;</code> Roll through values on a scroll-snap wheel: the centred row is the value.</summary>

Roll through values on a scroll-snap wheel: the centred row is the value. A listbox with one selected option, form-associated.

Import: `@j_shelfwood/talos-ui/wc/talos-wheel-picker`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `options` | string |  | comma-separated "value" or "value:Label" tokens; when absent the rows are the numbers min..max by step. |
| `min` | number (-1000..1000, step 1) | `0` | numeric rows, at most 1000. |
| `max` | number (-1000..1000, step 1) | `10` | numeric rows, at most 1000. |
| `step` | number (0.1..100, step 0.1) | `1` | numeric row interval. |
| `value` | string |  | the selected row's value (reflects); default the first row. |
| `rows` | number (3..9, step 2) | `5` | visible rows, odd, 3–9. |
| `label` | string |  | accessible name. |
| `unit` | string |  | unit text after the number, e.g. "%" or "ms". |
| `disabled` | boolean |  | no interaction; out of the tab order. |
| `static` | boolean |  | roll without smooth scrolling (as under reduced motion) |
| `format` | "number" \| "compact" \| "percent" \| "bytes" \| "duration" \| "currency" | `number` | number style of the readout. `percent` takes a ratio (0.42 → 42%), as Intl does; `bytes` steps by 1024 (B, KiB, MiB, GiB, TiB); `duration` takes seconds and prints the two largest units ("1h 4m", "12s"); an unknown value reads number. |
| `precision` | number (0..6, step 1) |  | fraction digits; the component passes its own default. |
| `currency` | string | `EUR` | ISO 4217 code when format=currency. |
| `locale` | string |  | BCP 47 tag; else the nearest `lang` up the tree (crossing shadow roots), else navigator.language. |
| `name` | string |  | form field name. Read on render, not observed: set it before the element connects. |

Properties:

- `.value: string`
- `.name: string`
- `.disabled: boolean`
- `.form: HTMLFormElement | null` (read-only): The owning form, as on a native control; null without one or without ElementInternals.
- `.validity: ValidityState | undefined` (read-only): The native constraint-validation surface, read from ElementInternals.
- `.validationMessage: string` (read-only)
- `.willValidate: boolean` (read-only)

Methods:

- `formResetCallback(): void`
- `formStateRestoreCallback(state: unknown): void`
- `formDisabledCallback(disabled: boolean): void`
- `checkValidity(): boolean`
- `reportValidity(): boolean`
- `focus(options?: FocusOptions): void`

Events:

- `change`: `Event`
- `input`: `Event`
- `talos:change`: `CustomEvent<{ value }>`

Parts: `band`, `frame`, `item`, `wheel`

</details>

<details>
<summary><code>&lt;talos-world-clock&gt;</code> Local times across cities on one scale.</summary>

Local times across cities on one scale: a row per time zone, each a 24-hour strip of its own local hours (night hatched, local midnight marked) laid on one shared time axis, with one cursor through all of them. Move the cursor and every row reads the same instant in its own local time, which is how a meeting slot across cities is found.

Import: `@j_shelfwood/talos-ui/wc/talos-world-clock`

| Attribute | Type | Default | Description |
|---|---|---|---|
| `zones` | string |  | IANA zones, space or comma separated; label = the city part. |
| `value` | string |  | the instant: epoch ms or ISO 8601 (reflects on a user move; absent = now) |
| `span` | number (6..48, step 1) | `24` | hours shown across the scale, 6..48. |
| `label` | string |  | caption and accessible name. |
| `locale` | string |  | time formatting (12/24 hour follows it) |
| `state` | "live" \| "loading" \| "stale" \| "offline" \| "unknown" | `live` | the data state (state.ts) |
| `updated-at` | string |  | the data state (state.ts) |
| `stale-after` | number (0..3600, step 5) |  | the data state (state.ts) |

Properties:

- `.zones: ClockZone[]`
- `.value: number | null`: The instant under the cursor as epoch ms; null when it follows now.

Events:

- `talos:change`: `CustomEvent<{ value }>`

Parts: `caption`, `city`, `cursor`, `earlier`, `later`, `now`, `offset`, `row`, `scale`, `strip`, `time`

</details>

<!-- talos:reference:end -->

## Use — timeline

`talos-timeline.css` (in `all.css`, or `@j_shelfwood/talos-ui/talos-timeline.css`) draws runs of work on a
shared time axis: one chamfered lane per group, bars whose fill pattern says what started them, a mark at
the end of each bar for its result, curved edges between runs, and a side drawer for one item's detail.
No hue carries a category; only status marks use the status tokens. It needs `talos.css` (engine, tokens and the
`talos-pulse` keyframes of the live mark).

| Class | Encodes |
|---|---|
| `.talos-timeline__bar--solid` | started by a person |
| `.talos-timeline__bar--outline` | started by a supervisor or scheduler (outline, half-tone fill) |
| `.talos-timeline__bar--hatched` | delegated work (diagonal hatch) |
| `.talos-timeline__bar--dotted` | background or other work (dotted outline) |
| `.talos-timeline__bar--muted` | a run that changed nothing (25% opacity, dashed) |
| `.talos-timeline__mark--merged` / `--opened` | success-token filled / hollow square |
| `.talos-timeline__mark--decision` / `--failed` | warning-token chevron / danger-token x |
| `.talos-timeline__mark--posted` / `--live` | hollow dot / the accent pulse (still running) |
| `.talos-timeline__event` (`--solid`, `--faint`) | a point in time: hollow, solid or faint diamond |

The caller computes every position in px and passes it as a custom property (`--x`, `--w`, `--y` on bars and
events, `--x` on ticks; `--talos-timeline-width`, `--talos-timeline-hour`, `--talos-timeline-hour0` on the
root), so the same numbers place the SVG edge paths:

```html
<div class="talos-timeline" style="--talos-timeline-width:2928px;--talos-timeline-hour:120px;--talos-timeline-hour0:76px">
  <div class="talos-timeline__heads">
    <div class="talos-timeline__axis-head">Amsterdam</div>
    <div class="talos-timeline__head" style="height:54px">
      <span class="talos-timeline__title">fleet</span><span class="talos-timeline__meta">67 runs</span>
    </div>
  </div>
  <div class="talos-timeline__viewport"><div class="talos-timeline__tracks">
    <div class="talos-timeline__axis"><span class="talos-timeline__tick" style="--x:76px"><span>14:00</span></span></div>
    <div class="talos-timeline__lane" style="height:54px">
      <span class="talos-timeline__bar talos-timeline__bar--outline" style="--x:80px;--w:42px;--y:10px">
        <i class="talos-timeline__mark talos-timeline__mark--merged"></i></span>
    </div>
    <svg class="talos-timeline__edges"><path d="M0,0 C40,0 40,50 80,50"/></svg>
  </div></div>
</div>
<aside class="talos-drawer is-open">
  <div class="talos-drawer__head">…</div><div class="talos-drawer__body"><h2 class="talos-drawer__title">…</h2></div>
</aside>
```

Add `.is-tracing` to the root and `.is-lit` to the bars, events and paths of one chain to dim the rest. The
variant classes set paint only, so they also dress a legend swatch (`.talos-timeline__swatch`). No live
reference consumer: `trace/src/layouts/Page.astro` in `j-shelfwood/fleet-ui` imports the stylesheet, but no view
renders the timeline since the fleet lanes and canvas views were deleted.

## Use — graph canvas

`talos-graph.css` (in `all.css`, or `@j_shelfwood/talos-ui/talos-graph.css`) is the chrome of a pannable,
zoomable node-graph view: the void with its ambient dot grid, a toolbar, a zoom cluster, a minimap, a time
scrubber and a collapsible side panel. The graph itself is drawn by the consumer on a `<canvas>` (or `<svg>`)
in `.talos-graph__stage`, reading the talos tokens with `getComputedStyle` so it stays on palette. It needs
`talos.css` and `talos-forms.css` (`.talos-range`, `.talos-input`, `.talos-select`).

```html
<main class="talos-graph" style="height:100vh">
  <canvas class="talos-graph__stage"></canvas>
  <div class="talos-graph__toolbar"><input class="talos-input" type="search"> <button class="talos-flag" aria-pressed="true">Joris</button></div>
  <div class="talos-graph__zoom"><button class="talos-button talos-button--xs">+</button><span class="talos-graph__readout">100%</span></div>
  <div class="talos-graph__minimap"><canvas></canvas></div>
  <div class="talos-graph__scrubber"><button class="talos-button talos-button--xs">Play</button><input class="talos-range" type="range"><span class="talos-graph__time">15-11 14:00</span></div>
  <aside class="talos-graph__panel">
    <button class="talos-graph__panel-head" aria-expanded="true"><span class="talos-hud">Runs</span><span class="talos-flag">12</span></button>
    <div class="talos-graph__panel-body">…</div>
  </aside>
  <aside class="talos-graph__panel talos-graph__panel--start">…</aside>
</main>
```

Set `--talos-graph-zoom`, `--talos-graph-x` and `--talos-graph-y` on `.talos-graph` as the camera moves and the
dot grid stays in world space. `.talos-graph__panel-head` is the panel's fold button row (HUD title, count flag);
`[data-collapsed]` folds the panel to that row; `.talos-graph__panel--start` docks a second panel on the left edge; `.is-panning` / `.is-pointing`
set the cursor. The minimap, scrubber and panel ride the chamfer engine. No live reference consumer:
`trace/src/layouts/Page.astro` in `j-shelfwood/fleet-ui` imports the stylesheet, but no view renders the graph
chrome since the fleet canvas view was deleted.

The canvas module (`@j_shelfwood/talos-ui/canvas`, `createCanvas`) mounts the boxes in view as DOM. With many
boxes zoomed out, give it `paint`: below `paint.below` (a zoom) it draws the boxes in view on one 2D canvas
(`.talos-graph__paint`, over the stage, above lanes and edges like the node layer) and mounts none; crossing
`below` swaps the two in one frame. `paint.node(ctx, node, state)` draws one node in world coordinates (the canvas
has applied devicePixelRatio, pan and zoom, and saves and restores around it); `state` is a `PaintState`
(`zoom`, `selected`, `lit`, `tracing`, `hovered`), so the painter draws the selection and the tracing dim itself.
Clicks and hovers hit-test the scene's node boxes, the topmost (last in `nodes`) winning.

```ts
createCanvas(el, { scene, renderNode, paint: { below: 0.25, node: (ctx, n, s) => { ctx.fillStyle = s.selected ? "#fff" : "#222"; ctx.fillRect(n.x, n.y, n.w, n.h); } } });
```

## Use — dialog

`.talos-dialog` styles a native `<dialog>` in the light DOM: `showModal()`
gives the top layer, the inert page, the focus trap, Esc and focus return. The
opener module adds declarative triggers, events and focus return without
writing script per dialog. The CDN bundle installs it; with a bundler, install
it once:

```js
import { installDialogOpener } from "@j_shelfwood/talos-ui/dialog";
installDialogOpener(); // idempotent, a no-op during SSR; returns dispose()
```

```blade
<button type="button" class="talos-button" data-talos-dialog-open="delete-run">Delete run</button>

<dialog id="delete-run" class="talos-dialog" aria-labelledby="delete-run-title" closedby="any">
  <form method="dialog">
    <header class="talos-dialog__header">
      <h2 class="talos-dialog__title" id="delete-run-title">Delete run 42</h2>
      <button type="button" class="talos-button talos-button--ghost talos-button--xs" data-talos-dialog-close aria-label="Close">×</button>
    </header>
    <div class="talos-dialog__body">The run and its logs are removed.</div>
    <footer class="talos-dialog__actions">
      <button type="button" class="talos-button talos-button--secondary" data-talos-dialog-close value="cancel">Cancel</button>
      <button class="talos-button" value="confirm">Delete</button>
    </footer>
  </form>
</dialog>
```

- `data-talos-dialog-open="<id>"` opens that dialog with `showModal()`;
  `data-talos-dialog-close` closes the nearest dialog, its `value` becomes
  `returnValue`. Opening resets `returnValue` to `""`.
- Invoker Commands (`commandfor="delete-run" command="show-modal"`, `command="close"`,
  `command="request-close"`) run natively where supported and are polyfilled for
  dialogs elsewhere.
- Events on the dialog, composed and bubbling: `talos:open` `{ opener }` and
  `talos:close` `{ returnValue }`, once per close whatever closed it (Esc, backdrop,
  form, button, `close()`). Focus then returns to the opener if it is still in the page.
- Alert dialog: `role="alertdialog"` with `closedby="none"`, so neither a backdrop
  click nor Esc dismisses it where `closedby` is supported; the user picks an action.
- Livewire: the module keeps the opener in memory, not in attributes, so a morph
  cannot strip its state. A morph still closes an open dialog; the Livewire adapter
  below keeps it open.

## Use — toast

`toast()` from `@j_shelfwood/talos-ui/toast` queues `.talos-toast` notices in a
`.talos-toast-region` (the first one in the page, else one appended to
`<body>`). A toast dismisses itself after `duration` ms (default 5000, held
while the pointer or focus is on it; `0` keeps it), closes by its button or
Esc, and at most `max` (default 3) show at once; the rest wait. The region is a polite live region; a `critical` toast is
`role="alert"`. Text only, never HTML. The CDN bundle exports `toast` too.

```js
import { toast, dismissAllToasts } from "@j_shelfwood/talos-ui/toast";

toast("Saved");
toast({ title: "Deploy failed", body: "Step 3 of 5 exited 1.", tone: "critical", duration: 0 });
const t = toast({ title: "Run archived", action: { label: "Undo", onClick: restore } });
await t.closed; // "timeout" | "dismiss" | "action" | "api"
dismissAllToasts();
```

Each toast fires `talos:open` when shown and `talos:close` `{ reason }` when it
starts leaving.

## Use — sound

Interface sounds are opt-in and **off by default**. They are synthesised with
the Web Audio API (the package ships no audio files). A user turns them on with
`<talos-sound-toggle>` (or your own control setting `sound.enabled`); the choice
and the master volume persist in localStorage.

```js
import { sound, bindSounds } from "@j_shelfwood/talos-ui/sound";

sound.play("success");                 // click, type, select, toggle-on/off, open, close, page, send,
                                       // notification, success, reward, warning, error, delete, camera,
                                       // paper-slide, paper-settle, lift, drop, tick, hold-finish, hold-cancel
const hold = sound.hold();             // hold.progress(0..1), then hold.finish() or hold.cancel()
const stop = sound.loading();          // a tick every 0.5 s until stop()
bindSounds(document, { events: true }); // data-talos-sound="send|toggle|type|drag|…" plus talos:* events
```

A cue does nothing while sound is off, before a user gesture has unlocked
audio, or while the page is hidden. Reduced motion does not mute;
`sound.reducedMotion` exposes the preference. The CDN bundle exports `sound`
and `bindSounds` too.

## Use — Livewire

A Livewire morph diffs the server's HTML onto the live DOM, and the server never
renders what the browser set at runtime: Livewire closes an open dialog, a
`<details>` the user opened collapses, and an open menu button or popover loses
`open`, `aria-expanded`, its `popover` state, its placement and its generated ids
(the id is the morph key, so the whole element is replaced). One import in
`resources/js/app.js` keeps them:

```js
import { Livewire } from "../../vendor/livewire/livewire/dist/livewire.esm";
import { installLivewireAdapter } from "@j_shelfwood/talos-ui/livewire";

installLivewireAdapter(Livewire); // idempotent per Livewire object; returns dispose()
Livewire.start();
```

On `morph.updating` it copies the runtime state from each live talos overlay onto
the incoming element before Livewire patches its attributes, so the element is
patched in place and the content inside it still morphs:

- `.talos-dialog`: `open`, so an open modal stays in the top layer with its focus.
- `<details>` in a `.talos-accordion`: `open`, as the user left it.
- `<talos-menu-button>`, `<talos-popover>`: `open`; the trigger's `aria-expanded`,
  `aria-haspopup`, `aria-controls` and `anchor-name`; the box's `popover`,
  `data-open`, `data-side`, role and label wiring, and inline placement; menu item
  roles, `tabindex` and `aria-checked`; the ids talos generated.

Open and closed belong to the browser: a morph never opens or closes these
overlays, so the server opens or closes one through an event (`$dispatch` to a
listener that calls `showModal()` or sets `.open`), not by rendering `open`.
Attributes the server does render (classes, `disabled`, its own `aria-checked`,
its own `style` declarations) still update. Dialogs without `.talos-dialog` and
`<details>` outside an accordion are left to Livewire. This replaces
`wire:ignore.self` on talos overlays.

The adapter is not in the CDN bundle, because it changes what a morph does; import
it through the bundler that builds `app.js` (Vite in a Laravel app).

### Command palette

`<talos-command>` is a search field and a listbox inside a `.talos-dialog`, so the
dialog keeps the top layer, the focus trap and Esc, and `data-talos-dialog-open`
opens it like any dialog. `hotkey="mod+k"` opens it from anywhere (⌘K on macOS,
Ctrl+K elsewhere); a shortcut without Meta, Ctrl or Alt (`/`) stays out of text fields.
Items are light-DOM `<option value>` and `<a href>` children,
grouped by `<optgroup label>` or `data-group`, with `data-hint` for a trailing
shortcut. Up/Down, Home/End and PageUp/PageDown move, Enter activates (fires
`talos:select` `{ value, item }`, then closes; a link navigates), Esc closes, and
focus returns to where it was.

Client-side, typing filters the items (every word in the label, or its letters in
order; accents ignored). With `server`, nothing is filtered in the browser: each
keystroke fires a native `input` whose `target.value` is the query, so
`wire:model.live` sends it and Livewire renders the results. A re-render that still
contains the active item's value keeps it active.

```blade
<button type="button" class="talos-button talos-button--ghost" data-talos-dialog-open="search">Search ⌘K</button>

{{-- installLivewireAdapter (above) keeps the dialog's `open` across a morph; its children still morph. --}}
<dialog id="search" class="talos-dialog talos-dialog--lg" closedby="any" aria-label="Search">
  <talos-command hotkey="mod+k" server placeholder="Search accounts, deals, funds…"
                 empty-label="No results" wire:model.live.debounce.250ms="query">
    @foreach ($this->results as $group => $hits)
      <div data-group="{{ $group }}" wire:key="group-{{ $group }}">
        @foreach ($hits as $hit)
          <a href="{{ $hit['url'] }}" wire:key="{{ $hit['url'] }}" wire:navigate>{{ $hit['label'] }}</a>
        @endforeach
      </div>
    @endforeach
    <optgroup label="Actions">
      <option value="new-deal" data-hint="N">New deal</option>
    </optgroup>
  </talos-command>
</dialog>
```

```js
// An <option> item is an action: handle it, the palette closes itself.
document.addEventListener("talos:select", (e) => {
  if (e.detail.value === "new-deal") Livewire.dispatch("deal:create");
});
```

## Use — Filament 5

`@j_shelfwood/talos-ui/filament.css` (`src/filament/theme.css`) skins a Filament 5
panel: Filament's `--primary-*` ramp follows the talos brand (shade 600, the
primary button fill, is the brand itself), `--gray-*` the talos neutrals,
`--danger/-warning/-success/-info-*` the talos bands, and the body, topbar,
sidebar, sections, tables, inputs and modals take talos surfaces, square
edges and Oxanium headings; buttons, badges and dropdown panels are chamfered. Filament's `.dark` class
maps to the talos dark scheme and its absence to the light scheme, so
`->darkMode()` and the theme switcher keep working. It needs Filament's Tailwind 4
panel theme (`php artisan make:filament-theme`).

```sh
bun add @j_shelfwood/talos-ui
```

In the panel theme file, after the vendor import:

```css
/* resources/css/filament/admin/theme.css */
@import '../../../../vendor/filament/filament/resources/css/theme.css';
@import '@j_shelfwood/talos-ui/filament.css';
/* equivalent: @import '../../../../node_modules/@j_shelfwood/talos-ui/src/filament/theme.css'; */
```

The panel provider sets the brand twice: for Filament's PHP colour logic and for
talos, through a render hook that writes `data-talos-brand`, `--talos-brand-hsl`
and `data-talos-brand-ink` on `<html>` before the body paints (Livewire
navigation keeps `<html>`, so it survives `->spa()`):

```php
use App\Support\TalosBrand;
use Filament\Support\Colors\Color;
use Filament\View\PanelsRenderHook;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\HtmlString;

$panel
    ->viteTheme('resources/css/filament/admin/theme.css')
    ->colors(['primary' => Color::hex('#f47b20')])
    ->renderHook(PanelsRenderHook::HEAD_END, function (): HtmlString {
        $brand = TalosBrand::from('#f47b20');

        return new HtmlString(sprintf(
            '<script nonce="%s">(e=>{e.dataset.talosBrand="";e.dataset.talosBrandInk="%s";e.style.setProperty("--talos-brand-hsl","%s")})(document.documentElement)</script>',
            Vite::cspNonce(), $brand['ink'], $brand['hsl'],
        ));
    });
```

`TalosBrand` is the PHP port of `brandChannels()` and `brandInk()` (the ink with
the higher WCAG contrast between 2% grey and white); `theme.test.ts` runs this
block against theme.ts:

<!-- talos-brand-php -->
```php
<?php

namespace App\Support;

final class TalosBrand
{
    /** @return array{hsl: string, ink: 'dark'|'light'} */
    public static function from(string $hex): array
    {
        $hex = ltrim($hex, '#');
        $hex = strlen($hex) === 3 ? preg_replace('/(.)/', '$1$1', $hex) : $hex;
        [$r, $g, $b] = array_map(fn ($c) => hexdec($c) / 255, str_split($hex, 2));
        $lum = fn (float ...$c) => array_sum(array_map(fn ($v, $w) => $w * ($v <= 0.04045 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4), $c, [0.2126, 0.7152, 0.0722]));
        $y = $lum($r, $g, $b);
        $ink = 1.05 / ($y + 0.05) > ($y + 0.05) / ($lum(0.02, 0.02, 0.02) + 0.05) ? 'light' : 'dark';
        [$max, $min] = [max($r, $g, $b), min($r, $g, $b)];
        [$l, $d] = [($max + $min) / 2, $max - $min];
        $s = $d == 0 ? 0 : $d / (1 - abs(2 * $l - 1));
        $h = $d == 0 ? 0 : match ($max) { $r => fmod(($g - $b) / $d + 6, 6), $g => ($b - $r) / $d + 2, default => ($r - $g) / $d + 4 };

        return ['hsl' => sprintf('%s %s%% %s%%', round($h * 60, 1), round($s * 100, 1), round($l * 100, 1)), 'ink' => $ink];
    }
}
```

Without the hook the panel uses the talos accent as its primary. A filled
primary button paints the brand with `--talos-text-on-brand`, and a filled
status button its band with the page ink, whatever text shade Filament picked
from its own palette.

The accent (links, active navigation, selected and focus marks) is the brand
mixed toward the page ink, so it clears 4.5:1 in both schemes, also for a dark
brand such as `#003b73` in dark mode (see Theming: brand).

## Use — Laravel / Blade (no bundler)

Two prebuilt files carry the whole package: `dist/talos-ui.css` (all.css
flattened, its fonts in the sibling `dist/fonts/`) and `dist/talos-ui.js`
(every web component, one self-registering minified file with no chunk
imports). Load them from a CDN:

```blade
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@j_shelfwood/talos-ui@0.20/dist/talos-ui.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@j_shelfwood/talos-ui@0.20/dist/talos-ui.js"></script>

<div class="glass-panel interactive-panel">
  <div class="glass-panel-content">…</div>
</div>
<talos-gauge value="72" min="0" max="100" label="CPU"></talos-gauge>
```

unpkg serves the same paths (`https://unpkg.com/@j_shelfwood/talos-ui@0.20/dist/talos-ui.css`).
Pin a version: pre-1.0 minors may break.

Or serve them yourself. Copy the `dist/` directory as a whole (the stylesheet
resolves `./fonts/*` next to itself):

```sh
bun add @j_shelfwood/talos-ui
cp -r node_modules/@j_shelfwood/talos-ui/dist public/vendor/talos-ui
```

```blade
<link rel="stylesheet" href="{{ asset('vendor/talos-ui/talos-ui.css') }}">
<script type="module" src="{{ asset('vendor/talos-ui/talos-ui.js') }}"></script>
```

With Vite (`laravel-vite-plugin`), import the package instead and let Vite
fingerprint the fonts:

```js
// resources/js/app.js
import "@j_shelfwood/talos-ui/bundle.css"; // or "@j_shelfwood/talos-ui/all.css"
import "@j_shelfwood/talos-ui";           // registers every element
```

```blade
@vite(['resources/js/app.js'])
```

Apps on Tailwind v4 import the CSS from their `app.css` instead
(`@import "tailwindcss"; @import "@j_shelfwood/talos-ui/tailwind.css"; @import "@j_shelfwood/talos-ui/all.css";`).

## Tokens

All design tokens are `--talos-*` custom properties in `tokens.css`. Override
any of them on `:root` (or a scope) to retheme — e.g. shift `--talos-accent-hsl`
or widen `--talos-chamfer`. See [`DESIGN.md`](./DESIGN.md) for the full spec.

### Light scheme

The default is the dark scheme. Opt into light on the root, or on any
container to scope it to that subtree:

```html
<html data-talos-scheme="light">
```

It flips the colour channels (background, foreground ink, the surface ladder,
the shadow channel), sets darker band and accent values, and raises the text
and edge alphas so every text and band token clears WCAG AA 4.5:1, and every
control edge, the focus ring and the accent 3:1, on surface-0..4. Native
controls follow through `color-scheme: var(--talos-color-scheme)`. Web
components read the same tokens, so they switch with it. A dark container
inside a light page is not supported.

### Dark Reader

A dark talos site should opt out of the Dark Reader extension in `<head>`:

```html
<meta name="darkreader-lock">
```

Without it Dark Reader repaints the `#000` page to `#181a1b` and inverts the
`calc()`-derived surfaces to near-white (Dark Reader's CONTRIBUTING.md,
"Disabling Dark Reader on your site"). Light-scheme and Filament consumers
leave it out, so readers who want a dark page still get one.

### Theming: brand

A client-branded app opts in on `<html>` with the brand as an `H S% L%` triple
and the ink that reads on it:

```html
<html data-talos-brand data-talos-brand-ink="dark" style="--talos-brand-hsl: 25 90% 54%">
```

Under `[data-talos-brand]` the accent follows the brand, so every accent use
(status dot, selected button, switch, meter, progress, nav tick, code tag)
takes its hue. The accent is the brand mixed in OKLCH toward the foreground
(white in the dark scheme, black in the light one) by a share per scheme and
brand ink, so it clears 4.5:1 on `--talos-surface-0` to `-4` for any brand
colour in both schemes: a brand already on the readable side moves a little
(18% dark, 9% light), one on the ground's side moves further (66% dark, 49%
light). `brand-contrast.test.ts` proves this over the sRGB gamut. Fills that
carry `--talos-text-on-brand` use `--talos-brand`, the raw brand;
`--talos-accent-hsl` is the raw brand channel too, for translucent tints only.
The status bands (`--talos-success/warning/danger/info`) never change.

| token | value |
|---|---|
| `--talos-brand` | the brand colour |
| `--talos-accent` | the brand mixed toward the foreground: ≥ 4.5:1 on `--talos-surface-0..4` (needs the right `data-talos-brand-ink`) |
| `--talos-brand-2`, `--talos-brand-3` | optional `--talos-brand-2-hsl` / `-3-hsl`; fall back to the brand |
| `--talos-brand-hover` | the brand mixed 15% away from its ink (OKLCH) |
| `--talos-brand-subtle` | a tinted surface: 16% brand over `--talos-surface-0` |
| `--talos-brand-edge` | a brand edge that clears 3:1 on `--talos-surface-0` |
| `--talos-text-on-brand` | text on a brand fill: 2% grey (`ink="dark"`, the default) or white (`ink="light"`) |

CSS cannot compute a contrast ratio, so the ink is chosen in JS (or ported to
the server) from the brand hex:

```js
import { brandChannels, brandInk } from "@j_shelfwood/talos-ui/theme";
brandChannels("#f47b20"); // "25.8 90.6% 54.1%"
brandInk("#f47b20");      // "dark": the ink with the higher WCAG contrast, ≥ 4.5:1 for any brand
```

Set the brand on the same element as `:root` (`<html>`): a token that aliases
the accent on `:root` (`--talos-code-tag`) resolves there. It combines with the
light scheme on the same element or on a container inside it; the contrast
floors above hold in both schemes. The derived tokens
use `color-mix()` (Safari 16.2+, Chromium 111+). Tailwind v4: `bg-talos-brand`,
`text-talos-text-on-brand`, `border-talos-brand-edge`, `bg-talos-brand-subtle`.

## License

MIT © Joris Schelfhout / Shelfwood
