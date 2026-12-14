import type {} from "@j_shelfwood/talos-ui/jsx/svelte";
import type { SvelteHTMLElements } from "svelte/elements";

export const ok: SvelteHTMLElements["talos-gauge"] = { value: 3, class: "x" };
// @ts-expect-error value is a number, not an object
export const bad: SvelteHTMLElements["talos-gauge"] = { value: {} };
