/**
 * The text-field chrome every shadow-rooted form control draws: the same
 * edge/fill ladder as `.talos-input` (rest, hover, focus), the cut bottom-right
 * corner with its 1px diagonal, the dashed danger edge for an invalid value,
 * the disabled dim, and the forced-colors and reduced-motion rules. The chamfer
 * engine in talos.css does not reach a shadow root, so a component puts
 * `FIELD_CSS` in its own `<style>` and wraps its controls in `.field`.
 *
 * The host is invalid with `aria-invalid="true"` or `data-user-invalid` (set by
 * the component once the user changed an invalid value); disabled with
 * `disabled` or `data-form-disabled` (a disabled fieldset or form).
 * `.field > input.control` is the borderless native input inside it.
 */
export const FIELD_CSS = /* css */ `
  :host {
    --_edge-rest: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
    --_edge-hover: var(--talos-edge-strong, hsl(0 0% 100% / 0.36));
    --_edge-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.6);
    --_fill-rest: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.04);
    --_fill-focus: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.07);
    --_edge: var(--_edge-rest);
    --_fill: var(--_fill-rest);
    --_cut: var(--talos-chamfer-btn, 8px);
    --_fg: hsl(var(--talos-foreground-hsl, 0 0% 100%));
    --_muted: var(--talos-text-tertiary, hsl(0 0% 100% / 0.55));
    --_dur: var(--talos-dur-fast, 180ms);
    display: inline-block;
    color-scheme: var(--talos-color-scheme, dark);
    font-family: var(--talos-font-body, system-ui, sans-serif);
    font-size: var(--talos-text-base, 1rem);
  }
  :host([hidden]) { display: none; }
  :host(:hover) { --_edge: var(--_edge-hover); }
  :host(:focus-within) { --_edge: var(--_edge-focus); --_fill: var(--_fill-focus); }
  :host([aria-invalid="true"]), :host([data-user-invalid]) {
    --_edge-rest: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.7);
    --_edge-hover: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.85);
    --_edge-focus: hsl(var(--talos-danger-hsl, 0 70% 55%));
    --_fill-rest: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.06);
    --_fill-focus: hsl(var(--talos-danger-hsl, 0 70% 55%) / 0.1);
  }
  .field {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    min-height: calc(1.5em + 1.5rem);
    position: relative;
    border: 1px solid var(--_edge);
    background-color: var(--_fill);
    background-image: linear-gradient(to top left, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%);
    background-size: var(--_cut) var(--_cut);
    background-position: 100% 100%;
    background-origin: border-box;
    background-repeat: no-repeat;
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%, 0 100%);
    transition: var(--talos-still, background-color var(--_dur) var(--talos-ease-out, ease), border-color var(--_dur) var(--talos-ease-out, ease));
  }
  :host([aria-invalid="true"]) .field, :host([data-user-invalid]) .field { border-style: dashed; }
  :host([disabled]) .field, :host([data-form-disabled]) .field { opacity: 0.5; cursor: not-allowed; }
  .control {
    flex: 1 1 4rem;
    min-width: 0;
    box-sizing: border-box;
    padding: 0.375rem calc(1rem - 1px);
    border: 0;
    background: transparent;
    font: inherit;
    font-weight: 300;
    line-height: 1.5;
    color: var(--_fg);
    caret-color: var(--_fg);
    outline: none;
  }
  .control::placeholder { color: var(--_muted); }
  .control:disabled { cursor: not-allowed; }
  .affix {
    flex: none;
    padding: 0 0.75rem;
    color: var(--_muted);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.75rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    white-space: nowrap;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  :host([static]) .field { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .field { transition: none; }
  }
  @media (forced-colors: active) {
    .field { border-color: CanvasText; background-image: none; clip-path: none; }
    :host(:focus-within) .field { outline: 2px solid Highlight; outline-offset: 1px; }
  }
`;

/** A borderless square button inside `.field` (stepper, reveal toggle): its own CSS. */
export const FIELD_BUTTON_CSS = /* css */ `
  .btn {
    appearance: none;
    flex: none;
    align-self: stretch;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2.25rem;
    padding: 0 0.6rem;
    border: 0;
    background: transparent;
    color: var(--_muted);
    font-family: var(--talos-font-display, system-ui);
    font-size: calc(0.75rem * var(--talos-type-scale, 1));
    letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
    text-transform: uppercase;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    transition: var(--talos-still, color var(--_dur) var(--talos-ease-out, ease), background-color var(--_dur) var(--talos-ease-out, ease));
  }
  .btn:hover:not(:disabled) { color: var(--_fg); background: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06); }
  .btn:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--talos-focus-ring, hsl(0 0% 100% / 0.9)); outline-offset: -3px; }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  :host([static]) .btn { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .btn { transition: none; }
  }
  @media (forced-colors: active) {
    .btn { color: ButtonText; }
    .btn:focus-visible { outline: 2px solid Highlight; }
    .btn:disabled { color: GrayText; }
  }
`;
