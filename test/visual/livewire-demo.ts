// The component of test/visual/livewire.html: a menu button, a .talos-dialog and a .talos-accordion whose text
// carries a render count, as a Livewire 4 component's server HTML would. window.__lw.morph(n) re-renders it with
// count n through test/livewire/fake-livewire.ts (@alpinejs/morph, Livewire's morph config); ?adapter=0 leaves
// the talos adapter out. Bundled and injected by test/visual/chamfer.ts.
import { define } from "../../src/wc/register";
import { TalosMenuButton } from "../../src/wc/talos-menu-button";
import { installLivewireAdapter } from "../../src/livewire";
import { fakeLivewire } from "../livewire/fake-livewire";

const render = (n: number) => `
  <div wire:id="c1">
    <p id="lw-count">render ${n}</p>
    <talos-menu-button>
      <button slot="trigger" class="talos-chip">Actions ${n}</button>
      <div class="talos-menu">
        <button class="talos-menu__item">Rerun ${n}</button>
        <button class="talos-menu__item">Rename ${n}</button>
      </div>
    </talos-menu-button>
    <dialog class="talos-dialog" id="lw-dialog" closedby="any">
      <div class="talos-dialog__body">
        <p id="lw-dialog-text">Dialog ${n}</p>
        <input id="lw-dialog-input" class="talos-input" value="">
      </div>
    </dialog>
    <div class="talos-accordion">
      <details class="talos-accordion__item" name="lw"><summary class="talos-accordion__summary" id="lw-summary">Section</summary>
        <div class="talos-accordion__body" id="lw-section-text">Section ${n}</div></details>
      <details class="talos-accordion__item" name="lw"><summary class="talos-accordion__summary">Other</summary>
        <div class="talos-accordion__body">Other ${n}</div></details>
    </div>
  </div>`;

define("talos-menu-button", TalosMenuButton);
const app = document.getElementById("app")!;
app.innerHTML = render(1);
const lw = fakeLivewire();
if (new URLSearchParams(location.search).get("adapter") !== "0") installLivewireAdapter(lw);
(window as unknown as { __lw: { morph(n: number): void } }).__lw = { morph: (n) => lw.morph(app.firstElementChild!, render(n)) };
