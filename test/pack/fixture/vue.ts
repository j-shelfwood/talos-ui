import type {} from "@j_shelfwood/talos-ui/jsx/vue";
import type { GlobalComponents } from "vue";

type GaugeProps = InstanceType<GlobalComponents["talos-gauge"]>["$props"];
export const ok: GaugeProps = { value: 3, label: "Load" };
// @ts-expect-error value is a number, not an object
export const bad: GaugeProps = { value: {} };
