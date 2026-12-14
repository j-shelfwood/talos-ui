// HTMLElementTagNameMap: DOM lookups return the talos class.
import { TalosGauge, TalosOrbital } from "@j_shelfwood/talos-ui";
import "@j_shelfwood/talos-ui/wc/talos-toggle";

const g: TalosGauge = document.createElement("talos-gauge");
g.value = 3;
const o: TalosOrbital | null = document.querySelector("talos-orbital");
o?.nodes.length;
document.createElement("talos-toggle").disabled = true;
// @ts-expect-error a gauge is not an orbital
const wrong: TalosOrbital = document.createElement("talos-gauge");
export { g, o, wrong };
