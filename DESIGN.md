# Talos UI — Design Language

The aesthetic in one line: **pure-black surfaces, hairline white-on-black
chamfered panels, Oxanium uppercase wide-tracked type, a cursor-tracked
ambient dot grid, and restrained overshoot motion.**

Lineage: invented in the `talos-ui` lab (geometric notched panels, neon),
applied in `tesseract-dash` (HUD telemetry), refined to monochrome in
`shelfwood.co`. This package is the refined monochrome distillation.

## Palette

Strictly monochrome. Emphasis comes from **contrast and geometry**, not hue.

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--talos-background-hsl` | `0 0% 0%` | `0 0% 100%` | page void |
| `--talos-foreground-hsl` | `0 0% 100%` | `0 0% 0%` | primary text |
| `--talos-muted-hsl` | `0 0% 10%` | `0 0% 92%` | raised surfaces |
| `--talos-muted-foreground-hsl` | `0 0% 60%` | `0 0% 36%` | labels, hints |
| `--talos-border-hsl` | `0 0% 20%` | `0 0% 80%` | dividers |
| `--talos-accent-hsl` | `140 90% 60%` | `140 70% 28%` | the *one* accent |

Dark is the default; `data-talos-scheme="light"` on `<html>` or a container
switches to the light column (`tokens.css`, README "Light scheme"). Under
`data-talos-brand` the accent follows a client brand instead of the green
(README "Theming: brand"); the status bands never change.

HSL channel vars compose opacity: `hsl(var(--talos-foreground-hsl) / 0.6)`.

**Do** keep accent rare: it marks the live and the selected, not decoration
(the status pulse and live dots; a selected button, checked switch, active tab
and nav tick, the current step; meter and progress fill; the code tag colour).
**Don't** reintroduce the old talos cyan/orange/red neon — the monochrome
direction is deliberate.

## Type

- **Display:** Oxanium variable (200–800), self-hosted. Used for all HUD
  headings + labels.
- **Weight:** 300 (light) for headings — light + uppercase is the voice.
- **Transform:** `uppercase`.
- **Tracking:** `--talos-tracking-hud` (0.18em) for headlines/labels;
  `--talos-tracking-hud-tight` (0.08em) for compact headings.
- **System slugs:** monospace-feel labels like `// Mission`, `SYS://HOME`,
  `//02` carry the technical persona.

## Chamfer geometry

Corners are **cut, never rounded**. Geometry replaces `border-radius`.

- Panels: `--talos-chamfer` 14px, on **top-right + bottom-left** (top-left +
  bottom-right stay square).
- Buttons: `--talos-chamfer-btn` 10px, bottom-right only.
- Flags/pills: `--talos-chamfer-flag` 8px, top-right only.

One engine draws every cut (`talos.css`, "CHAMFER ENGINE"): a real 1px `border`,
a `clip-path` polygon that cuts the corners, and a line along each cut.
`clip-path` alone slices the border off the cut. Where `corner-shape: bevel` is
supported (Chromium 139+) each corner's `border-radius` is its cut size with a
bevel shape, so the border itself runs round the diagonal at full width; other
browsers get one 1px diagonal per cut drawn as a background gradient in that
corner's own box. The clip stays on both paths and keeps children inside the
cut. Per element
you set `--_edge`, `--_fill` and the per-corner cut sizes `--_tl/--_tr/--_br/--_bl`;
states rebind `--_edge`/`--_fill`. Every cut is an exact N px at any element
size (an SVG path stretched with `preserveAspectRatio="none"` drifts off 45° as
the width changes), the fill may be translucent, and no pseudo-element is spent.
Use it on your own markup with `.talos-chamfer` (+ `--md` 10px both corners,
`--sm` 8px both, `--btn`, `--flag`). Panel, button, flag, input, textarea,
select, alert, toast, stat, readout, avatar, the navbar TOC, the timeline lane and the drawer already ride it.

Web components render the same family of outlines as an **SVG path** via
`PanelShapeBuilder`, which additionally supports **notches** (centered edge
cut-outs) — the one motif the CSS layer doesn't do.

### Two geometries (the corner policy)

