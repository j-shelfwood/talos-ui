/// <reference types="astro/astro-jsx" />
import type {} from "@j_shelfwood/talos-ui/jsx/astro";

export const ok: astroHTML.JSX.IntrinsicElements["talos-gauge"] = { value: 3, class: "x" };
// @ts-expect-error value is a number, not an object
export const bad: astroHTML.JSX.IntrinsicElements["talos-gauge"] = { value: {} };