There are exactly **two** allowed corner treatments — pick by role, never mix a
third:

1. **Chamfer (the brand chrome).** Anything that reads as HUD chrome — panels,
   buttons, flags/tags, stat/readout/avatar cells, alerts, toasts, inputs — is
   **cut**: `--talos-chamfer` / `-btn` / `-flag`, via `clip-path` (or the SVG
   path in the WC layer). This is the default; reach for it first.
2. **Small radius (dense content containers only).** Tight, text-dense,
   *content* surfaces — inline code, `kbd`, log feeds, menu/menu-items —
   use `--talos-radius-sm` (2px) / `-md` (4px). Code blocks and tooltips are
   square. The chamfer's diagonal
   would fight the dense rectangular content, so these get a hairline softening
   instead. This is a deliberate, bounded exception — not a license to round
   chrome.

`border-radius: 50%` is its own thing (status dots, the spinner ring, circular
avatars) and is fine. **What is never allowed:** rounding brand chrome, or a
fully-rounded `999px` pill (the flag chamfer is the pill shape here).

## Interaction

- **Cursor sheen:** interactive panels track the pointer (`--talos-mx/my`) and
  paint a soft radial spotlight. Dropped on touch / `hover: none`.
- **Lift:** `-3px` translate + brightened edge + drop-shadow on hover.
- **Focus:** edge goes bright white + a single brightness pulse (no pulse under
  reduced motion). Elements that are not clipped draw the house ring
  (`--talos-focus-ring`, `--talos-focus-ring-width`); `.talos-focus-ring` sits
  in the `utilities.talos` layer, after `components.talos`, so it wins over a
  component's `outline: none`.
- **Forced colors:** chamfered surfaces drop the clip and draw a full
  system-colour border; focus becomes a `Highlight` outline.
- **Severity words:** status modifiers accept the instrument band names
  `--nominal` / `--warning` / `--critical` everywhere (meter, progress, badge,
  alert, toast, log row, status item, avatar status); the older
  `ok/warn/crit`, `success/danger`, `online/degraded/offline`, `error` stay as
  aliases.

## Ambient

Fixed full-viewport `.ambient-overlay`: 32px dot grid + a vertical/horizontal
crosshair tracking the cursor, radial vignette mask so it never reads as a
hard frame. Crosshair hidden on touch.

## Motion

| Token | Curve / value | Use |
|---|---|---|
| `--talos-ease-glass` | `cubic-bezier(.22,.68,0,1.2)` | hover/lift (gentle overshoot) |
| `--talos-ease-liquid` | `cubic-bezier(.34,1.4,.64,1)` | entrance (stronger settle) |
| `--talos-ease-out` | `cubic-bezier(0,0,.2,1)` | focus pulse (decel only) |
| `--talos-dur-fast/mid/slow` | 180 / 360 / 600ms | every chrome transition and loader cadence derives from these |
| `--talos-pulse-period` | 2.4s | status pulse (live dots, live rows, now-mark): a signal rate, not chrome |

Motion is reserved for telemetry and interaction feedback (hover lift, focus
pulse, the rate-bound activity edge, the instruments). The core ships **no
decorative entrance animation**: the bento "cascade-in" entrance and the hover
brackets left the core because they depict nothing about the system
(principle 3: *motion is telemetry, not transition*). They live on in the
opt-in `talos-motion.css` (`.bento-stagger` / `.cascade-in`, surfaced by
`<BentoGrid stagger>` and `<GlassPanel brackets>`), which is never imported by
`talos.css` or `all.css`.

All motion respects `prefers-reduced-motion`: the focus pulse and the activity
sweep stop, busy indicators hold still or breathe at the pulse period, and `talos-marketing.css` grants its transitions only
inside `@media (prefers-reduced-motion: no-preference)`, so no selector can
bring them back under `reduce`.

## Do / Don't

- **Do** build emphasis from contrast, geometry, tracking — not color.
- **Do** keep borders hairline (1px); let the chamfer do the work.
- **Don't** round corners. **Don't** add the legacy neon glow.
- **Don't** require Tailwind for the CSS layer — it must link standalone.
